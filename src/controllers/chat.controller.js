// HTTP handling for conversations.

import { MAX_MESSAGE_LENGTH } from '../config/chat.js';
import { AppError, toPublicError } from '../middleware/error.middleware.js';
import {
  chatWithHistory,
  deleteConversation,
  getConversation,
  streamChatWithHistory,
} from '../services/chat.service.js';
import { getLimitedString, sendSuccess } from '../utils/http.js';
import { getParameters } from '../utils/parameters.js';
import { sendEvent, startSse, writeEvent } from '../utils/sse.js';

// IDs are UUIDs that the server created.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function checkConversationId(id) {
  if (typeof id !== 'string' || !UUID_PATTERN.test(id)) {
    throw new AppError(400, 'Invalid conversationId');
  }
  return id.toLowerCase();
}

// Validation shared by the normal and streaming chat endpoints.
function readChatRequest(req) {
  const message = getLimitedString(req.body, 'message', MAX_MESSAGE_LENGTH);
  const parameters = getParameters(req.body, ['conversationId', 'message']);

  // Missing or null means "start a new conversation". Anything else must be valid.
  const rawId = req.body.conversationId ?? null;
  const conversationId = rawId === null ? null : checkConversationId(rawId);

  return { conversationId, message, parameters };
}

export async function postChatWithHistory(req, res) {
  const { conversationId, message, parameters } = readChatRequest(req);

  const result = await chatWithHistory(conversationId, message, parameters);

  sendSuccess(res, {
    conversationId: result.conversationId,
    message,
    reply: result.reply,
    model: result.model,
    usage: result.usage,
    finishReason: result.finishReason,
    historyLength: result.historyLength,
    parameters,
  });
}

export async function postChatStream(req, res) {
  const { conversationId, message, parameters } = readChatRequest(req);

  // "close" also fires after a normal finish, so check whether we ended it ourselves.
  const disconnected = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) disconnected.abort();
  });

  try {
    const result = await streamChatWithHistory(conversationId, message, parameters, {
      signal: disconnected.signal,
      onStart: (id) => {
        startSse(res);
        writeEvent(res, 'conversation', { conversationId: id });
      },
      onText: (content) => sendEvent(res, 'message', { content }, disconnected.signal),
    });

    // null means the client left: there is nobody to answer.
    if (!result) return;

    writeEvent(res, 'done', { done: true, ...result });
    res.end();
  } catch (error) {
    // Nothing sent yet: the error handler can still send a normal JSON response.
    if (!res.headersSent) throw error;

    // Already streaming: the status code is fixed, so report it as an event.
    if (disconnected.signal.aborted) return;
    writeEvent(res, 'error', toPublicError(error));
    res.end();
  }
}

export function getConversationById(req, res) {
  const conversation = getConversation(checkConversationId(req.params.id));

  sendSuccess(res, {
    conversationId: conversation.conversationId,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    messageCount: conversation.messages.length,
    messages: conversation.messages,
  });
}

export function deleteConversationById(req, res) {
  const id = checkConversationId(req.params.id);
  deleteConversation(id);

  sendSuccess(res, { conversationId: id, deleted: true });
}
