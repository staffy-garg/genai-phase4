# Lesson 6: Streaming with Groq and SSE

Request examples, curl commands and troubleshooting are in the [README](README.md#streaming-lesson-6).

## The journey of one chunk

```
Groq  --chunk-->  ai.service (for await)  --onText(text)-->  chat.service (adds to reply)
      --onText(content)-->  chat.controller  --res.write()-->  your client
```

## New files

### [src/utils/sse.js](src/utils/sse.js)

- `startSse(res)` sends the status 200 and SSE headers.
- `writeEvent(res, event, data)` writes `event:`, `data:` and the blank line.
- `sendEvent(...)` does the same, and waits if the client is reading slowly (this is called **backpressure**).

### [test/stream.test.js](test/stream.test.js)

A fake Groq server streams replies, fails halfway, hangs, and rejects requests, so each path can be tested without using tokens.

## New and changed functions

### `openReplyStream` in [ai.service.js](src/services/ai.service.js)

Calls Groq with `stream: true`. A bad key or rate limit is thrown here, **before** any SSE header, so you still get a normal status code. It returns `read(onText)`:

```js
for await (const chunk of stream) {
  const text = chunk.choices?.[0]?.delta?.content;
  if (text) await onText(text);
}
```

`for await` pauses until the next chunk arrives. A chunk holds a `delta`, meaning only the new text. Some chunks have no text, so we check.

Three things can end a stream early without the loop throwing, so they are checked after it: the client left, no data arrived for 30 seconds, or there was no `finish_reason`.

`buildRequest`, `toUsage` and `emptyReplyError` hold code now shared with the non-streaming call.

### `startTurn` and `streamChatWithHistory` in [chat.service.js](src/services/chat.service.js)

`startTurn` loads the history, locks the conversation and provides `save` and `finish`. Both chat endpoints use it, so they follow the same storage rules.

`streamChatWithHistory` collects the pieces in `reply` and saves once, at the end. `finally` unlocks the conversation whatever happens.

### `postChatStream` in [chat.controller.js](src/controllers/chat.controller.js)

```js
res.on('close', () => {
  if (!res.writableEnded) disconnected.abort();
});
```

`close` fires on every response. If we had not ended it ourselves, the client left, and `abort()` cancels the request to Groq. `readChatRequest` shares validation with the non-streaming endpoint.

In the `catch`: before headers, `throw` to the normal error handler; after headers, write an `error` event. HTTP allows only one status line, and it has already been sent.

### `toPublicError` in [error.middleware.js](src/middleware/error.middleware.js)

The rule for what is safe to show, moved out of `errorHandler` so that SSE errors follow it too.

## Try it

1. Run the curl command and watch the events arrive.
2. Send `"maxCompletionTokens": 150` with a long question. What is `saved`?
3. Press Ctrl+C mid-reply, then fetch the conversation. What is stored?
4. Add a `chunkCount` field to the `done` event.
