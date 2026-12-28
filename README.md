# Generative AI Learning – Phase 4

A small Express 5 API. Lesson 1 covers Express fundamentals; Lesson 2 adds AI chat using the Groq API; Lesson 3 adds model and generation settings; Lesson 4 adds prompt engineering. See [LESSON2.md](LESSON2.md), [LESSON3.md](LESSON3.md) and [LESSON4.md](LESSON4.md) for explanations, exercises and quizzes.

## Installation

You need Node.js 22 or newer, and Docker (for Lesson 7).

```bash
npm install
```

If `.env` does not exist, copy it from the example:

```bash
cp .env.example .env
```

| Variable       | Used in  | Purpose                       |
| -------------- | -------- | ----------------------------- |
| `PORT`         | Lesson 1 | Server port (default `3000`)  |
| `GROQ_API_KEY` | Lesson 2 | Your secret Groq API key      |
| `GROQ_MODEL`   | Lesson 2 | The Groq model to use         |

Create a key at https://console.groq.com/keys. Choose a model from https://console.groq.com/docs/models and check it against https://console.groq.com/docs/deprecations (for example `openai/gpt-oss-20b` or `openai/gpt-oss-120b`, current in December 2026).

Never commit `.env`. It is already listed in `.gitignore`.

Optional Lesson 3 settings (the built-in default applies when a variable is missing or empty):

| Variable                             | Default | Allowed                  | Purpose                               |
| ------------------------------------ | ------- | ------------------------ | ------------------------------------- |
| `GROQ_DEFAULT_TEMPERATURE`           | `0.7`   | 0 to 2                   | Temperature when a request omits it   |
| `GROQ_DEFAULT_MAX_COMPLETION_TOKENS` | `2048`  | 1 to the limit below     | Token cap when a request omits it     |
| `GROQ_DEFAULT_TOP_P`                 | `1`     | 0 to 1                   | Top-p when a request omits it         |
| `GROQ_MAX_COMPLETION_TOKENS_LIMIT`   | `8192`  | 1 or more                | Largest value a request may ask for   |

If the limit is below 2048, the default token cap is lowered to match it. Restart the server after editing `.env`.

## Generation parameters

**Temperature (0 to 2)** controls how adventurous word choice is. The model has a list of likely next tokens, each with a probability. A low temperature favours the most likely ones, giving focused and repeatable answers (good for facts and code). A high temperature gives less likely ones more chance, giving varied answers (good for brainstorming), with more risk of nonsense. `0` is the most repeatable, but identical output is still not guaranteed.

**Max completion tokens** is the most the model may generate for one reply. A token is a word or part of a word. It is a ceiling, not a target: asking for 500 does not make the answer 500 tokens long. `gpt-oss` models reason before answering and that reasoning counts too, so a very small cap can leave no room for an answer (you get a 422). If `usage.completionTokens` equals your cap, the answer was probably cut off.

**Top-p (0 to 1)** limits which tokens can be picked. With `0.1`, only the most likely tokens that together make up 10% of the probability are considered. With `1`, all are considered.

Temperature and top-p both control randomness. Change one at a time so you can tell which had the effect.

## Running the project

```bash
npm run dev    # development: restarts automatically when you save a file
npm start      # normal run
```

The server runs at `http://localhost:3000`. nodemon does not watch `.env`, so restart the server after changing it.

## Response format

Success:

```json
{ "success": true, "data": {} }
```

Error:

```json
{ "success": false, "error": { "statusCode": 400, "message": "..." } }
```

## API endpoints

| Method | Path             | Description                          |
| ------ | ---------------- | ------------------------------------ |
| GET    | `/`              | Welcome message                      |
| GET    | `/api/health`    | Server status and timestamp          |
| GET    | `/api/about`     | Name, version and technology stack   |
| POST   | `/api/message`   | Echoes your message                  |
| POST   | `/api/summarize` | Counts characters and words          |
| POST   | `/api/ai/chat`   | Asks the Groq model a question       |
| GET    | `/api/ai/models` | Lists models available to your key   |
| GET    | `/api/ai/config` | Shows the current AI settings        |
| POST   | `/api/ai/prompt-test`   | Tries your own system prompt  |
| POST   | `/api/ai/template-test` | Uses a ready-made template    |
| POST   | `/api/ai/prompt-chain`  | Extracts points, then summarizes them |
| POST   | `/api/ai/content-generator` | Writes content for a topic, tone and audience |
| POST   | `/api/ai/chat-with-history` | Chat that remembers earlier messages |
| POST   | `/api/ai/chat-stream` | Like chat with history, but streams the reply |
| GET    | `/api/ai/conversations/:id` | Shows a conversation |
| POST   | `/api/vectors/index`  | Stores documents and their embeddings |
| POST   | `/api/vectors/search` | Finds documents by meaning |
| GET    | `/api/vectors/health` | Checks that Qdrant is reachable |
| POST   | `/api/rag/ask`    | Answers a question from your documents |
| POST   | `/api/rag/search` | Shows what would be retrieved, without calling Groq |
| GET    | `/api/rag/health` | Status of Qdrant, the embedding model and Groq settings |
| POST   | `/api/documents/upload` | Uploads a PDF, DOCX or TXT file |
| GET    | `/api/documents`        | Lists indexed documents |
| GET    | `/api/documents/:id`    | Shows one document |
| DELETE | `/api/documents/:id`    | Deletes a document and its chunks |
| DELETE | `/api/ai/conversations/:id` | Deletes a conversation |

### GET /

```json
{ "success": true, "data": { "message": "Welcome to the Generative AI Learning API" } }
```

### GET /api/health

```json
{ "success": true, "data": { "status": "ok", "timestamp": "2026-01-01T10:00:00.000Z" } }
```

### GET /api/about

```json
{
  "success": true,
  "data": {
    "name": "genai-phase4",
    "version": "1.0.0",
    "techStack": ["Node.js", "Express 5", "JavaScript (ES Modules)", "Groq API", "dotenv", "nodemon"]
  }
}
```

### POST /api/message

Request:

```json
{ "message": "Hello" }
```

Response:

```json
{ "success": true, "data": { "reply": "You said: Hello" } }
```

### POST /api/summarize

This is a practice endpoint. It counts text and does not summarize it.

Request:

```json
{ "text": "Express makes APIs simple" }
```

Response:

```json
{ "success": true, "data": { "characterCount": 25, "wordCount": 4 } }
```

`characterCount` includes spaces. An emoji usually counts as one character, but some emoji are built from several and count as more.

### POST /api/ai/chat

Only `message` is required (trimmed, at most 4000 characters).

| Field                 | Type         | Range              |
| --------------------- | ------------ | ------------------ |
| `message`             | string       | 1 to 4000 characters |
| `temperature`         | number       | 0 to 2             |
| `maxCompletionTokens` | whole number | 1 to 8192 (configurable) |
| `topP`                | number       | 0 to 1             |

Any other field, `null`, or a number sent as a string (`"0.7"`) returns 400. This catches typos such as `max_tokens`.

Request:

```json
{
  "message": "Explain RAG in simple words",
  "temperature": 0.7,
  "maxCompletionTokens": 500,
  "topP": 1
}
```

Response (token counts vary):

```json
{
  "success": true,
  "data": {
    "message": "Explain RAG in simple words",
    "reply": "(text generated by the model)",
    "model": "openai/gpt-oss-120b",
    "usage": { "promptTokens": 101, "completionTokens": 240, "totalTokens": 341 },
    "parameters": { "temperature": 0.7, "maxCompletionTokens": 500, "topP": 1 }
  }
}
```

`parameters` shows the values actually used. `usage` comes from Groq and is `null` if Groq sends none. `promptTokens` includes the system prompt and formatting added around your message.

### GET /api/ai/config

No API key is needed, and the key is never returned.

```json
{
  "success": true,
  "data": {
    "provider": "Groq",
    "model": "openai/gpt-oss-120b",
    "defaultTemperature": 0.7,
    "defaultMaxCompletionTokens": 2048,
    "defaultTopP": 1
  }
}
```

### GET /api/ai/models

```json
{
  "success": true,
  "data": {
    "count": 1,
    "models": [
      {
        "id": "openai/gpt-oss-120b",
        "ownedBy": "OpenAI",
        "active": true,
        "contextWindow": 131072,
        "maxCompletionTokens": 65536
      }
    ]
  }
}
```

The list also includes speech and safety models, which do not work with the chat endpoint.

### Errors

| Status | When                                                              |
| ------ | ----------------------------------------------------------------- |
| 400    | Missing field, wrong type or range, unsupported field, or bad JSON |
| 404    | Unknown route or wrong method                                     |
| 413    | Body larger than 100 KB, or too large for Groq                    |
| 422    | Token cap used up before any answer was written                   |
| 429    | Groq rate limit reached (see the `Retry-After` header)            |
| 500    | Unexpected server error                                           |
| 502    | Groq rejected the key, denied access, failed, or sent no reply    |
| 503    | Missing configuration, model unavailable, or Groq unreachable     |
| 504    | Groq took too long to respond                                     |

