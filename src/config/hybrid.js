// Settings for hybrid search. All can be changed in .env.

import { AppError } from '../middleware/error.middleware.js';
import { readNumber } from './llm.js';

export const SPARSE_VECTOR_NAME = 'text-sparse';
export const FUSIONS = ['rrf', 'dbsf'];

const whole = (name, fallback, min, max) => readNumber(name, fallback, { min, max, integer: true });

// Changing these changes the stored weights: run "npm run reindex:sparse" after.
export const getBm25Settings = () => ({
  k1: readNumber('BM25_K1', 1.2, { min: 0, max: 3 }),
  b: readNumber('BM25_B', 0.75, { min: 0, max: 1 }),
  averageLength: whole('BM25_AVG_LENGTH', 60, 1, 5000), // terms in a typical chunk
});

export function getHybridSettings() {
  const fusion = process.env.HYBRID_FUSION?.trim().toLowerCase() || 'rrf';
  if (!FUSIONS.includes(fusion)) {
    console.error(`Invalid environment variable: HYBRID_FUSION must be one of ${FUSIONS.join(', ')}`);
    throw new AppError(503, 'Hybrid search is not configured correctly', { expose: true });
  }

  return {
    enabled: process.env.HYBRID_SEARCH_ENABLED?.trim().toLowerCase() !== 'false',
    denseLimit: whole('HYBRID_DENSE_LIMIT', 10, 1, 100),
    sparseLimit: whole('HYBRID_SPARSE_LIMIT', 10, 1, 100),
    finalLimit: whole('HYBRID_FINAL_LIMIT', 5, 1, 20),
    rrfK: whole('HYBRID_RRF_K', 60, 1, 1000),
    fusion,
  };
}
