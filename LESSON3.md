# Lesson 3: Models and LLM parameters

For what temperature, max completion tokens and top-p mean, see [Generation parameters](README.md#generation-parameters).

## What changed, step by step

### 1. Settings live in one place

[src/config/llm.js](src/config/llm.js) holds the allowed ranges and reads your defaults from `.env`. `.env` values are always text, so `readNumber` converts and checks them. A typo such as `GROQ_DEFAULT_TEMPERATURE=hot` gives a clear terminal message instead of sending garbage to Groq.

### 2. Validate before calling Groq

[src/utils/parameters.js](src/utils/parameters.js) checks each field. Bad requests are stopped here, so they cost you no tokens.

```js
const { temperature = defaults.temperature } = body;
```

This uses the default only when the field is **missing**. Writing `body.temperature || defaults.temperature` would be a bug: `0` is "falsy", so asking for temperature 0 would silently give you 0.7.

### 3. Pass only known parameters

In [src/services/ai.service.js](src/services/ai.service.js):

```js
temperature: parameters.temperature,
max_completion_tokens: parameters.maxCompletionTokens,
top_p: parameters.topP,
```

Listing each one is safer than `...req.body`, which would let a caller set any Groq option, including a different model. JavaScript uses `camelCase` and Groq uses `snake_case`, so this is also where names are translated. `max_tokens` is the deprecated name.

### 4. Token usage

Groq reports how many tokens a request used. The service copies those numbers into `usage`, and returns `null` rather than guessing when they are absent. Tokens are what rate limits and billing are measured in, so watch this number.

### 5. Two new errors

- **422**: the model spent its whole budget before writing an answer. Raise `maxCompletionTokens`.
- **413**: Groq says the request is too large.

### 6. Two limits, not one

Your server's limit (`GROQ_MAX_COMPLETION_TOKENS_LIMIT`) protects your usage. Each model also has its own maximum, shown by `GET /api/ai/models`. If you raise your limit above the model's, Groq rejects the request and your API returns 502. Your account's rate limits can also reject large requests.

## See the parameters work

Short factual prompts often give the same answer at every temperature. Use an open one, and send it several times at `0` and then at `1.5`:

```json
{ "message": "Invent a name for a coffee shop run by robots.", "temperature": 1.5 }
```

## Practice exercises

1. Run the prompt above five times at temperature 0 and five times at 1.5. Write down the answers and compare.
2. Send "Explain how the internet works" with caps of 100, 500 and 2000. Compare `usage.completionTokens` and where each reply stops.
3. Add `finishReason` to the chat response, so callers can tell when a reply was cut off.
4. Add an optional `style` field with the values `simple`, `detailed` or `bullet`, each choosing a different system prompt. Remember to add it to `ALLOWED_FIELDS`.
5. Add `POST /api/ai/compare`, which sends one message at two temperatures and returns both replies. It makes two Groq calls, so it uses twice the quota.

## Quiz

1. Which temperature suits generating SQL, `0.1` or `1.5`?
2. Does `maxCompletionTokens: 500` make every reply 500 tokens long?
3. What does `topP: 0.1` do?
4. Why is `body.temperature || 0.7` wrong?
5. Why not pass `...req.body` straight to Groq?

<details>
<summary>Answers</summary>

1. `0.1`: you want focused, repeatable output.
2. No. It is a maximum.
3. Only the most likely tokens, together making up 10% of the probability, can be chosen.
4. A requested `0` would be replaced by `0.7`.
5. Callers could set options you did not intend, such as the model.

</details>
