// Validates the optional conversation history sent with a follow-up question.

import { MAX_HISTORY_MESSAGES, MAX_HISTORY_MESSAGE_LENGTH } from '../config/multi-query.js';
import { AppError } from '../middleware/error.middleware.js';

export function readHistory(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > MAX_HISTORY_MESSAGES) {
    throw new AppError(400, `Field "history" must be an array of at most ${MAX_HISTORY_MESSAGES} messages`);
  }

  return value.map((message) => {
    const { role, content } = message ?? {};
    if (!['user', 'assistant'].includes(role) || typeof content !== 'string' || !content.trim()) {
      throw new AppError(400, 'Each history message needs a "role" (user or assistant) and text "content"');
    }
    if (content.length > MAX_HISTORY_MESSAGE_LENGTH) {
      throw new AppError(400, `History messages must be at most ${MAX_HISTORY_MESSAGE_LENGTH} characters`);
    }
    return { role, content: content.trim() };
  });
}
