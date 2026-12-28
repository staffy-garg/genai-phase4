import { ApiError, api, checkBody, request, toApiError } from './api.js';
import { retrievalRequest } from './searchService.js';

export const sendMessage = (body, signal) =>
  request({ url: '/api/ai/chat-with-history', method: 'post', data: body, signal });

export const getConversation = (id) => request({ url: `/api/ai/conversations/${id}` });

export const deleteConversation = (id) => request({ url: `/api/ai/conversations/${id}`, method: 'delete' });

// /api/rag/ask-enhanced puts its fields at the top level, not inside "data".
export async function askDocuments(options, signal) {
  const { history, multiQuery, strategy, rerank } = options;
  const hybrid = strategy === 'hybrid';
  // Hybrid search rewrites follow-ups too, but searches a single query.
  const request = { ...retrievalRequest(options), history, ...(!hybrid && { multiQuery }) };
  const body = checkBody(await api.post(!hybrid ? '/api/rag/ask-enhanced' : rerank ? '/api/rag/ask-reranked' : '/api/rag/ask-hybrid', request, { signal }));
  if (typeof body.answer !== 'string' || !Array.isArray(body.sources)) {
    throw new ApiError('The server sent an unexpected answer.');
  }
  return body;
}

// Reads one "event: name\ndata: {json}" block.
function parseEvent(block) {
  let event = 'message';
  let data = '';
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) data += line.slice(5).trim();
  }
  return data ? { event, data: JSON.parse(data) } : null;
}

// Streams a reply. onText is called for each piece; resolves with the "done" data.
export async function streamMessage(body, { signal, onText }) {
  // The fetch adapter lets the browser read the response while it arrives.
  const response = await api.post('/api/ai/chat-stream', body, {
    adapter: 'fetch',
    responseType: 'stream',
    timeout: 0,
    signal,
    validateStatus: () => true, // errors are read below, because the body is a stream
  });

  if (response.status !== 200) {
    const data = await new Response(response.data).json().catch(() => null);
    throw toApiError({ response: { ...response, data } });
  }

  const reader = response.data.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let conversationId = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;

    // Events are separated by a blank line. The last part may be incomplete.
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop();

    for (const block of blocks) {
      const parsed = parseEvent(block);
      if (!parsed) continue;
      const { event, data } = parsed;
      if (event === 'conversation') conversationId = data.conversationId;
      else if (event === 'message') onText(data.content);
      else if (event === 'error') throw new ApiError(data.message, { status: data.statusCode });
      else if (event === 'done') return { ...data, conversationId };
    }
  }
  throw new ApiError('The reply was interrupted before it finished.');
}
