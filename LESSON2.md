# Lesson 2: Calling an LLM from your backend

## 1. What is Groq?

Groq is a company that runs AI models on its own hardware (called the LPU) and lets you use them over the internet. It is known for fast responses. Groq serves models made by others, such as OpenAI's open-weight `gpt-oss` models. Using `openai/gpt-oss-120b` on Groq does **not** mean you are calling OpenAI's API.

> Groq is not the same as **Grok**, which is xAI's chatbot.

## 2. What is an LLM inference API?

An **LLM** (large language model) is a model trained on large amounts of text. It generates a reply a piece at a time, and each piece is called a **token** (often a word or part of a word).

**Training** builds the model. **Inference** is using the finished model to produce output. An inference API lets you send text over HTTPS and get generated text back, without running the model yourself.

## 3. How the Groq SDK works

The API is plain HTTPS and JSON. The `groq-sdk` package wraps it in JavaScript functions, and adds your key to each request, sets timeouts, retries some failures and throws typed errors.

In [src/config/groq.js](src/config/groq.js):

```js
client = new Groq({
  apiKey: requireEnv('GROQ_API_KEY'),
  timeout: 30 * 1000,
  maxRetries: 2,
});
```

The client is created on the first AI request, so your Lesson 1 endpoints still work without a key.

## 4. Chat completions

"Chat completion" means: here is a conversation, write the next message. In [src/services/ai.service.js](src/services/ai.service.js):

```js
const completion = await getGroqClient().chat.completions.create({
  model,
  messages: [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: message },
  ],
  max_completion_tokens: MAX_COMPLETION_TOKENS,
});
```

- `model`: which model answers.
- `messages`: the conversation so far.
- `max_completion_tokens`: a cap on the answer's length. `gpt-oss` models reason before answering, and that reasoning counts towards the cap.

## 5. System and user messages

- **system**: your instructions as the developer (tone, role, rules).
- **user**: what the person using your app typed.
- **assistant**: the model's replies. You would send earlier ones back to give it memory, which is chat history (not in this lesson).

The model remembers nothing between requests. Each call stands alone.

A system prompt guides the model but is not a security barrier: a user can try to talk the model out of it. Never put secrets in it.

## 6. How a request travels

1. `POST /api/ai/chat` arrives, and `express.json()` parses the body.
2. [ai.routes.js](src/routes/ai.routes.js) sends it to `postChat`.
3. [ai.controller.js](src/controllers/ai.controller.js) validates and trims the message.
4. `generateReply` in the service adds the system prompt and calls Groq.
5. The controller sends the result back.

Your key stays on the server. The client only ever talks to your backend.

## 7. How the answer comes back

Groq returns JSON shaped like this (shortened):

```json
{
  "choices": [
    { "message": { "role": "assistant", "content": "Generative AI is..." }, "finish_reason": "stop" }
  ],
  "usage": { "prompt_tokens": 40, "completion_tokens": 90, "total_tokens": 130 }
}
```

The text is read with:

```js
const reply = completion.choices?.[0]?.message?.content?.trim();
```

`?.` avoids a crash if something is missing. A `finish_reason` of `length` means the answer was cut off by the token cap.

## 8. Why services and controllers?

| Layer      | Knows about           | Does not know about |
| ---------- | --------------------- | ------------------- |
| Route      | URLs and methods      | Logic               |
| Controller | `req`, `res`, input   | Groq                |
| Service    | Groq, prompts         | `req`, `res`        |
| Config     | Keys, client settings | Endpoints           |

You can change the prompt or provider without touching HTTP code, and reuse `generateReply` from another endpoint.

## 9. Error handling

The service catches SDK errors and translates them in `toAppError`:

| Problem                     | Your API returns |
| --------------------------- | ---------------- |
| Invalid key or no access    | 502              |
| Rate limit                  | 429              |
| Model missing or retired    | 503              |
| Network failure             | 503              |
| Timeout                     | 504              |
| Missing environment setting | 503              |
| Other Groq errors           | 502              |

An invalid Groq key gives 502, not 401, because **your server's** key is wrong, not the caller's.

The client gets a short safe message. The terminal shows the error type, status and code.

The SDK retries network errors, rate limits and server errors up to 2 times, so a failing request can take a while before you see the error.

`postChat` is `async`. Express 5 passes its errors to the error handler automatically, so no `try/catch` is needed in the controller.

## 10. Changing the model

1. Check the [models](https://console.groq.com/docs/models) and [deprecations](https://console.groq.com/docs/deprecations) pages. In December 2026 the models page still listed some models that the deprecations page showed as shut down for free and developer accounts.
2. Edit `GROQ_MODEL` in `.env`.
3. Restart the server (nodemon does not watch `.env`).

No code changes are needed.

## Practice exercises

1. Change the system prompt so the assistant answers as if teaching a 10-year-old. Compare the replies.
2. Add `finishReason` and `usage` to the chat response.
3. Add an optional `temperature` field (a number from 0 to 2), validate it and pass it to Groq. Ask the same question at 0 and at 1.5.
4. Add `POST /api/ai/summarize`, which uses the model to summarize `text`. Reuse the service pattern.
5. Make `GET /api/ai/models` return only active models with a context window of at least 100,000.

## Quiz

1. What is the difference between training and inference?
2. Which message role holds your developer instructions?
3. Does the model remember your previous request?
4. Why does an invalid Groq key produce 502 instead of 401?
5. Where is the only place the code calls Groq?
6. What do you change to use a different model?

<details>
<summary>Answers</summary>

1. Training builds the model; inference uses it to generate output.
2. `system`.
3. No. You would have to send the history again.
4. The server's credentials are wrong; the caller did nothing wrong.
5. `src/services/ai.service.js`.
6. `GROQ_MODEL` in `.env`, then restart.

</details>
