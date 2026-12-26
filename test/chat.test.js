// Run with: npm test
// Uses a fake Groq server on your machine: no API key, network or tokens needed.

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';

let fakeGroq;
let server;
let baseUrl;
let sent = []; // request bodies the app sent to "Groq"
let mode = 'ok';
let release; // lets a test hold a reply back

const listen = (s) => new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));

before(async () => {
  fakeGroq = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    sent.push(JSON.parse(raw));

    if (mode === 'ratelimit') {
      res.writeHead(429, { 'content-type': 'application/json', 'retry-after': '0' });
      return res.end(JSON.stringify({ error: { message: 'SECRET-DETAIL' } }));
    }
    if (mode === 'hold') await new Promise((resolve) => (release = resolve));

    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [{ finish_reason: 'stop', message: { content: `reply ${sent.length}` } }],
      })
    );
  });
  await listen(fakeGroq);

  // Set before the app creates its Groq client. .env is not loaded here.
  process.env.GROQ_API_KEY = 'fake-test-key';
  process.env.GROQ_MODEL = 'test-model';
  process.env.GROQ_BASE_URL = `http://127.0.0.1:${fakeGroq.address().port}`;
  process.env.CHAT_SYSTEM_PROMPT = 'TEST SYSTEM PROMPT';

  const { default: app } = await import('../src/app.js');
  server = http.createServer(app);
  await listen(server);
  baseUrl = `http://127.0.0.1:${server.address().port}/api/ai`;
});

after(() => {
  server.close();
  fakeGroq.close();
});

async function call(method, path, body) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, ...(await res.json()) };
}
const chat = (body) => call('POST', '/chat-with-history', body);

test('a new conversation gets an ID and is stored', async () => {
  for (const body of [{ message: 'Hi' }, { conversationId: null, message: 'Hi' }]) {
    const res = await chat(body);
    assert.equal(res.status, 200);
    assert.match(res.data.conversationId, /^[0-9a-f-]{36}$/);
    assert.equal(res.data.historyLength, 2);
  }
});

test('an existing ID sends the history to Groq, without duplicates', async () => {
  const first = await chat({ message: '  My name is Rahul.  ' });
  const id = first.data.conversationId;
  const second = await chat({ conversationId: id, message: 'What is my name?' });

  assert.equal(second.status, 200);
  assert.equal(second.data.conversationId, id);
  assert.deepEqual(sent.at(-1).messages, [
    { role: 'system', content: 'TEST SYSTEM PROMPT' },
    { role: 'user', content: 'My name is Rahul.' },
    { role: 'assistant', content: first.data.reply },
    { role: 'user', content: 'What is my name?' },
  ]);

  const stored = await call('GET', `/conversations/${id}`);
  assert.equal(stored.status, 200);
  assert.equal(stored.data.messageCount, 4);
  assert.deepEqual(stored.data.messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant']);
  assert.ok(stored.data.createdAt <= stored.data.updatedAt);
});

test('history is limited to 20 messages and keeps the system prompt', async () => {
  const id = (await chat({ message: 'message 0' })).data.conversationId;
  for (let i = 1; i <= 12; i++) await chat({ conversationId: id, message: `message ${i}` });

  const stored = await call('GET', `/conversations/${id}`);
  assert.equal(stored.data.messageCount, 20);
  assert.equal(stored.data.messages[0].role, 'user');
  assert.equal(stored.data.messages[0].content, 'message 3');

  const { messages } = sent.at(-1);
  assert.equal(messages[0].content, 'TEST SYSTEM PROMPT');
  assert.equal(messages.length, 22); // system + 20 stored + the new message
});

test('long history is trimmed by size, in pairs', async () => {
  const long = 'a'.repeat(4000);
  const id = (await chat({ message: long })).data.conversationId;
  for (let i = 0; i < 7; i++) await chat({ conversationId: id, message: long });

  const { messages } = (await call('GET', `/conversations/${id}`)).data;
  assert.ok(messages.reduce((n, m) => n + m.content.length, 0) <= 24000);
  assert.equal(messages.length % 2, 0);
  assert.equal(messages[0].role, 'user');
});

test('invalid requests return 400 and never reach Groq', async () => {
  const before = sent.length;
  const bad = [
    {},
    { message: '' },
    { message: '   ' },
    { message: 5 },
    { message: 'a'.repeat(4001) },
    { message: 'Hi', conversationId: '' },
    { message: 'Hi', conversationId: 'abc' },
    { message: 'Hi', conversationId: 42 },
    { message: 'Hi', messages: [] },
    { message: 'Hi', temperature: 5 },
  ];
  for (const body of bad) assert.equal((await chat(body)).status, 400, JSON.stringify(body).slice(0, 60));

  assert.equal((await call('GET', '/conversations/not-a-uuid')).status, 400);
  assert.equal((await call('DELETE', '/conversations/not-a-uuid')).status, 400);
  assert.equal(sent.length, before);
});

test('unknown conversations return 404', async () => {
  const id = '00000000-0000-4000-8000-000000000000';
  assert.equal((await chat({ conversationId: id, message: 'Hi' })).status, 404);
  assert.equal((await call('GET', `/conversations/${id}`)).status, 404);
  assert.equal((await call('DELETE', `/conversations/${id}`)).status, 404);
});

test('delete removes a conversation', async () => {
  const id = (await chat({ message: 'Hi' })).data.conversationId;

  const removed = await call('DELETE', `/conversations/${id}`);
  assert.equal(removed.status, 200);
  assert.equal(removed.data.deleted, true);
  assert.equal((await call('GET', `/conversations/${id}`)).status, 404);
  assert.equal((await call('DELETE', `/conversations/${id}`)).status, 404);
});

test('a failed Groq call leaves the history unchanged', async () => {
  const id = (await chat({ message: 'Hi' })).data.conversationId;

  mode = 'ratelimit';
  const failed = await chat({ conversationId: id, message: 'Again' });
  mode = 'ok';

  assert.equal(failed.status, 429);
  assert.ok(!JSON.stringify(failed).includes('SECRET'));
  assert.equal((await call('GET', `/conversations/${id}`)).data.messageCount, 2);
});

test('one request at a time, and a deleted conversation stays deleted', async () => {
  const id = (await chat({ message: 'Hi' })).data.conversationId;

  mode = 'hold';
  release = undefined;
  const slow = chat({ conversationId: id, message: 'slow' });
  while (!release) await new Promise((resolve) => setTimeout(resolve, 10));

  assert.equal((await chat({ conversationId: id, message: 'too soon' })).status, 409);
  assert.equal((await call('DELETE', `/conversations/${id}`)).status, 200);
  release();
  mode = 'ok';

  assert.equal((await slow).status, 404);
  assert.equal((await call('GET', `/conversations/${id}`)).status, 404);
});
