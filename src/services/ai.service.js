// The only file that talks to Groq. It knows nothing about req or res.

import Groq from 'groq-sdk';
import { getGroqClient, getGroqModel } from '../config/groq.js';
import { readNumber } from '../config/llm.js';
import { AppError } from '../middleware/error.middleware.js';

const SYSTEM_PROMPT =
  'You are a helpful AI assistant. Answer questions clearly and accurately. ' +
  'Explain technical concepts in simple language.';

// Turns a Groq SDK error into a safe error for our own clients.
// Groq's own error text is never sent to the client.
function toAppError(error) {
  // Our own errors (for example "not configured") are already safe.
  if (error instanceof AppError) return error;

  // Anything that is not from Groq is a bug: let the error handler log it as a 500.
  if (!(error instanceof Groq.APIError)) return error;

  // error.error is the JSON body Groq sent back: { error: { message, type, code } }
  const code = error.error?.error?.code;

  // Short log line for you. It contains no API key and no user message.
  console.error(`Groq request failed: ${error.constructor.name} status=${error.status ?? 'none'} code=${code ?? 'none'}`);

  const fail = (status, message, extra) =>
    new AppError(status, message, { expose: true, ...extra });

  // A timeout is a special kind of connection error, so it must be checked first.
  if (error instanceof Groq.APIConnectionTimeoutError) {
    return fail(504, 'The AI provider took too long to respond');
  }
  if (error instanceof Groq.APIConnectionError) {
    return fail(503, 'Could not reach the AI provider');
  }
  // 401/403 mean OUR key or permissions are wrong, not the caller's, so this is not a 401.
  if (error instanceof Groq.AuthenticationError) {
    return fail(502, 'The AI provider rejected the server credentials');
  }
  if (error instanceof Groq.RateLimitError) {
    return fail(429, 'AI rate limit reached. Please try again later', {
      retryAfter: error.headers?.get('retry-after'),
    });
  }
  if (error.status === 404 || code === 'model_not_found' || code === 'model_decommissioned') {
    return fail(503, 'The configured AI model is unavailable');
  }
  if (error.status === 413) {
    return fail(413, 'The request is too large. Lower maxCompletionTokens or shorten the message');
  }
  if (error instanceof Groq.PermissionDeniedError) {
    return fail(502, 'The AI provider denied access to this request');
  }

  return fail(502, 'The AI provider could not process the request');
}

// Builds the request shared by normal and streaming calls.
// Each property is listed on purpose, so nothing else can reach Groq.
// Our names are camelCase; Groq's names are snake_case.
function buildRequest(model, message, parameters, systemPrompt, history) {
  return {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      ...history,
      { role: 'user', content: message },
    ],
    temperature: parameters.temperature,
    max_completion_tokens: parameters.maxCompletionTokens,
    top_p: parameters.topP,
  };
}

// Converts Groq's token counts to our names; null when Groq sent none.
function toUsage(usage) {
  return usage
    ? {
        promptTokens: usage.prompt_tokens,
        completionTokens: usage.completion_tokens,
        totalTokens: usage.total_tokens,
      }
    : null;
}

// The error for a reply that contains no text.
export function emptyReplyError(finishReason) {
  // Reasoning models can spend every token on reasoning and never start the answer.
  if (finishReason === 'length') {
    return new AppError(
      422,
      'The model reached maxCompletionTokens before writing an answer. Increase it and try again'
    );
  }
  return new AppError(502, 'The AI provider returned an empty reply', { expose: true });
}

// parameters: { temperature, maxCompletionTokens, topP }, already validated.
// history: earlier { role, content } messages, oldest first (empty for one-off requests).
export async function generateReply(message, parameters, systemPrompt = SYSTEM_PROMPT, history = []) {
  try {
    const model = getGroqModel();

    const completion = await getGroqClient().chat.completions.create(
      buildRequest(model, message, parameters, systemPrompt, history)
    );

    const choice = completion.choices?.[0];
    const reply = choice?.message?.content?.trim();

    if (!reply) throw emptyReplyError(choice?.finish_reason);

    return {
      reply,
      model,
      usage: toUsage(completion.usage),
      finishReason: choice.finish_reason ?? null,
    };
  } catch (error) {
    throw toAppError(error);
  }
}

