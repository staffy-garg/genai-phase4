// Settings for query rewriting and multi-query retrieval. All can be changed in .env.

import { readNumber } from './llm.js';

const whole = (name, fallback, min, max) => readNumber(name, fallback, { min, max, integer: true });

export const getMultiQuerySettings = () => ({
  maxQueries: whole('MULTI_QUERY_MAX_QUERIES', 3, 0, 3), // alternatives per question
  resultsPerQuery: whole('MULTI_QUERY_RESULTS_PER_QUERY', 5, 1, 20),
  rrfK: whole('RRF_K', 60, 1, 1000),
  finalLimit: whole('MULTI_QUERY_FINAL_LIMIT', 5, 1, 20), // chunks sent to the model
});

// Rewriting and generation are optional extras, so they get one short attempt.
export const getQueryTimeoutMs = () => whole('QUERY_GENERATION_TIMEOUT_MS', 8000, 500, 60000);

export const MAX_QUERY_LENGTH = 300; // characters in a generated query
export const MAX_HISTORY_MESSAGES = 6;
export const MAX_HISTORY_MESSAGE_LENGTH = 2000;
