// HTTP handling for the RAG endpoints.

import {
  answerFiltered,
  answerQuestion,
  checkRagHealth,
  getMinScore,
  retrieve,
  retrieveByMode,
} from '../services/rag.service.js';
import { answerEnhanced, retrieveMultiQuery } from '../services/multi-query-retrieval.service.js';
import { FUSIONS } from '../config/hybrid.js';
import { answerHybrid, retrieveHybrid } from '../services/hybrid-retrieval.service.js';
import { answerReranked, retrieveReranked } from '../services/reranked-retrieval.service.js';
import { readHistory } from '../utils/history.js';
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

function readMode(value = 'manual') {
  if (!MODES.includes(value)) {
    throw new AppError(400, `Field "mode" must be one of: ${MODES.join(', ')}`);
  }
  return value;
}

function readEnhancedRequest(req) {
  const question = getLimitedString(req.body, 'question', MAX_QUESTION_LENGTH);
  rejectUnknownFields(req.body, ['question', 'history', 'filters', 'limit', 'mode', 'multiQuery']);

  const { history, filters, limit, mode, multiQuery = true } = req.body;
  if (typeof multiQuery !== 'boolean') throw new AppError(400, 'Field "multiQuery" must be true or false');

  return {
    question,
    history: readHistory(history),
    filters: readFilters(filters),
    mode: readMode(mode),
    // Without "limit", MULTI_QUERY_FINAL_LIMIT applies.
    limit: limit === undefined ? undefined : readLimit(limit),
    multiQuery,
  };
}

const HYBRID_FIELDS = ['question', 'history', 'filters', 'limit', 'mode', 'fusion', 'rewrite'];

function readHybridRequest(req, extraFields = []) {
  const question = getLimitedString(req.body, 'question', MAX_QUESTION_LENGTH);
  rejectUnknownFields(req.body, [...HYBRID_FIELDS, ...extraFields]);

  const { history, filters, limit, mode, fusion, rewrite = true } = req.body;
  if (typeof rewrite !== 'boolean') throw new AppError(400, 'Field "rewrite" must be true or false');
  if (fusion !== undefined && !FUSIONS.includes(fusion)) {
    throw new AppError(400, `Field "fusion" must be one of: ${FUSIONS.join(', ')}`);
  }

  return {
    question,
    history: readHistory(history),
    filters: readFilters(filters),
    mode: readMode(mode),
    limit: limit === undefined ? undefined : readLimit(limit),
    fusion,
    rewrite,
  };
}

export async function postSearchHybrid(req, res) {
  sendSuccess(res, await retrieveHybrid(readHybridRequest(req)));
}

export async function postAskHybrid(req, res) {
  const options = readHybridRequest(req);
  const { answer, sources, metadata, retrieval } = await answerHybrid(options);

  // Same top-level shape as /ask.
  res.status(200).json({
    success: true,
    question: options.question,
    rewrittenQuery: retrieval.rewrittenQuery,
    answer,
    sources,
    retrievalMode: retrieval.retrievalMode,
    classification: retrieval.classification,
    appliedFilters: retrieval.appliedFilters,
    retrieval,
    metadata,
  });
}

function readRerankedRequest(req) {
  const options = readHybridRequest(req, ['rerank', 'candidateLimit', 'finalLimit']);
  const { rerank = true, limit, candidateLimit, finalLimit } = req.body;
  if (typeof rerank !== 'boolean') throw new AppError(400, 'Field "rerank" must be true or false');

  // "finalLimit" is another name for "limit" on these endpoints.
  if (limit !== undefined && finalLimit !== undefined) {
    throw new AppError(400, 'Send "finalLimit" or "limit", not both');
  }
  const keep = readWhole('finalLimit', finalLimit, 20) ?? options.limit;
  const candidates = readWhole('candidateLimit', candidateLimit, 50);
  if (candidates !== undefined && keep !== undefined && candidates < keep) {
    throw new AppError(400, 'Field "candidateLimit" must not be smaller than the final limit');
  }

  return { ...options, rerank, limit: keep, candidateLimit: candidates };
}

// An optional whole number from 1 to max.
function readWhole(field, value, max) {
  if (value !== undefined && (!Number.isInteger(value) || value < 1 || value > max)) {
    throw new AppError(400, `Field "${field}" must be a whole number from 1 to ${max}`);
  }
  return value;
}

export async function postSearchReranked(req, res) {
  sendSuccess(res, await retrieveReranked(readRerankedRequest(req)));
}

export async function postAskReranked(req, res) {
  const options = readRerankedRequest(req);
  const { answer, sources, metadata, retrieval } = await answerReranked(options);

  // Same top-level shape as /ask.
  res.status(200).json({
    success: true,
    question: options.question,
    rewrittenQuery: retrieval.rewrittenQuery,
    answer,
    sources,
    retrievalMode: retrieval.retrievalMode,
    classification: retrieval.classification,
    appliedFilters: retrieval.appliedFilters,
    retrieval,
    metadata,
  });
}

export async function postSearchMultiQuery(req, res) {
  sendSuccess(res, await retrieveMultiQuery(readEnhancedRequest(req)));
}

export async function postAskEnhanced(req, res) {
  const options = readEnhancedRequest(req);
  const { answer, sources, metadata, retrieval } = await answerEnhanced(options);

  // Same top-level shape as /ask.
  res.status(200).json({
    success: true,
    question: options.question,
    rewrittenQuery: retrieval.rewrittenQuery,
    answer,
    sources,
    retrievalMode: retrieval.retrievalMode,
    classification: retrieval.classification,
    appliedFilters: retrieval.appliedFilters,
    retrieval,
    metadata,
  });
}

function readAdvancedRequest(req) {
  const question = getLimitedString(req.body, 'question', MAX_QUESTION_LENGTH);
  rejectUnknownFields(req.body, ['question', 'filters', 'limit', 'mode']);

  // Without "mode" the endpoints behave as before: your filters, or everything.
  const mode = readMode(req.body.mode ?? 'manual');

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
