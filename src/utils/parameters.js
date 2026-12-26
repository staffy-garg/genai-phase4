// Validates the optional generation parameters in a chat request.

import {
  TEMPERATURE_RANGE,
  TOP_P_RANGE,
  getDefaultParameters,
  getMaxTokensLimit,
} from '../config/llm.js';
import { AppError } from '../middleware/error.middleware.js';

const PARAMETER_FIELDS = ['temperature', 'maxCompletionTokens', 'topP'];

function checkNumber(value, field, { min, max }) {
  // A string such as "0.7" is rejected: JSON can send real numbers.
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new AppError(400, `Field "${field}" must be a number from ${min} to ${max}`);
  }
}

// Returns the parameters to use: the caller's values, or the defaults.
// textFields: the other fields this endpoint accepts.
export function getParameters(body, textFields = ['message']) {
  const allowed = [...textFields, ...PARAMETER_FIELDS];

  // Rejecting unknown fields catches typos such as "topp" or "max_tokens",
  // which would otherwise be ignored without any warning.
  const unknown = Object.keys(body).filter((field) => !allowed.includes(field));
  if (unknown.length > 0) {
    throw new AppError(
      400,
      `Unsupported field(s): ${unknown.join(', ')}. Allowed: ${allowed.join(', ')}`
    );
  }

  const defaults = getDefaultParameters();

  // Destructuring defaults apply only when a field is missing, so 0 is kept
  // (and null is rejected below).
  const {
    temperature = defaults.temperature,
    maxCompletionTokens = defaults.maxCompletionTokens,
    topP = defaults.topP,
  } = body;

  checkNumber(temperature, 'temperature', TEMPERATURE_RANGE);
  checkNumber(topP, 'topP', TOP_P_RANGE);

  const limit = getMaxTokensLimit();
  if (!Number.isInteger(maxCompletionTokens) || maxCompletionTokens < 1 || maxCompletionTokens > limit) {
    throw new AppError(400, `Field "maxCompletionTokens" must be a whole number from 1 to ${limit}`);
  }

  return { temperature, maxCompletionTokens, topP };
}
