// HTTP handling for the RAG endpoints.

import { answerQuestion, checkRagHealth, retrieve } from '../services/rag.service.js';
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

export async function getRagHealth(req, res) {
  const health = await checkRagHealth();
  const healthy = health.status === 'ok';

  res.status(healthy ? 200 : 503).json({ success: healthy, data: health });
}
