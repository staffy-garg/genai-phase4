// Settings for conversational memory. All of them can be changed in .env.

import { readNumber } from './llm.js';

const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful AI assistant. Answer clearly and accurately, ' +
  'and use what the user has told you earlier in this conversation.';

export const MAX_MESSAGE_LENGTH = 4000; // characters in one user message

export function getChatSettings() {
  const whole = (name, fallback, min) =>
    readNumber(name, fallback, { min, max: Number.MAX_SAFE_INTEGER, integer: true });

  return {
    systemPrompt: process.env.CHAT_SYSTEM_PROMPT?.trim() || DEFAULT_SYSTEM_PROMPT,
    // Stored user + assistant messages per conversation (the system prompt is extra).
    maxHistoryMessages: whole('CHAT_MAX_HISTORY_MESSAGES', 20, 2),
    // Total characters of history, so long messages cannot make requests huge.
    maxHistoryChars: whole('CHAT_MAX_HISTORY_CHARS', 24000, 1000),
    // Conversations held in memory before the least recently used one is removed.
    maxConversations: whole('CHAT_MAX_CONVERSATIONS', 1000, 1),
  };
}
