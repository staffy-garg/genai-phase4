// Small helpers shared by all controllers.

import { AppError } from '../middleware/error.middleware.js';

// Sends every successful response in the same shape.
export function sendSuccess(res, data) {
  res.status(200).json({ success: true, data });
}

// Returns a required text field from the request body, or throws a 400 error.
// In Express 5, req.body is undefined when no JSON body was sent.
export function getRequiredString(body, field) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(
      400,
      'Request body must be a JSON object sent with Content-Type: application/json'
    );
  }

  const value = body[field];

  if (value === undefined) {
    throw new AppError(400, `Field "${field}" is required`);
  }

  if (typeof value !== 'string') {
    throw new AppError(400, `Field "${field}" must be a string`);
  }

  if (value.trim() === '') {
    throw new AppError(400, `Field "${field}" must not be empty`);
  }

  return value;
}

// A required text field, trimmed and with a maximum length.
export function getLimitedString(body, field, maxLength) {
  const value = getRequiredString(body, field).trim();

  if (value.length > maxLength) {
    throw new AppError(400, `Field "${field}" must be at most ${maxLength} characters`);
  }

  return value;
}
