// Settings for reranking. All can be changed in .env.

import { AppError } from '../middleware/error.middleware.js';
import { readNumber } from './llm.js';

export const RERANK_QUERIES = ['original', 'rewritten'];

const whole = (name, fallback, min, max) => readNumber(name, fallback, { min, max, integer: true });

export function getRerankSettings() {
  const query = process.env.RERANK_QUERY?.trim().toLowerCase() || 'original';
  if (!RERANK_QUERIES.includes(query)) {
    console.error(`Invalid environment variable: RERANK_QUERY must be one of ${RERANK_QUERIES.join(', ')}`);
    throw new AppError(503, 'Reranking is not configured correctly', { expose: true });
  }

  return {
    enabled: process.env.RERANK_ENABLED?.trim().toLowerCase() !== 'false',
    model: process.env.RERANK_MODEL?.trim() || 'cross-encoder/ms-marco-MiniLM-L6-v2',
    query, // which wording of the question the chunks are compared with
    candidateLimit: whole('RERANK_CANDIDATES', 20, 1, 50),
    finalLimit: whole('RERANK_FINAL_LIMIT', 5, 1, 20),
    batchSize: whole('RERANK_BATCH_SIZE', 8, 1, 32),
    maxTokens: whole('RERANK_MAX_TOKENS', 512, 32, 512), // question + chunk
    timeoutMs: whole('RERANK_TIMEOUT_MS', 10000, 1, 300000),
  };
}
