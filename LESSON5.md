# Lesson 5: Chat history and conversational memory

Endpoint examples and limitations are in the [README](README.md#conversational-memory-lesson-5).

## The key idea

The model has no memory. Each request is independent. A chat "remembers" because your server saves the messages and sends them all again with the next question.

## How history is stored

[conversation.store.js](src/store/conversation.store.js) holds a `Map` from ID to conversation:

```js
'3f2b8c1e-...' => {
  conversationId: '3f2b8c1e-...',
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:02.000Z',
  messages: [
    { role: 'user', content: 'My name is Rahul. I am learning Node.js.' },
    { role: 'assistant', content: 'Nice to meet you, Rahul!' },
  ],
}
```

The system prompt is **not** in `messages`. It is added when calling Groq, so trimming can never remove it.

## How history is passed to Groq

In [ai.service.js](src/services/ai.service.js):

```js
messages: [
  { role: 'system', content: systemPrompt },
  ...history,                          // earlier user and assistant messages
  { role: 'user', content: message },  // the new question
],
```

`...history` spreads the array's items into the list. On the second turn Groq receives:

```
system     You are a helpful AI assistant...
user       My name is Rahul. I am learning Node.js.
assistant  Nice to meet you, Rahul!
user       What is my name?
```

History is optional and empty by default, so the other endpoints behave as before.

Because everything is sent again, `promptTokens` grows as a conversation gets longer. That is why history has a limit.

## New files and functions

### [config/chat.js](src/config/chat.js): settings

- `getChatSettings()` reads the system prompt and limits from `.env`, with defaults.

### [store/conversation.store.js](src/store/conversation.store.js): storage

- `findConversation(id)` returns the conversation or `undefined`.
- `saveConversation(conversation, max)` stores it, and removes the least recently used one when there are too many.
- `removeConversation(id)` deletes it and says whether it existed.

### [services/chat.service.js](src/services/chat.service.js): the logic

- `chatWithHistory(id, message, parameters)`:
  1. Loads the conversation, or makes a new ID with `randomUUID()`.
  2. Marks it busy, so a second request cannot run at the same time (409).
  3. Calls `generateReply` with the history.
  4. Saves the user message and the reply **together**, only after success.
  5. Trims, and clears the busy mark in `finally`, even after an error.
- `trimHistory(messages, limits)` drops the oldest user + assistant pair until the history fits. Removing pairs keeps the roles alternating.
- `getConversation(id)` and `deleteConversation(id)` return 404 when the ID is unknown.

Why save after success? If the message were saved first and Groq failed, a retry would store it twice, and the history would contain two user messages in a row.

### [controllers/chat.controller.js](src/controllers/chat.controller.js): HTTP

- `checkConversationId(id)` accepts only the UUID format.
- `postChatWithHistory`, `getConversationById`, `deleteConversationById` validate the request, call the service and send the response.

### [test/chat.test.js](test/chat.test.js): tests

Run `npm test`. A small fake Groq server records what the app sends, so the tests can check the exact `messages` array.

## Try it

1. Tell it your name, then ask for it in the same conversation. Ask again in a new conversation.
2. Watch `usage.promptTokens` grow over several turns.
3. Set `CHAT_MAX_HISTORY_MESSAGES=2`, restart, and see what it forgets.
4. Set `CHAT_SYSTEM_PROMPT` to make it answer like a teacher.
5. Restart the server and request an old conversation ID. What happens, and why?
