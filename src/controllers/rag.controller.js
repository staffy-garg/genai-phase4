// HTTP handling for the RAG endpoints.

import {
  answerFiltered,
  answerQuestion,
  checkRagHealth,
  getMinScore,
  retrieve,
  retrieveByMode,
} from '../services/rag.service.js';
import { AppError } from '../middleware/error.middleware.js';
import { readFilters } from '../utils/filters.js';
import { getLimitedString, readLimit, rejectUnknownFields, sendSuccess } from '../utils/http.js';

const MAX_QUESTION_LENGTH = 1000;

function readQuestion(req) {
  const question = getLimitedString(req.body, 'question', MAX_QUESTION_LENGTH);
  rejectUnknownFields(req.body, ['question', 'limit']);

  return { question, limit: readLimit(req.body.limit) };
}

export async function postAsk(req, res) {
  const { question, limit } = readQuestion(req);
  const { answer, sources, metadata } = await answerQuestion(question, limit);

  // The lesson asks for these fields at the top level, not inside "data".
  res.status(200).json({ success: true, question, answer, sources, metadata });
}

export async function postRagSearch(req, res) {
  const { question, limit } = readQuestion(req);
  const results = await retrieve(question, limit);

  sendSuccess(res, { question, count: results.length, results });
}

const MODES = ['automatic', 'manual', 'all'];

function readAdvancedRequest(req) {
  const question = getLimitedString(req.body, 'question', MAX_QUESTION_LENGTH);
  rejectUnknownFields(req.body, ['question', 'filters', 'limit', 'mode']);

  // Without "mode" the endpoints behave as before: your filters, or everything.
  const mode = req.body.mode ?? 'manual';
  if (!MODES.includes(mode)) {
    throw new AppError(400, `Field "mode" must be one of: ${MODES.join(', ')}`);
  }

  return { question, mode, limit: readLimit(req.body.limit), filters: readFilters(req.body.filters) };
}

export async function postSearchAdvanced(req, res) {
  const { question, limit, mode, filters } = readAdvancedRequest(req);
  const plan = await retrieveByMode(question, limit, mode, filters);
  const { results } = plan;

  sendSuccess(res, {
    question,
    retrievalMode: plan.retrievalMode,
    classification: plan.classification,
    appliedFilters: plan.filters,
    limit,
    minScore: getMinScore(),
    count: results.length,
    results,
  });
}

export async function postAskAdvanced(req, res) {
  const { question, limit, mode, filters } = readAdvancedRequest(req);
  const result = await answerFiltered(question, limit, mode, filters);
  const { answer, sources, retrievalMode, classification, retrieval, metadata } = result;

  // Same top-level shape as /ask.
  res.status(200).json({
    success: true,
    question,
    answer,
    sources,
    retrievalMode,
    classification,
    appliedFilters: result.filters,
    retrieval,
    metadata,
  });
}

export async function getRagHealth(req, res) {
  const health = await checkRagHealth();
  const healthy = health.status === 'ok';

  res.status(healthy ? 200 : 503).json({ success: healthy, data: health });
}