// A short request whose reply must be JSON. Returns the raw text for the caller
// to validate. It does not retry: the caller has a safe fallback.
export async function generateJson(message, systemPrompt, schema, { timeout }) {
  try {
    const model = getGroqModel();
    const parameters = { temperature: 0, maxCompletionTokens: 1024, topP: 1 };
    const request = (response_format) =>
      getGroqClient().chat.completions.create(
        { ...buildRequest(model, message, parameters, systemPrompt, []), response_format },
        { timeout, maxRetries: 0 }
      );

    let completion;
    try {
      completion = await request({ type: 'json_schema', json_schema: { name: 'result', strict: true, schema } });
    } catch (error) {
      // Not every model supports a schema; plain JSON mode is the next best.
      if (!(error instanceof Groq.BadRequestError)) throw error;
      completion = await request({ type: 'json_object' });
    }

    return completion.choices?.[0]?.message?.content ?? '';
  } catch (error) {
    throw toAppError(error);
  }
}

// Starts a streaming reply. Errors such as a bad key or a rate limit are thrown
// here, before any text arrives. Returns null if `signal` was aborted.
export async function openReplyStream(message, parameters, systemPrompt, history, signal) {
  const stalled = new AbortController();

  try {
    const model = getGroqModel();
    // The SDK's timeout stops once the response starts, so we time the gaps ourselves.
    const idleMs = readNumber('STREAM_IDLE_TIMEOUT_MS', 30000, { min: 100, max: 600000, integer: true });

    const stream = await getGroqClient().chat.completions.create(
      { ...buildRequest(model, message, parameters, systemPrompt, history), stream: true },
      // Aborting either signal cancels the request to Groq.
      { signal: AbortSignal.any([signal, stalled.signal]) }
    );

    // Calls onText for every piece of text. Returns { model, finishReason, usage }
    // when the reply is complete, or null if `signal` was aborted.
    const read = async (onText) => {
      let finishReason = null;
      let usage = null;
      let timer = setTimeout(() => stalled.abort(), idleMs);

      try {
        for await (const chunk of stream) {
          clearTimeout(timer);

          if (chunk.x_groq?.error) {
            throw new AppError(502, 'The AI provider stopped the reply early', { expose: true });
          }

          const text = chunk.choices?.[0]?.delta?.content;
          if (text) await onText(text);

          finishReason = chunk.choices?.[0]?.finish_reason ?? finishReason;
          usage = toUsage(chunk.x_groq?.usage ?? chunk.usage) ?? usage;

          timer = setTimeout(() => stalled.abort(), idleMs);
        }

        // An aborted or cut-off stream can end the loop WITHOUT an error.
        if (signal.aborted) return null;
        if (stalled.signal.aborted) {
          throw new AppError(504, 'The AI provider took too long to respond', { expose: true });
        }
        if (!finishReason) {
          throw new AppError(502, 'The AI provider stopped the reply early', { expose: true });
        }

        return { model, finishReason, usage };
      } catch (error) {
        if (signal.aborted) return null;
        if (error instanceof AppError || error instanceof Groq.APIError) throw toAppError(error);

        console.error(`Groq stream failed: ${error.name}`);
        throw new AppError(502, 'The connection to the AI provider was lost', { expose: true });
      } finally {
        clearTimeout(timer);
      }
    };

    return { read };
  } catch (error) {
    if (signal.aborted) return null;
    throw toAppError(error);
  }
}

export async function listModels() {
  try {
    const response = await getGroqClient().models.list();

    return response.data
      .map((model) => ({
        id: model.id,
        ownedBy: model.owned_by,
        active: model.active,
        contextWindow: model.context_window,
        maxCompletionTokens: model.max_completion_tokens,
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
  } catch (error) {
    throw toAppError(error);
  }
}