Example: sending `{ "message": "   " }` to `/api/message` returns:

```json
{ "success": false, "error": { "statusCode": 400, "message": "Field \"message\" must not be empty" } }
```

## Prompt engineering

A **prompt** is the text you give a model. **Prompt engineering** means writing it so the model is more likely to do what you want: say the task, give the context, set limits, describe the output, then test and revise. It improves the odds; it guarantees nothing.

### How system prompts work

Each request sends two messages. The **system** message is the developer's instructions; the **user** message is the input for this request. The model reads both and gives the system message priority, but not absolutely. It remembers nothing between requests.

### Techniques

Each example body works with `POST /api/ai/prompt-test`.

**Zero-shot**: ask with no examples.

```json
{ "systemPrompt": "You are a helpful assistant.", "message": "Translate 'good morning' into French." }
```

**Few-shot**: show examples of input and output so the model copies the pattern. The `sentiment_analyzer` template does this.

```json
{ "systemPrompt": "Turn product names into hashtags.\nBlue Water Bottle -> #BlueWaterBottle\nSmart Desk Lamp -> #SmartDeskLamp", "message": "Wireless Phone Charger" }
```

**Role**: say who the model should be.

```json
{ "systemPrompt": "You are an experienced Node.js teacher.", "message": "Explain Express middleware." }
```

**Context**: give background the model cannot know.

```json
{ "systemPrompt": "The reader knows PHP but has never used Node.js. The team uses Express 5.", "message": "How are routes defined?" }
```

**Instruction**: state the steps to follow.

```json
{ "systemPrompt": "First define the term. Then give one example. Then list two common mistakes.", "message": "Environment variables" }
```

**Structured output**: describe the shape you want.

```json
{ "systemPrompt": "Reply with JSON only: {\"language\": string, \"difficulty\": \"easy\" | \"medium\" | \"hard\"}", "message": "Recursion in JavaScript", "temperature": 0 }
```

**Constraint**: set limits.

```json
{ "systemPrompt": "Answer in at most 30 words. Do not use jargon.", "message": "What is an API?" }
```

**Prompt chaining**: split a job into steps, each with its own prompt. See below.

Wording alone does not guarantee valid JSON or true statements. Code that uses JSON output must parse it inside `try/catch` and check its fields. Groq also offers a `response_format` option for JSON, which this project does not use yet. Check important facts against a trusted source.

### How prompt chaining works

`POST /api/ai/prompt-chain` makes two Groq calls:

1. `extract_points`: your `text` goes in, bullet points come out.
2. `summarize_points`: **the actual output of step 1** goes in, a summary comes out.

If step 1 fails, step 2 does not run. The error message names the failed step. A step with `"finishReason": "length"` was cut off, so anything built on it may be incomplete. A chain uses two requests from your rate limit, and `maxCompletionTokens` applies to each step.

### Templates

| Name                    | Purpose                                   |
| ----------------------- | ----------------------------------------- |
| `general_assistant`     | Everyday questions                        |
| `coding_assistant`      | Explains and writes code                  |
| `text_summarizer`       | Summarizes text in up to 3 sentences      |
| `sentiment_analyzer`    | Positive, negative, neutral or mixed      |
| `information_extractor` | People, organizations, dates, locations   |
| `technical_tutor`       | Step-by-step teaching                     |

They live in [src/prompts/templates.js](src/prompts/templates.js).

## Security considerations

- **Prompt injection**: text from a user can contain instructions ("ignore the above..."). Some templates tell the model to treat it as data. This lowers the risk but does not remove it.
- **Treat replies as untrusted.** This project only returns them as text and never runs generated code. Do not `eval` a reply, and escape it before showing it in a web page.
- **System prompts are not secret storage.** A model can be talked into repeating them.
- **`/prompt-test` accepts any system prompt**, so anyone who can reach it can use your quota for anything. It is a local learning tool. Add authentication and rate limiting before putting it online.
- **Limits**: system prompt 2000 characters; message and chain text 4000.
- Callers cannot set the model or API key: unknown fields are rejected.

## Prompt endpoints

All three accept the optional `temperature`, `maxCompletionTokens` and `topP`.

### POST /api/ai/prompt-test

```json
{
  "systemPrompt": "You are an experienced Node.js teacher.",
  "message": "Explain Express middleware.",
  "temperature": 0.7,
  "maxCompletionTokens": 500
}
```

Response (shortened reply):

```json
{
  "success": true,
  "data": {
    "systemPrompt": "You are an experienced Node.js teacher.",
    "message": "Explain Express middleware.",
    "reply": "Express middleware are functions that...",
    "model": "openai/gpt-oss-120b",
    "usage": { "promptTokens": 89, "completionTokens": 125, "totalTokens": 214 },
    "finishReason": "stop",
    "parameters": { "temperature": 0.7, "maxCompletionTokens": 500, "topP": 1 }
  }
}
```

### POST /api/ai/template-test

```json
{ "template": "coding_assistant", "message": "Explain JavaScript promises." }
```

The response matches `/prompt-test`, with `template` in place of `systemPrompt`. An unknown name returns 400 with the list of valid names.

### POST /api/ai/prompt-chain

```json
{ "text": "Our team moved to Express 5 last month. Async errors now reach the error handler. Tests passed." }
```

```json
{
  "success": true,
  "data": {
    "text": "...",
    "model": "openai/gpt-oss-120b",
    "steps": [
      { "step": 1, "name": "extract_points", "output": "- ...", "finishReason": "stop", "usage": {} },
      { "step": 2, "name": "summarize_points", "output": "...", "finishReason": "stop", "usage": {} }
    ],
    "summary": "...",
    "parameters": { "temperature": 0.7, "maxCompletionTokens": 2048, "topP": 1 }
  }
}
```

### Postman tests for Lesson 4

Use **POST**, **Body -> raw -> JSON**, and `http://localhost:3000/api/ai/...`.

| Test                 | Path             | Body                                                                 | Expected |
| -------------------- | ---------------- | -------------------------------------------------------------------- | -------- |
| Custom system prompt | `/prompt-test`   | `{"systemPrompt": "You are a poet.", "message": "Describe Node.js"}` | 200      |
| Coding assistant     | `/template-test` | `{"template": "coding_assistant", "message": "Explain promises."}`   | 200      |
| Summarizer           | `/template-test` | `{"template": "text_summarizer", "message": "(paste a paragraph)"}`  | 200      |
| Sentiment analyzer   | `/template-test` | `{"template": "sentiment_analyzer", "message": "Great but slow."}`   | 200      |
| Unknown template     | `/template-test` | `{"template": "chef", "message": "Hi"}`                              | 400      |
| Empty prompt         | `/prompt-test`   | `{"systemPrompt": "  ", "message": "Hi"}`                            | 400      |
| Empty message        | `/prompt-test`   | `{"systemPrompt": "Be brief.", "message": ""}`                       | 400      |
| Prompt chaining      | `/prompt-chain`  | `{"text": "(paste a paragraph)"}`                                    | 200      |
| Invalid temperature  | `/prompt-test`   | `{"systemPrompt": "Be brief.", "message": "Hi", "temperature": 5}`   | 400      |
| Long input           | `/template-test` | a `message` longer than 4000 characters                              | 400      |

For the long input test, in Postman open **Scripts -> Pre-request**, add `pm.variables.set('long', 'a'.repeat(4001));` and use `{"template": "general_assistant", "message": "{{long}}"}` as the body.

## Content generator

### POST /api/ai/content-generator

```json
{
  "contentType": "linkedin_post",
  "topic": "Why businesses need a modern website",
  "tone": "professional",
  "targetAudience": "small business owners"
}
```

| Field            | Required | Allowed |
| ---------------- | -------- | ------- |
| `contentType`    | yes      | `linkedin_post`, `blog_post`, `email`, `tweet`, `product_description`, `ad_copy` |
| `topic`          | yes      | up to 500 characters |
| `tone`           | yes      | `professional`, `friendly`, `casual`, `persuasive`, `informative`, `enthusiastic` |
| `targetAudience` | yes      | up to 200 characters |

`temperature`, `maxCompletionTokens` and `topP` are optional.

Response (shortened):

```json
{
  "success": true,
  "data": {
    "content": "(generated text)",
    "model": "openai/gpt-oss-120b",
    "contentType": "linkedin_post",
    "tone": "professional",
    "targetAudience": "small business owners",
    "usage": { "promptTokens": 0, "completionTokens": 0, "totalTokens": 0 },
    "finishReason": "stop",
    "parameters": { "temperature": 0.7, "maxCompletionTokens": 2048, "topP": 1 }
  }
}
```

