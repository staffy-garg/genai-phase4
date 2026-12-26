// Conversational memory: load the history, ask the model, save the new messages.

import { randomUUID } from 'node:crypto';
import { getChatSettings } from '../config/chat.js';
import { AppError } from '../middleware/error.middleware.js';
import {
  findConversation,
  removeConversation,
  saveConversation,
} from '../store/conversation.store.js';
import { emptyReplyError, generateReply, openReplyStream } from './ai.service.js';

// Conversations that are waiting for a reply right now.
const busy = new Set();

// Keeps the newest messages. Messages are removed in user + assistant PAIRS,
// so the history always starts with "user" and the roles keep alternating.
export function trimHistory(messages, { maxHistoryMessages, maxHistoryChars }) {
  let trimmed = messages;
  const length = () => trimmed.reduce((total, m) => total + m.content.length, 0);

  // "> 2" means the latest exchange is always kept.
  while (trimmed.length > 2 && (trimmed.length > maxHistoryMessages || length() > maxHistoryChars)) {
    trimmed = trimmed.slice(2);
  }

  return trimmed;
}

export function getConversation(id) {
  const conversation = findConversation(id);
  if (!conversation) {
    throw new AppError(404, 'Conversation not found');
  }
  return conversation;
}

export function deleteConversation(id) {
  if (!removeConversation(id)) {
    throw new AppError(404, 'Conversation not found');
  }
}

// Begins one exchange: loads the history and locks the conversation.
// conversationId is null for a new conversation. Always call finish() afterwards.
function startTurn(conversationId) {
  const settings = getChatSettings();
  const existing = conversationId ? getConversation(conversationId) : null;
  const id = existing?.conversationId ?? randomUUID();

  // Two requests at once would both read the same history, so allow only one.
  if (busy.has(id)) {
    throw new AppError(409, 'This conversation is still waiting for a reply. Try again shortly');
  }
  busy.add(id);

  const startedAt = new Date().toISOString();
  const history = existing?.messages ?? [];

  return {
    id,
    history,
    systemPrompt: settings.systemPrompt,

    // Saves the user message and the reply together, only after success. A failed
    // request changes nothing, so retrying it cannot create a duplicate.
    save(message, reply) {
      // It may have been deleted while we waited. Do not bring it back.
      if (existing && findConversation(id) !== existing) {
        throw new AppError(404, 'Conversation was removed while waiting for the reply');
      }

      const messages = trimHistory(
        [...history, { role: 'user', content: message }, { role: 'assistant', content: reply }],
        settings
      );

      const conversation = existing ?? { conversationId: id, createdAt: startedAt };
      conversation.messages = messages;
      conversation.updatedAt = new Date().toISOString();
      saveConversation(conversation, settings.maxConversations);

      return messages.length;
    },

    finish() {
      busy.delete(id);
    },
  };
}

export async function chatWithHistory(conversationId, message, parameters) {
  const turn = startTurn(conversationId);

  try {
    // Sent to Groq: system prompt + history + the new message.
    const result = await generateReply(message, parameters, turn.systemPrompt, turn.history);
    const historyLength = turn.save(message, result.reply);

    return { conversationId: turn.id, ...result, historyLength };
  } finally {
    turn.finish();
  }
}

// The same exchange, delivered piece by piece.
// onStart(conversationId) runs once Groq has accepted the request.
// onText(text) runs for every piece. Returns null if `signal` was aborted.
export async function streamChatWithHistory(
  conversationId,
  message,
  parameters,
  { signal, onStart, onText }
) {
  const turn = startTurn(conversationId);

  try {
    const stream = await openReplyStream(
      message,
      parameters,
      turn.systemPrompt,
      turn.history,
      signal
    );
    if (!stream) return null;

    onStart(turn.id);

    let reply = '';
    const outcome = await stream.read(async (text) => {
      reply += text;
      await onText(text);
    });
    if (!outcome) return null;

    if (!reply.trim()) throw emptyReplyError(outcome.finishReason);

    // Only a reply the model finished ("stop") is saved. One cut off by the
    // token limit is incomplete.
    const saved = outcome.finishReason === 'stop';
    const historyLength = saved ? turn.save(message, reply.trim()) : turn.history.length;

    return { ...outcome, saved, historyLength };
  } finally {
    turn.finish();
  }
}
