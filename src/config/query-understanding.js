// Settings for automatic category detection. All can be changed in .env.

import { readNumber } from './llm.js';

// The model's "confidence" is its own guess, NOT a measured probability.
export const getMinConfidence = () => readNumber('AUTO_FILTER_MIN_CONFIDENCE', 0.7, { min: 0, max: 1 });

export const getClassifierTimeoutMs = () =>
  readNumber('CLASSIFIER_TIMEOUT_MS', 8000, { min: 500, max: 60000, integer: true });

// "General" documents apply to everyone, so automatic filtering keeps them.
export const includeGeneral = () => process.env.AUTO_FILTER_INCLUDE_GENERAL?.trim().toLowerCase() !== 'false';