Length limits in the prompts are requests to the model, not guarantees. Check the content, including any factual claims, before publishing it. Add types or tones in [src/prompts/content.js](src/prompts/content.js).

## Conversational memory (Lesson 5)

A model remembers nothing between requests. "Memory" means the server keeps the messages and **sends them again** every time. [LESSON5.md](LESSON5.md) explains the code.

### POST /api/ai/chat-with-history

```json
{ "conversationId": null, "message": "My name is Rahul. I am learning Node.js." }
```

Leave `conversationId` out, or send `null`, to start a conversation. Send the returned ID to continue it. `message` is required (up to 4000 characters). `temperature`, `maxCompletionTokens` and `topP` are optional.

```json
{
  "success": true,
  "data": {
    "conversationId": "3f2b8c1e-5a47-4d0e-9c1b-7e2a6f4d9b10",
    "message": "My name is Rahul. I am learning Node.js.",
    "reply": "(generated text)",
    "model": "openai/gpt-oss-120b",
    "usage": { "promptTokens": 0, "completionTokens": 0, "totalTokens": 0 },
    "finishReason": "stop",
    "historyLength": 2,
    "parameters": { "temperature": 0.7, "maxCompletionTokens": 2048, "topP": 1 }
  }
}
```

### GET /api/ai/conversations/:id

```json
{
  "success": true,
  "data": {
    "conversationId": "3f2b8c1e-5a47-4d0e-9c1b-7e2a6f4d9b10",
    "createdAt": "2026-12-25T10:00:00.000Z",
    "updatedAt": "2026-12-25T10:00:02.000Z",
    "messageCount": 2,
    "messages": [
      { "role": "user", "content": "My name is Rahul. I am learning Node.js." },
      { "role": "assistant", "content": "Nice to meet you, Rahul!" }
    ]
  }
}
```

### DELETE /api/ai/conversations/:id

```json
{ "success": true, "data": { "conversationId": "3f2b8c1e-5a47-4d0e-9c1b-7e2a6f4d9b10", "deleted": true } }
```

### Errors

