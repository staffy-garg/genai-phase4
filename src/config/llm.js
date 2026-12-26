// Ranges and default values for the generation parameters.

import { AppError } from '../middleware/error.middleware.js';

export const PROVIDER = 'Groq';

// Ranges from Groq's API reference: https://console.groq.com/docs/api-reference
export const TEMPERATURE_RANGE = { min: 0, max: 2 };
export const TOP_P_RANGE = { min: 0, max: 1 };

// Reads a number from .env, using the fallback when the variable is not set.
export function readNumber(name, fallback, { min, max, integer = false }) {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;

  const value = Number(raw);
  const valid =
    Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value));

  if (!valid) {
    console.error(`Invalid environment variable: ${name} (allowed: ${min} to ${max})`);
    throw new AppError(503, 'AI service is not configured correctly on the server', { expose: true });
  }

  return value;
}

// The largest maxCompletionTokens a caller may ask for. This is OUR limit, to keep
// usage under control. Each model also has its own maximum (see GET /api/ai/models).
export function getMaxTokensLimit() {
  return readNumber('GROQ_MAX_COMPLETION_TOKENS_LIMIT', 8192, {
    min: 1,
    max: Number.MAX_SAFE_INTEGER,
    integer: true,
  });
}

// The values used when a request does not send its own.
export function getDefaultParameters() {
  const limit = getMaxTokensLimit();

  return {
    temperature: readNumber('GROQ_DEFAULT_TEMPERATURE', 0.7, TEMPERATURE_RANGE),
    maxCompletionTokens: readNumber('GROQ_DEFAULT_MAX_COMPLETION_TOKENS', Math.min(2048, limit), {
      min: 1,
      max: limit,
      integer: true,
    }),
    topP: readNumber('GROQ_DEFAULT_TOP_P', 1, TOP_P_RANGE),
  };
}