`400` invalid message or ID, `404` conversation not found, `409` the conversation is still waiting for a reply, `429` rate limit. Other Groq errors are as listed under [Errors](#errors). A failed request stores nothing.

### Settings

| Variable                    | Default | Meaning |
| --------------------------- | ------- | ------- |
| `CHAT_SYSTEM_PROMPT`        | built in | The system prompt for conversations |
| `CHAT_MAX_HISTORY_MESSAGES` | `20`    | Stored messages per conversation (10 exchanges) |
| `CHAT_MAX_HISTORY_CHARS`    | `24000` | Stored characters per conversation (the latest exchange is always kept) |
| `CHAT_MAX_CONVERSATIONS`    | `1000`  | Least recently used conversations are removed above this |

### Limitations of in-memory storage

- Everything is lost when the server restarts, including each time `npm run dev` reloads after a code change.
- Several server instances would not share conversations.
- Old messages are dropped, so the model forgets them.
- There are no user accounts: anyone who has a conversation ID can read or delete it.

### Test in Postman

1. **POST** `http://localhost:3000/api/ai/chat-with-history` with `{"message": "My name is Rahul."}`. Copy `conversationId`.
2. POST again with `{"conversationId": "PASTE-ID", "message": "What is my name?"}`. The reply should use it.
3. **GET** `/api/ai/conversations/PASTE-ID`: four messages (200).
4. **DELETE** the same URL (200), then GET it again (404).
5. Try `{"message": ""}` (400) and `{"message": "Hi", "conversationId": "abc"}` (400).

Automated tests (no API key or tokens needed): `npm test`.

## Streaming (Lesson 6)

**Streaming** means sending the reply piece by piece while the model is still writing it, so the reader sees text sooner. It does not make the whole reply finish sooner.

| | Normal (`/chat-with-history`) | Streaming (`/chat-stream`) |
| --- | --- | --- |
| Response | One JSON object at the end | Many small events |
| Content-Type | `application/json` | `text/event-stream` |
| Errors | HTTP status code | Status code before the first piece; an `error` event after |

**Server-Sent Events (SSE)** is a simple text format for sending events from server to client over one open HTTP response. Each event has a name, a line of data, and a blank line:

```text
event: message
data: {"content":"Hello"}

```

The browser's `EventSource` only sends GET requests, so a frontend would read this POST endpoint with `fetch` and a stream reader.

### How the pieces travel

1. The controller validates the request and the service loads the history.
2. The service calls Groq with `stream: true`. Groq replies with a stream of chunks.
3. `for await (const chunk of stream)` handles each chunk as it arrives, and takes `chunk.choices[0]?.delta?.content`.
4. Each piece of text is added to the full reply **and** written to your response with `res.write()`.
5. When Groq reports `finish_reason: "stop"`, the full reply is saved and a `done` event is sent.

### POST /api/ai/chat-stream

The request is the same as for `/chat-with-history`:

```json
{ "conversationId": null, "message": "Explain Generative AI with practical examples." }
```

Response:

```text
event: conversation
data: {"conversationId":"262260dd-fbbf-476c-955d-2f7c978a32bb"}

event: message
data: {"content":"Generative"}

event: message
data: {"content":" AI"}

event: done
data: {"done":true,"model":"openai/gpt-oss-120b","finishReason":"stop","usage":{"promptTokens":114,"completionTokens":307,"totalTokens":421},"saved":true,"historyLength":2}
```

- `saved: false` means the reply was cut off by `maxCompletionTokens` (`finishReason: "length"`) and was not stored. If that was a new conversation, its ID does not exist. (The non-streaming endpoint does store cut-off replies.)
- An error after streaming starts looks like `event: error` with `data: {"statusCode":502,"message":"..."}`.
- A stream is complete only if it ends with `done`. Treat anything else as incomplete.
- If the client disconnects, the request to Groq is cancelled and nothing is saved.

### Test with curl

`-N` turns off curl's buffering so you see events as they arrive.

macOS, Linux or Git Bash:

```bash
curl -N http://localhost:3000/api/ai/chat-stream \
  -H "Content-Type: application/json" \
  -d '{"message": "Explain Generative AI with practical examples."}'
```

Windows PowerShell (use `curl.exe`, and put the body in a file to avoid quoting problems):

```powershell
'{"message": "Explain Generative AI with practical examples."}' | Set-Content body.json -Encoding ascii
curl.exe -N http://localhost:3000/api/ai/chat-stream -H "Content-Type: application/json" -d "@body.json"
```

To continue, add `"conversationId": "PASTE-ID"` to the body. Press Ctrl+C during a reply to test a disconnect.

### Test with Postman

Send **POST** `http://localhost:3000/api/ai/chat-stream` with **Body -> raw -> JSON**. Recent desktop versions list SSE events as they arrive; older ones may show everything at the end, so use curl to see the timing.

### Troubleshooting

| Problem | Likely cause and fix |
| --- | --- |
| Everything appears at once | The client or a proxy is buffering. Use `curl -N`; turn off proxy buffering and compression |
| 404 Route not found | The server is running old code. Restart it |
| 409 | That conversation is still receiving a reply |
| 404 Conversation not found | The server restarted, or the earlier reply was not saved |
| 422 or `saved: false` | Increase `maxCompletionTokens` |
| 429 | Groq rate limit. Wait, then retry |
| 502 / 503 before any event | Check the API key, model and network |
| `error` event with 504 | No data for 30 seconds (`STREAM_IDLE_TIMEOUT_MS`) |

## Embeddings and semantic search (Lesson 7)

- An **embedding** is a list of numbers (here 384) that represents the meaning of a text. Texts with similar meaning get similar lists.
- A **vector database** stores those lists and quickly finds the ones closest to a given list.
- **Semantic search** finds text by meaning, not by matching words. "How can I take a vacation?" finds a sentence about "annual leave".
- **Transformers.js** runs the embedding model inside Node.js on your machine: no API key or per-request cost, and your text is not sent to an embedding provider.
- **Qdrant** is a vector database you can run locally with Docker. It stores each vector with its data and searches by similarity.

Groq is still the only LLM provider, and these endpoints do not call it. This is not yet RAG: search returns stored text, it does not write an answer.

### Start Qdrant

Start Docker Desktop, then from the project folder:

```bash
docker compose up -d     # start
docker compose ps        # check
docker compose down      # stop; data is kept
docker compose down -v   # stop and DELETE all stored vectors
```

The dashboard is at http://localhost:6333/dashboard. Qdrant only listens on your own machine because it has no password.

The first embedding request downloads the model (under 100 MB) and takes several seconds or more. It is cached inside `node_modules`, so reinstalling may download it again.

### How text is stored and searched

```text
INDEX:  text -> tokens -> model -> one vector per token -> average (mean pooling)
             -> scale to length 1 (normalize) -> 384 numbers -> Qdrant (with the text as "payload")

SEARCH: query -> same model -> 384 numbers -> Qdrant compares angles (cosine) -> closest first
```

The same model must be used for indexing and searching. If you change models, index everything again in a new collection.

### POST /api/vectors/index

```json
{
  "documents": [
    { "id": "doc-1", "text": "Employees can apply for annual leave through their manager.", "category": "HR Policy" },
    { "id": "doc-2", "text": "Employees receive salary on the last working day of each month.", "category": "Payroll Policy" },
    { "id": "doc-3", "text": "Employees can work remotely with manager approval.", "category": "Work Policy" }
  ]
}
```

```json
{ "success": true, "data": { "indexed": 3, "ids": ["doc-1", "doc-2", "doc-3"] } }
```

1 to 50 documents; `id` up to 200 characters, `text` up to 1000, `category` optional (up to 100). Indexing an existing ID replaces that record. If an ID repeats in one request, the last one wins.

### POST /api/vectors/search

```json
{ "query": "How can I take a vacation?", "limit": 3 }
```

```json
{
  "success": true,
  "data": {
    "query": "How can I take a vacation?",
    "count": 3,
    "results": [
      { "id": "doc-1", "text": "Employees can apply for annual leave through their manager.", "category": "HR Policy", "score": 0.27 },
      { "id": "doc-2", "text": "Employees receive salary on the last working day of each month.", "category": "Payroll Policy", "score": 0.11 },
      { "id": "doc-3", "text": "Employees can work remotely with manager approval.", "category": "Work Policy", "score": 0.04 }
    ]
  }
}
```

`limit` is 1 to 20 (default 3). Higher scores are more similar; a score is not a percentage or a probability.

**Search returns the closest documents even when none is relevant.** "How do I bake a chocolate cake?" returned a leave policy with a score of 0.03. A collection with no documents returns `"count": 0`.

### GET /api/vectors/health

```json
{ "success": true, "data": { "status": "ok", "qdrant": "reachable", "collectionExists": true } }
```

It checks Qdrant only, not the embedding model. It returns 503 when Qdrant is unreachable.

### Test in Postman

1. `docker compose up -d`, then `npm run dev`.
2. **GET** `http://localhost:3000/api/vectors/health` (200).
3. **POST** `/api/vectors/index` with the body above (**Body -> raw -> JSON**). Send it twice: there are still 3 documents.
4. **POST** `/api/vectors/search` with "How can I take a vacation?", "When do I get paid?" and "Can I work from home?".
5. Errors: `{"query": ""}` (400), `{"query": "x", "limit": 100}` (400), `{"documents": [{"text": "no id"}]}` (400).
6. `docker compose stop`, then check health (503). Start again with `docker compose start`.

| Status | Meaning |
| --- | --- |
| 400 | Invalid input |
| 404 | Collection not found: index documents first |
| 500 | The model failed or returned the wrong size |
| 502 | Qdrant rejected the request |
| 503 | Qdrant is not reachable, or the model could not load |
| 504 | Qdrant timed out |

Settings: `QDRANT_URL` (default `http://localhost:6333`) and `QDRANT_COLLECTION` (default `documents`).

The indexing endpoint has no authentication: anyone who can reach the server can add or overwrite documents.

## Retrieval-Augmented Generation (Lesson 8)

**RAG** means: first **retrieve** relevant text from your documents, then ask the model to **generate** an answer using that text.

| | Normal LLM (`/api/ai/chat`) | RAG (`/api/rag/ask`) |
| --- | --- | --- |
| Knows your company policies | No | Yes, if they are indexed |
| Where the answer comes from | What the model learned in training | Text retrieved for this question |
| Sources | None | The documents cited |
| Updating knowledge | Not possible from here | Index the new text |

RAG reduces made-up answers. It does not eliminate them: check important answers against the sources.

### Architecture and data flow

```text
INDEXING (once, /api/vectors/index)
  document -> embedding model -> vector + text -> Qdrant

ASKING (/api/rag/ask)
  question
    -> embedding model            (same model as indexing)
    -> Qdrant similarity search   (top "limit" documents)
    -> drop scores below RAG_MIN_SCORE
    -> nothing left? reply "not found" WITHOUT calling Groq
    -> build <context> from the document texts
    -> Groq: rules (system) + context and question (user)
    -> read the [source N] markers -> answer + sources
```

### What Groq receives

```text
system: You answer questions using reference documents. Rules: ...
user:   <context>
        <document number="1">
        Employees receive 25 annual leaves per year.
        </document>
        </context>

        <question>
        How many annual leaves can employees take?
        </question>
```

The model never touches Qdrant. Your server copies the text into the request. The system prompt tells the model to treat documents as data, and `<` and `>` in documents are escaped so they cannot close the tags.

### Source attribution

The model is asked to cite `[source N]`. The server maps each number to a real Qdrant result, removes the markers and returns those documents as `sources`. A number that matches nothing is ignored. The citations are the model's own report and are not fact-checked.

- `metadata.sourcesCited: false` with sources: the model cited nothing, so every document it was given is listed.
- `metadata.answerFound: false`: `sources` is empty.

### POST /api/rag/ask

```json
{ "question": "How many annual leaves can employees take?", "limit": 3 }
```

`question` is required (up to 1000 characters). `limit` is 1 to 20, default 3.

```json
{
  "success": true,
  "question": "How many annual leaves can employees take?",
  "answer": "Employees receive 25 annual leaves per year.",
  "sources": [
    { "id": "doc-1", "text": "Employees receive 25 annual leaves per year.", "category": "HR Policy", "score": 0.84 }
  ],
  "metadata": {
    "retrievedDocuments": 3,
    "answerFound": true,
    "sourcesCited": true,
    "model": "openai/gpt-oss-120b",
    "usage": { "promptTokens": 298, "completionTokens": 71, "totalTokens": 369 },
    "finishReason": "stop"
  }
}
```

`retrievedDocuments` is how many were given to the model. When there are none, `model` and `usage` are `null`. Unlike most endpoints here, these fields are not wrapped in `data`.

### POST /api/rag/search

Same request. No Groq call, and no score filtering; `usedInAsk` shows what `/ask` would use.

```json
{
  "success": true,
  "data": {
    "question": "How many annual leaves can employees take?",
    "count": 2,
    "results": [
      { "id": "doc-1", "text": "...", "category": "HR Policy", "score": 0.84, "usedInAsk": true },
      { "id": "doc-9", "text": "...", "category": null, "score": 0.05, "usedInAsk": false }
    ]
  }
}
```

### GET /api/rag/health

```json
{
  "success": true,
  "data": {
    "status": "ok",
    "dependencies": {
      "qdrant": { "status": "ok", "collection": "documents", "collectionExists": true },
      "embedding": { "status": "not_loaded" },
      "groq": { "status": "configured", "model": "openai/gpt-oss-120b" }
    }
  }
}
```

It returns 503 with `"status": "degraded"` if something is wrong. `not_loaded` is normal before the first search. `configured` means the settings exist; the key is not verified.

### Relevance threshold

`RAG_MIN_SCORE` (default `0.15`) removes weak matches. It was chosen from a few short test documents. Use `/api/rag/search` with your own questions to tune it: too high loses real answers, too low sends noise to the model.

### Errors

`400` invalid input, `404` no collection yet (index first), `429` Groq rate limit, `502` Qdrant or Groq could not process the request, `503` Qdrant, the model or Groq is unavailable, `504` timeout. "No matching documents" is a normal 200 response.

### Test in Postman

1. `docker compose up -d`, then `npm run dev`.
2. **GET** `http://localhost:3000/api/rag/health`.
3. **POST** `/api/vectors/index`:
   ```json
   { "documents": [{ "id": "doc-1", "text": "Employees receive 25 annual leaves per year.", "category": "HR Policy" }] }
   ```
   This replaces any existing `doc-1`.
4. **POST** `/api/rag/search` with the annual leave question, and check the scores.
5. **POST** `/api/rag/ask` with the same body.
6. Ask "How many sick leaves can employees take?": expect the not-found answer.
7. Try `{"question": ""}` and `{"question": "x", "limit": 50}`: both 400.

## Document ingestion (Lesson 9)

`npm install` adds `multer` (uploads), `file-type` (checks real file type), `unpdf` (PDF text) and `mammoth` (DOCX text).

### How an uploaded PDF becomes searchable chunks

```text
POST /api/documents/upload
 1. Multer reads the file into memory            (size limit)
 2. Check extension AND content                  (file-type)
 3. Extract text, page by page                   (unpdf)
 4. Clean extra spaces; reject if no real text
 5. Split each page into overlapping chunks      (chunking.service)
 6. Check for the same file (SHA-256 of bytes)
 7. Embed 16 chunks at a time                    (Transformers.js)
 8. Upsert them into Qdrant, marked "indexing"
 9. Mark the whole document "ready"              -> now searchable
```

`/api/rag/search` and `/api/rag/ask` then find these chunks like any other document.

### Supported files

| Type | Notes |
| --- | --- |
| PDF  | Text PDFs, up to 500 pages. Password-protected and scanned (image only) PDFs are rejected. No OCR |
| DOCX | Body text. Old `.doc` files are not supported |
| TXT  | UTF-8, or UTF-16 with a byte order mark |

### Extraction

- **PDF**: PDF files store positioned fragments of text, not paragraphs. Page numbers are kept. Columns and tables may come out in an unexpected order, and paragraph breaks are usually lost.
- **DOCX**: paragraphs are kept. There are no fixed pages, so there is no page number.
- **TXT**: decoded strictly, so invalid bytes are an error rather than silent garbage.

### Chunking

A long document in one vector blurs many topics together, and the model reads only a limited amount of text. So documents are split into **chunks**, each with its own vector.

The chunker is **recursive**: it keeps whole paragraphs when they fit; splits larger ones into sentences; then lines, words and, as a last resort, characters. It packs these pieces into chunks of about 500 characters. Markdown headings and other sections are kept together only when blank lines separate them.

**Overlap** (about 100 characters) repeats the end of a chunk at the start of the next, so a fact on a boundary is not cut off from its context. More overlap means more chunks. Overlap does not cross pages.

**Character-based** chunking (used here) counts characters: simple and predictable. **Token-based** chunking counts the model's tokens, which is what its input limit is measured in. They are not the same: 500 characters of English is often around 100 to 125 tokens, but code, numbers or Hindi can use far more tokens per character. The embedding model silently ignores text beyond its token limit.

A very short final piece is added to the previous chunk, so a chunk can be up to about 20% over the size.

### Metadata stored with each chunk

```json
{
  "documentId": "bdd3b697-07fb-431a-afa5-56846874c57b",
  "documentName": "handbook.pdf",
  "category": "HR Policy",
  "chunkIndex": 0,
  "text": "Leave policy. Employees receive 25 annual leaves per year.",
  "pageNumber": 1,
  "uploadedAt": "2026-12-26T12:59:21.880Z",
  "status": "ready",
  "totalChunks": 2,
  "fileType": "pdf",
  "pageCount": 2,
  "contentHash": "..."
}
```

`pageNumber` is left out when unknown. Each point ID is a UUID derived from the document ID and chunk index.

### POST /api/documents/upload

In Postman: **POST** `http://localhost:3000/api/documents/upload`, **Body -> form-data**. Add a key `file`, change its type from *Text* to *File* and pick a file. Optionally add `category` as text. Do not set the Content-Type header yourself.

```bash
curl -X POST http://localhost:3000/api/documents/upload -F "file=@handbook.pdf" -F "category=HR Policy"
```

Response (201):

```json
{
  "success": true,
  "data": {
    "documentId": "bdd3b697-07fb-431a-afa5-56846874c57b",
    "documentName": "handbook.pdf",
    "category": "HR Policy",
    "fileType": "pdf",
    "pageCount": 2,
    "chunkCount": 2,
    "uploadedAt": "2026-12-26T12:59:21.880Z",
    "status": "ready"
  }
}
```

### List, view and delete

**GET** `/api/documents` returns `{ "count": 1, "documents": [ ... ] }`. **GET** `/api/documents/:id` returns one record:

```json
{
  "documentId": "bdd3b697-07fb-431a-afa5-56846874c57b",
  "documentName": "handbook.pdf",
  "category": "HR Policy",
  "source": "upload",
  "fileType": "pdf",
  "pageCount": 2,
  "chunkCount": 2,
  "status": "ready",
  "uploadedAt": "2026-12-26T12:59:21.880Z"
}
```

(both inside `data`). **DELETE** `/api/documents/:id` returns `{ "documentId": "...", "deletedChunks": 2 }`. Documents added with `/api/vectors/index` appear with `"source": "manual"` and can be deleted the same way.

### Search results

`/api/rag/search` results and `/api/rag/ask` sources now include `documentName`, `chunkIndex` and `pageNumber` for uploaded files. `id` is the document ID, so several results can share it.

### Failures and limitations

- If a batch fails, the chunks already stored are deleted. If that also fails (for example Qdrant stopped), they are hidden from search and listed as `incomplete`. Delete the record, or upload the same file again.
- There is no separate database: lists are built by reading every chunk's payload, which gets slow with many documents. There is no paging or upload history, and the original file is not kept.
- Duplicate detection compares exact bytes. An edited copy counts as a new document; delete the old one.
- Uploads are processed during the request, and the duplicate check works within one server process.
- There is no authentication. Anyone who can reach the server can upload, list and delete.

### Common errors

| Status | Cause |
| --- | --- |
| 400 | No file, empty file, wrong field name, not form-data |
| 409 | Same file already indexed, or still being indexed |
| 413 | Larger than `MAX_UPLOAD_MB` (10) |
| 415 | Unsupported type, or content does not match the extension |
| 422 | Corrupted, password-protected, scanned or textless file, or too long (2000 chunks) |
| 502 / 503 | Qdrant or the embedding model is unavailable |

Settings: `MAX_UPLOAD_MB`, `CHUNK_SIZE`, `CHUNK_OVERLAP` (at most half the size), `EMBEDDING_BATCH_SIZE`. Changing chunk settings affects new uploads only.

## React frontend

A React + Vite + Tailwind dashboard in `frontend/`. It talks to this backend only over HTTP.

### Run both applications

Requirements: Node.js 22.12 or newer, Docker (for Qdrant), and a Groq API key in the backend `.env`.

```bash
# Terminal 1: backend (from the project root)
npm install
docker compose up -d
npm run dev              # http://localhost:3000

# Terminal 2: frontend
cd frontend
npm install
npm run dev              # http://localhost:5173
```

`npm run build` creates a production build in `frontend/dist`; `npm run preview` serves it.
The preview server uses port 4173, so add `http://localhost:4173` to `CORS_ORIGINS` first.

### Environment variables

| Where | Variable | Default | Purpose |
|---|---|---|---|
| `frontend/.env` | `VITE_API_BASE_URL` | `http://localhost:3000` | Backend address. Visible in the browser, so never put secrets in `VITE_` variables |
| `.env` | `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Origins allowed to call the API from a browser |

### Pages

| Page | What it does | APIs used |
|---|---|---|
| Dashboard | Document and chunk counts, service status, recent documents | `GET /api/documents`, `GET /api/health`, `GET /api/vectors/health` |
| AI Chat | General chat with memory (streaming), or questions about your documents with sources | `POST /api/ai/chat-stream`, `POST /api/ai/chat-with-history`, `GET`/`DELETE /api/ai/conversations/:id`, `POST /api/rag/ask` |
| Documents | Drag-and-drop upload, search, delete | `POST /api/documents/upload`, `GET /api/documents`, `DELETE /api/documents/:id` |
| Document details | Metadata and the stored text of each chunk | `GET /api/documents/:id`, `GET /api/documents/:id/chunks` |
| Semantic Search | Closest passages with scores | `POST /api/vectors/search` |
| API Playground | Try endpoints and see status, time and JSON | chat, prompt, content, RAG and search endpoints |
| Settings | Chat preferences and read-only server information | `GET /api/ai/config`, `GET /api/ai/models`, `GET /api/rag/health` |

### How the frontend is organised

- `src/services/`: the only code that makes HTTP requests. `api.js` holds the Axios client and error handling.
- `src/context/`: chat sessions, documents with the upload queue, and settings. Uploads and replies continue while you change pages.
- `src/pages/` and `src/components/`: the screens and their reusable parts.

### Backend additions for the frontend

- `src/middleware/cors.middleware.js`: an allow list, so only your frontend's origin can read responses.
- `GET /api/documents/:id/chunks`: returns `{ documentId, count, chunks: [{ chunkIndex, pageNumber, text }] }`, or 404.

### Known limitations

- Upload progress is real only while the file is being sent. Extraction, chunking, embedding and indexing happen in one request, so they are shown as one step.
- Chat history is saved in this browser. The server's memory is lost when it restarts, and the app says so when you reopen such a conversation.
- Ask documents answers each question on its own, searches all documents, and cannot stream. Broad requests such as "summarize the document" may find nothing, because only a few matching chunks are retrieved.
- The backend has no conversation list or activity log, so those figures are not shown.
- Replies support only simple formatting (code blocks, headings, lists, bold). Tables appear as plain text.
- There is no authentication. Do not expose either application to the internet.

## Metadata filtering (Lesson 10)

Semantic search finds chunks with a similar **meaning**. Metadata filtering first narrows **which chunks may be considered**, using facts stored next to each vector: "only HR documents", or "only this file".

### How Qdrant payload filters work

Each point in Qdrant has a vector and a **payload** (ordinary JSON). A filter is sent with the search query:

```json
{ "must": [ { "key": "category", "match": { "value": "HR" } } ],
  "must_not": [ { "key": "status", "match": { "value": "indexing" } } ] }
```

Qdrant applies it **during** the search, so you still get up to `limit` matching chunks. Filtering the results afterwards in JavaScript could leave you with none. Every condition in `must` has to match (AND).

### Metadata fields

| Field | Notes |
|---|---|
| `documentId`, `documentName` | On every uploaded chunk. Entries from `/api/vectors/index` have no name |
| `category` | `HR`, `IT`, `Finance`, `Operations`, `General`, or `null` |
| `chunkIndex`, `text` | Position and content of the chunk |
| `pageNumber` | PDF only |
| `fileType`, `uploadedAt` | From the upload |

Upload accepts those five categories in any letter case and rejects others. A document without a category is still found by unfiltered searches, but never matches a category filter. To give an old document a category, delete it and upload it again.

The list lives in `src/config/categories.js` and `frontend/src/utils/categories.js`; change both together.

### Payload indexes

A payload index lets Qdrant find matching points without reading every payload, like the index of a book. Two `keyword` (exact match) indexes are used: `category` and `documentId`. They are created, only if missing, by the next upload or filtered search. Qdrant indexes the points already stored: nothing is re-embedded or deleted. There is no date index because nothing filters by date.

### POST /api/rag/search-advanced (retrieval only)

```json
{ "question": "How many annual leave days are provided?",
  "filters": { "category": "HR", "documentId": null },
  "limit": 5 }
```

`filters` is optional; only `category` and `documentId` are accepted. `limit` is 1–20 (default 3).

```json
{ "success": true, "data": {
  "question": "...", "appliedFilters": { "category": "HR" }, "limit": 5, "minScore": 0.15, "count": 1,
  "results": [ { "id": "...", "documentId": "...", "documentName": "Leave_Policy.pdf", "category": "HR",
    "fileType": "pdf", "chunkIndex": 1, "pageNumber": 1, "uploadedAt": "...", "text": "...",
    "score": 0.67, "usedInAsk": true } ] } }
```

(The values above are illustrative.) Errors: 400 invalid input or category, 404 unknown `documentId`.

### POST /api/rag/ask-advanced (retrieval and answer)

Same request. The chunks scoring at least `RAG_MIN_SCORE` are sent to Groq with their document name and page, marked as untrusted data. If none qualify, the "could not find" answer is returned without calling Groq. The response has `answer`, `sources`, `appliedFilters`, `retrieval` (`limit`, `minScore`, `retrievedCount`, `usedCount`, `chunks`) and `metadata`.

`/api/vectors/search`, `/api/rag/search` and `/api/rag/ask` work as before.

### Test with Postman

Import `postman/genai-knowledge-assistant.postman_collection.json`. Upload the leave policy as `HR` and the IT policy as `IT`, run **List documents**, set the `documentId` variable to the leave policy's ID, then run scenarios A–G. Expect 200 for A–F (F returns no sources) and 400 for G.

### In the frontend

- **Documents:** pick a category before uploading.
- **Semantic Search:** choose a category or document and the number of results, then press Search.
- **AI Chat → Ask documents:** open **Filters** above the message box. Each reply shows what was searched.
- **Retrieval Inspector:** run retrieval without an answer and compare filtered with unfiltered chunks.

## Automatic category detection

With `"mode": "automatic"`, Groq first decides which categories a question is about, and retrieval is filtered to them. The classifier has its own prompt (`src/prompts/classifier.js`), and only our category names can ever reach Qdrant.

### Modes

Both `/api/rag/search-advanced` and `/api/rag/ask-advanced` accept `mode`:

| Mode | Behaviour |
|---|---|
| `automatic` | Detect categories. If you send `filters`, they win and Groq is not asked |
| `manual` | Use your `filters`. This is the default when `mode` is omitted, so older requests behave as before |
| `all` | No filters |

Several categories match any of them (OR); a `documentId` must also match (AND):

```json
{ "question": "training for new employees", "mode": "manual", "filters": { "categories": ["HR", "IT"] } }
```

The response adds `retrievalMode`, `appliedFilters` (what was really searched) and `classification`:

```json
{ "status": "ok", "categories": ["HR"], "confidence": 0.99, "reason": "...", "threshold": 0.7, "applied": true, "widened": false }
```

### Safety rules

| Situation | Result |
|---|---|
| Confidence below the threshold, or a broad question | Search all documents |
| Reply is not valid, or names an unknown category | `status: "invalid"`, search all |
| Groq fails or times out | `status: "unavailable"`, search all. Generating an answer still needs Groq |
| Nothing relevant in the filtered categories | Search all, `widened: true` |
| Filter applied | `General` documents are included too |

### Settings

| Variable | Default | Meaning |
|---|---|---|
| `AUTO_FILTER_MIN_CONFIDENCE` | `0.7` | Lowest confidence at which a filter is applied |
| `AUTO_FILTER_INCLUDE_GENERAL` | `true` | Keep General documents in automatic filtering |
| `CLASSIFIER_TIMEOUT_MS` | `8000` | Give up on classification after this |

### Limitations

- **Confidence is not a probability.** It is the model's own estimate, often high even when wrong. Raising the threshold does not guarantee accuracy.
- Each automatic question costs one extra Groq call, which adds time and counts toward rate limits.
- A wrong category that still finds something relevant-looking is not widened. Use **Override filters**.
- Documents without a category are left out whenever a filter is applied and finds something.
- If user permissions are added, enforce them in `searchConditions` (`vector.service.js`), so no filter or classifier can remove them.

## Query rewriting and multi-query retrieval (Lesson 11)

**Query rewriting** turns a follow-up such as "What about sick ones?" into a standalone search query, "How many sick leave days are provided?", using the recent messages. Search only understands the words it is given.

**Multi-query retrieval** searches several phrasings of one question, so a passage worded differently from the question has more chances to be found.

**Reciprocal Rank Fusion (RRF)** merges the result lists. A chunk earns `1 / (k + rank)` from each list it appears in, and the totals are sorted. A chunk ranked 2nd and 1st (`1/62 + 1/61 = 0.0325`) beats one ranked 1st only once (`1/61 = 0.0164`). Only ranks are used, so scores of different queries never need comparing.

### Flow

```
question + history → rewrite → pick filters (manual / automatic / all)
→ generate up to 3 alternatives → search each with the same filters
→ remove duplicates → RRF → top chunks above RAG_MIN_SCORE → Groq answers
```

### Endpoints

`POST /api/rag/search-multi-query` (retrieval only) and `POST /api/rag/ask-enhanced` (with an answer) take:

| Field | Meaning |
|---|---|
| `question` | Required, up to 1000 characters |
| `history` | Up to 6 `{ role, content }` messages (`user` or `assistant`), 2000 characters each |
| `mode`, `filters` | As in the `-advanced` endpoints; default `manual` |
| `multiQuery` | Default `true`. `false` searches only the rewritten query |
| `limit` | Chunks for the model, 1–20 |

```json
{ "question": "What about sick ones?",
  "history": [ { "role": "user", "content": "How many annual leave days are provided?" } ] }
```

Response of `ask-enhanced`, shortened:

```json
{ "success": true,
  "question": "What about sick ones?",
  "rewrittenQuery": "How many sick leave days are provided?",
  "answer": "Employees receive 8 days of paid sick leave per calendar year.",
  "sources": [ { "documentName": "Northstar_Leave_Policy.pdf", "chunkIndex": 1, "pageNumber": 1, "score": 0.7 } ],
  "appliedFilters": {},
  "retrieval": { "generatedQueries": ["What is the total number of sick leave days allocated?"],
    "searchedQueries": [], "queryResults": [], "deduplicatedResults": [], "duplicatesRemoved": 15, "rankedResults": [] },
  "metadata": { "answerFound": true } }
```

`search-multi-query` returns the `retrieval` object inside `data`. Each ranked chunk has `score` (best similarity of any query), `rrfScore`, `matchedQueries` and `usedInAsk`. Without an answer in the documents, `answer` says so and `metadata.answerFound` is `false`.

### Settings

| Variable | Default | Meaning |
|---|---|---|
| `MULTI_QUERY_MAX_QUERIES` | `3` | Alternative queries (0–3) |
| `MULTI_QUERY_RESULTS_PER_QUERY` | `5` | Results from each search |
| `RRF_K` | `60` | Larger values flatten the difference between ranks |
| `MULTI_QUERY_FINAL_LIMIT` | `5` | Chunks for the model when `limit` is omitted. The chat sends its "passages to retrieve" setting |
| `QUERY_GENERATION_TIMEOUT_MS` | `8000` | Timeout for rewriting and generation |

### Cost and rate limits

Each step that uses Groq is one request:

| Step | When |
|---|---|
| Rewrite | Only when there is history |
| Category detection | Automatic mode without chosen filters |
| Alternative queries | Multi-query on |
| Answer | `ask-enhanced`, when something relevant was found |

So one question uses up to 4 requests. On a limit of 10 requests per minute that is about 2–3 questions. When rewriting, detection or generation fails, retrieval continues without it; the answer itself needs Groq.

### Safety

Generated queries are only used as text to embed. They are limited to 300 characters, de-duplicated, and rejected if they contain a number that was not in the question (or history, for a rewrite). Retrieved text is escaped and marked as untrusted data in the answer prompt.

### Test it

Run `npm test` (no real Groq requests: a fake server is used). Manually: import the Postman collection and run the **Lesson 11** folder, or open **Retrieval Inspector → Query pipeline**, enter a previous question and a follow-up, and press **Run pipeline**.

## Hybrid search (Lesson 12)

Hybrid search finds chunks by **meaning** and by **exact words**, then merges the two lists.

- **Vector (dense) search**: the question and chunks become 384-number embeddings. Good with different wording ("time off" finds "leave"), weak with codes, names and numbers.
- **Sparse (keyword) search**: each chunk is stored as a list of words with weights. Good with "VPN", "14 characters" or "HR-POL-004", but knows no synonyms.

```text
question -> query rewrite (only with history) -> dense embedding + sparse vector
         -> Qdrant: dense search and sparse search, same metadata filters
         -> Qdrant fusion (RRF) -> ranked chunks -> Groq -> answer with sources
```

### Sparse encoder

A BM25-style encoder written in [sparse.service.js](src/services/sparse.service.js):

- Words are lowercased; English filler words are dropped and simple plurals trimmed.
- Compounds such as `HR-POL-004` are kept whole and also split into parts.
- Each word becomes an index with a 32-bit FNV-1a hash, so no vocabulary file is needed and results are reproducible.
- Chunk values hold the BM25 term-frequency part. Qdrant adds the rarity part (IDF) through `modifier: "idf"`.

Limitations: English only, light stemming, no synonyms, no word splitting for Chinese or Japanese, and two words can (rarely) share a hash.

### Qdrant collection

| Vector | Name | Settings |
| --- | --- | --- |
| Dense | `""` (the existing unnamed vector) | 384, Cosine |
| Sparse | `text-sparse` | `modifier: "idf"` |

Payload fields and the `category` and `documentId` indexes are unchanged; each point also records `sparseEncoder`. Tested with Qdrant server and JavaScript client 1.21.0.

### Migrating existing documents

An older collection keeps working: hybrid requests fall back to vector search and return a warning. New uploads get both vectors. To add keywords to chunks already stored:

```bash
npm run reindex:sparse -- --dry-run   # only reports what would change
npm run reindex:sparse                # adds the missing sparse vectors
```

This never deletes or recreates the collection, and does not touch dense vectors or other metadata. It is safe to run twice. Use `--force` after changing a `BM25_*` setting. For a backup first, create a snapshot: `POST http://localhost:6333/collections/documents/snapshots`.

### API

Both endpoints accept `question`, and optionally `history`, `mode` (`automatic`, `manual`, `all`), `filters`, `limit`, `fusion` (`rrf`, `dbsf`) and `rewrite`.

```bash
curl -X POST http://localhost:3000/api/rag/search-hybrid -H "Content-Type: application/json" \
  -d '{"question": "14 characters password", "mode": "all"}'

curl -X POST http://localhost:3000/api/rag/ask-hybrid -H "Content-Type: application/json" \
  -d '{"question": "How long must a password be?", "mode": "manual", "filters": {"categories": ["IT"]}}'
```

`search-hybrid` returns `data.denseResults`, `data.sparseResults` and `data.fusedResults`. `ask-hybrid` returns `answer`, `sources` and the same details in `retrieval`. A chunk is sent to Groq if its dense score reaches `RAG_MIN_SCORE` or it matched a keyword; with no such chunk, the reply says the documents do not contain the answer and Groq is not called.

Settings are the `HYBRID_*` and `BM25_*` entries in `.env.example`. Multi-query retrieval (Lesson 11) is not combined with hybrid search.

### In the frontend

Choose **Vector search** or **Hybrid search** in Chat (Ask documents) or Semantic Search. **Retrieval Inspector -> Hybrid comparison** shows the dense, sparse and fused results side by side.

### Test it

```bash
npm test
```

The tests use a fake Groq and a fake Qdrant, so they cost no requests.

## Reranking (Lesson 13)

Reranking is a second, more careful look at the chunks that retrieval found. Hybrid search collects about 20 candidates; a reranker reads the question together with each one and reorders them; only the best 5 go to Groq.

```text
question -> rewrite (only with history) -> hybrid search + metadata filters (20 candidates)
         -> drop irrelevant and duplicate chunks -> cross-encoder scores each pair
         -> best 5 -> Groq -> answer with sources
```

### Bi-encoder versus cross-encoder

| | Bi-encoder (embeddings) | Cross-encoder (reranker) |
| --- | --- | --- |
| Input | Question and chunk separately | Question and chunk together |
| Chunk work | Done once, at upload | Done again for every question |
| Speed | Searches the whole collection | Only practical for a few candidates |
| Output | A vector, compared by similarity | One relevance score per pair |

### Model

[cross-encoder/ms-marco-MiniLM-L6-v2](https://huggingface.co/cross-encoder/ms-marco-MiniLM-L6-v2), licence **Apache-2.0** (keep the licence and attribution if you redistribute the model). It was trained on English MS MARCO web search passages.

Checked with `@huggingface/transformers` 4.3.2: the repository has ONNX files, takes question-chunk pairs and returns one raw score (a logit). Higher is more relevant and it can be negative. It is not a similarity or a percentage. `Xenova/ms-marco-MiniLM-L-6-v2` gave identical scores but declares no licence of its own.

Two things the code handles itself:

- The `text-classification` pipeline reports 1 for every pair with this model, so the tokenizer and model are called directly.
- Truncating a long pair drops the closing `[SEP]` token, so it is put back.

### Install and initialise

Nothing new to install. The model (about 91 MB) is downloaded on first use and cached under `node_modules`, then loaded once per server process. Download it in advance and check the ranking with:

```bash
npm run reranker:check
```

### Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `RERANK_ENABLED` | `true` | `false` turns reranking off |
| `RERANK_MODEL` | `cross-encoder/ms-marco-MiniLM-L6-v2` | Any one-score ONNX cross-encoder |
| `RERANK_QUERY` | `original` | `rewritten` compares against the rewritten question |
| `RERANK_CANDIDATES` | `20` | Chunks retrieved for reranking (max 50) |
| `RERANK_FINAL_LIMIT` | `5` | Chunks kept (a request `limit` overrides it) |
| `RERANK_BATCH_SIZE` | `8` | Pairs per model run |
| `RERANK_MAX_TOKENS` | `512` | Question plus chunk; the rest is cut off |
| `RERANK_TIMEOUT_MS` | `10000` | Includes loading the model |

### API

Both endpoints accept the `search-hybrid` fields plus `rerank` (`true`/`false`), `candidateLimit` (1 to 50) and `finalLimit` (1 to 20, the same as `limit`; send only one of them).

```bash
curl -X POST http://localhost:3000/api/rag/search-reranked -H "Content-Type: application/json" \
  -d '{"question": "What must employees do with company laptops and passwords?", "mode": "all"}'

curl -X POST http://localhost:3000/api/rag/ask-reranked -H "Content-Type: application/json" \
  -d '{"question": "How many characters must a password contain?"}'
```

`search-reranked` returns, in `data`: `originalQuery`, `rewrittenQuery`, `appliedFilters`, `initialCandidates` (with `initialRank`), `rerankedCandidates` (with `rerankScore`, `rerankRank`), `finalChunks`, `reranking` (`status`, `reason`, `timeMs`) and `timings`. `ask-reranked` returns `answer`, `sources` and the same details in `retrieval`.

### Fallback

`reranking.status` is `applied`, `disabled`, `skipped` (nothing to score) or `failed`. If the model cannot load, errors or times out, the request still succeeds: the final chunks keep the hybrid order and `reason` says why. A failed load is tried again on the next request. A first-time download that exceeds the timeout continues in the background.

### Performance

On the development machine, scoring 20 chunks of about 460 characters took about 0.3 s. Cost grows with the number and length of candidates, and scoring runs on the server's CPU, so keep the candidate limit modest. The timeout stops waiting and starts no further batches; a batch already running finishes.

### Limitations

- A reranker can be wrong. "How long must a password be?" ranks a laptop screen-lock chunk ("no more than 5 minutes") above the password chunk; "How many characters must a password contain?" ranks them correctly. Compare before relying on a small final limit.
- English only.
- No score threshold: the same relevance gate as hybrid search decides what is a candidate, and the prompt makes Groq abstain.
- Follow-ups such as "What about sick ones?" score weakly against the original wording; try `RERANK_QUERY=rewritten`.

### Compare and test

In the frontend open **Retrieval Inspector -> Reranking**. It shows the hybrid order, the reranked order and the final context. Turn reranking on in Chat (hybrid search) or in Settings.

```bash
npm test                 # fake model, Groq and Qdrant
npm run reranker:check   # the real model
```

## Testing with Postman

1. Start the server with `npm run dev`.
2. In Postman, create a new request.
3. For GET endpoints, choose **GET**, enter for example `http://localhost:3000/api/health`, and click **Send**.
4. For POST endpoints, choose **POST** and enter the URL. Open **Body**, select **raw**, choose **JSON** from the dropdown, type the request body, and click **Send**.
5. Try the error cases:

| Request                    | Body               | Expected |
| -------------------------- | ------------------ | -------- |
| POST `/api/message`        | `{}`               | 400      |
| POST `/api/message`        | `{"message": 123}` | 400      |
| POST `/api/summarize`      | `{"text": ""}`     | 400      |
| POST `/api/summarize`      | `{"text": `        | 400      |
| GET `/api/unknown`         | none               | 404      |
| POST `/api/ai/chat`        | `{"message": "What is an LLM?"}` | 200 |
| POST `/api/ai/chat`        | `{"message": ""}`  | 400      |
| POST `/api/ai/chat`        | `{}`               | 400      |
| POST `/api/ai/chat`        | `{"message": 42}`  | 400      |
| GET `/api/ai/models`       | none               | 200      |

Lesson 3 tests. Each POST goes to `/api/ai/chat`:

| Test                  | Body                                                  | Expected |
| --------------------- | ----------------------------------------------------- | -------- |
| Normal request        | `{"message": "Explain RAG"}`                          | 200      |
| Temperature 0         | `{"message": "Name a pet cafe", "temperature": 0}`    | 200      |
| Temperature 0.7       | `{"message": "Name a pet cafe", "temperature": 0.7}`  | 200      |
| Temperature maximum   | `{"message": "Name a pet cafe", "temperature": 2}`    | 200      |
| Invalid temperature   | `{"message": "Hi", "temperature": 2.5}`               | 400      |
| Invalid top-p         | `{"message": "Hi", "topP": 1.5}`                      | 400      |
| Missing message       | `{"temperature": 0.5}`                                | 400      |
| Invalid token count   | `{"message": "Hi", "maxCompletionTokens": 0}`         | 400      |
| Cap too small         | `{"message": "Explain RAG", "maxCompletionTokens": 10}` | 422    |

Then send **GET** `/api/ai/config` and **GET** `/api/ai/models`; both should return 200.

To see the configuration errors, change `.env`, **restart the server**, and send a valid chat request. Restore the value afterwards.

| Change in `.env`                          | Expected |
| ----------------------------------------- | -------- |
| `GROQ_API_KEY=wrong-key` (made-up value; Groq rejects it) | 502 |
| `GROQ_API_KEY=` (empty)                   | 503      |
| `GROQ_MODEL=no-such-model` (real key)     | 503      |

A rate limit (429) depends on your account's limits, so it is hard to trigger on purpose.

You can also test from PowerShell:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/message -ContentType 'application/json' -Body '{"message":"Hello"}'
```

## Project structure

```
genai-phase4/
├── src/
│   ├── config/
│   │   ├── groq.js
│   │   ├── chat.js
│   │   ├── documents.js
│   │   ├── qdrant.js
│   │   └── llm.js
│   ├── routes/
│   │   ├── api.routes.js
│   │   ├── ai.routes.js
│   │   ├── vector.routes.js
│   │   ├── rag.routes.js
│   │   └── document.routes.js
│   ├── controllers/
│   │   ├── api.controller.js
│   │   ├── ai.controller.js
│   │   ├── prompt.controller.js
│   │   ├── content.controller.js
│   │   ├── chat.controller.js
│   │   ├── vector.controller.js
│   │   ├── rag.controller.js
│   │   └── document.controller.js
│   ├── services/
│   │   ├── ai.service.js
│   │   ├── chat.service.js
│   │   ├── embedding.service.js
│   │   ├── vector.service.js
│   │   ├── rag.service.js
│   │   ├── extraction.service.js
│   │   ├── chunking.service.js
│   │   ├── document.service.js
│   │   └── prompt-chain.service.js
│   ├── store/
│   │   └── conversation.store.js
│   ├── prompts/
│   │   ├── content.js
│   │   ├── rag.js
│   │   └── templates.js
│   ├── middleware/
│   │   └── error.middleware.js
│   ├── utils/
│   │   ├── http.js
│   │   ├── parameters.js
│   │   └── sse.js
│   └── app.js
├── test/
│   ├── chat.test.js
│   ├── stream.test.js
│   ├── vector.test.js
│   ├── rag.test.js
│   ├── chunking.test.js
│   └── document.test.js
├── server.js
├── docker-compose.yml
├── .env
├── .env.example
├── .gitignore
├── package.json
├── LESSON2.md
├── LESSON3.md
├── LESSON4.md
├── LESSON5.md
├── LESSON6.md
├── LESSON7.md
├── LESSON8.md
├── LESSON9.md
└── README.md
```

## What each file does

| File                                 | Responsibility                                              |
| ------------------------------------ | ----------------------------------------------------------- |
| `server.js`                          | Loads `.env` and starts the server                          |
| `src/app.js`                         | Creates the Express app and registers middleware and routes |
| `src/config/groq.js`                 | Reads Groq settings and creates the SDK client              |
| `src/config/llm.js`                  | Parameter ranges and configurable defaults                  |
| `src/routes/api.routes.js`           | Connects `/api/...` URLs to controller functions            |
| `src/routes/ai.routes.js`            | Connects `/api/ai/...` URLs to controller functions         |
| `src/controllers/api.controller.js`  | Lesson 1 endpoint logic                                     |
| `src/controllers/ai.controller.js`   | Validates AI requests and sends responses                   |
| `src/config/chat.js`                 | Chat history settings                                       |
| `src/store/conversation.store.js`    | The in-memory `Map` of conversations                        |
| `src/services/chat.service.js`       | Loads, sends, trims and saves history                       |
| `src/controllers/chat.controller.js` | Validates conversation requests                             |
| `src/utils/sse.js`                   | Writes Server-Sent Events                                   |
| `test/stream.test.js`                | Automated streaming tests                                   |
| `docker-compose.yml`                 | Runs Qdrant locally                                         |
| `src/config/qdrant.js`               | Qdrant settings and client                                  |
| `src/services/embedding.service.js`  | Turns text into a vector                                    |
| `src/services/vector.service.js`     | Stores and searches vectors                                 |
| `src/controllers/vector.controller.js` | Validates vector requests                                 |
| `src/routes/vector.routes.js`        | `/api/vectors` routes                                       |
| `src/prompts/rag.js`                 | RAG prompt, context building and citations                  |
| `src/services/rag.service.js`        | Retrieval, generation and health                            |
| `src/controllers/rag.controller.js`  | Validates RAG requests                                      |
| `src/routes/rag.routes.js`           | `/api/rag` routes                                           |
| `src/config/documents.js`            | Upload and chunking settings                                |
| `src/middleware/upload.middleware.js` | Reads the uploaded file                                    |
| `src/services/extraction.service.js` | Gets text from PDF, DOCX and TXT                            |
| `src/services/chunking.service.js`   | Splits text into chunks                                     |
| `src/services/document.service.js`   | Ingestion and document management                           |
| `src/controllers/document.controller.js` | Validates document requests                             |
| `src/routes/document.routes.js`      | `/api/documents` routes                                     |
| `test/chunking.test.js`, `test/document.test.js` | Automated tests                                 |
| `test/rag.test.js`                   | Automated RAG tests                                         |
| `test/vector.test.js`                | Automated vector tests                                      |
| `test/chat.test.js`                  | Automated chat tests                                        |
| `src/prompts/content.js`             | Content types, tones and their prompts                      |
| `src/controllers/content.controller.js` | Validates content requests and sends responses           |
| `src/prompts/templates.js`           | The reusable system prompts                                 |
| `src/services/prompt-chain.service.js` | The two-step chain                                        |
| `src/controllers/prompt.controller.js` | Validates prompt requests and sends responses             |
| `src/services/ai.service.js`         | Talks to Groq and translates its errors                     |
| `src/middleware/error.middleware.js` | `AppError`, the 404 handler and the central error handler   |
| `src/utils/http.js`                  | Shared response and validation helpers                      |
| `src/utils/parameters.js`            | Validates the generation parameters                         |
| `.env`                               | Your local settings and secrets (not committed)             |
| `.env.example`                       | Template showing which variables exist                      |
| `.gitignore`                         | Keeps `node_modules`, `.env` and logs out of Git            |
| `package.json`                       | Project details, scripts and dependencies                   |
| `package-lock.json`                  | Created by npm; records exact installed versions            |
