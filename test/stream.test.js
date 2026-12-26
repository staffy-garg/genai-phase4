// Run with: npm test
// Tests streaming against a fake Groq server on your machine.

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';

let fakeGroq;
let server;
let baseUrl;
let sent = []; // request bodies the app sent to "Groq"
let mode = 'ok';
let upstreamClosed; // resolves when the app cancels its request to "Groq"

const listen = (s) => new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const chunk = (content, finish_reason = null, extra = {}) =>
  `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason }], ...extra })}\n\n`;

before(async () => {
  fakeGroq = http.createServer(async (req, res) => {
    let raw = '';
    for await (const part of req) raw += part;
    sent.push(JSON.parse(raw));
    upstreamClosed = new Promise((resolve) => res.on('close', resolve));

    const httpErrors = { auth: 401, ratelimit: 429, model: 404 };
    if (httpErrors[mode]) {
      res.writeHead(httpErrors[mode], { 'content-type': 'application/json', 'retry-after': '0' });
      return res.end(JSON.stringify({ error: { message: 'SECRET-DETAIL' } }));
    }

    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(chunk('Hello'));
    await wait(20);

    if (mode === 'error-mid') return res.end('data: {"error":{"message":"SECRET-DETAIL"}}\n\n');
    if (mode === 'cut') return res.end(); // ends with no finish_reason
    if (mode === 'drop') return res.destroy(); // network failure
    if (mode === 'hang') return; // never finishes

    res.write(chunk(' there\nfriend'));
    res.write(
      chunk(undefined, mode === 'length' ? 'length' : 'stop', {
        x_groq: { usage: { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 } },
      })
    );
    res.end('data: [DONE]\n\n');
  });
  await listen(fakeGroq);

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
  server.closeAllConnections();
  server.close();
  fakeGroq.closeAllConnections();
  fakeGroq.close();
});

const post = (body, signal) =>
  fetch(`${baseUrl}/chat-stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

// Sends a request and splits the whole SSE response into events.
async function stream(body) {
  const res = await post(body);
  const text = await res.text();
  const events = [...text.matchAll(/event: (.+)\ndata: (.+)\n\n/g)].map(([, event, data]) => ({
    event,
    data: JSON.parse(data),
  }));
  return { res, text, events, id: events[0]?.data.conversationId };
}

const history = async (id) => {
  const res = await fetch(`${baseUrl}/conversations/${id}`);
  return { status: res.status, data: (await res.json()).data };
};

test('streams events in order and saves the full reply', async () => {
  mode = 'ok';
  const { res, events, id } = await stream({ conversationId: null, message: 'Hi' });

  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/event-stream');
  assert.equal(res.headers.get('cache-control'), 'no-cache, no-transform');
  assert.equal(res.headers.get('connection'), 'keep-alive');
  assert.deepEqual(events.map((e) => e.event), ['conversation', 'message', 'message', 'done']);
  assert.equal(events[1].data.content + events[2].data.content, 'Hello there\nfriend');
  assert.deepEqual(events[3].data, {
    done: true,
    model: 'test-model',
    finishReason: 'stop',
    usage: { promptTokens: 5, completionTokens: 3, totalTokens: 8 },
    saved: true,
    historyLength: 2,
  });
  assert.equal(sent.at(-1).stream, true);
  assert.deepEqual((await history(id)).data.messages, [
    { role: 'user', content: 'Hi' },
    { role: 'assistant', content: 'Hello there\nfriend' },
  ]);
});

test('continuing a conversation sends its history once', async () => {
  mode = 'ok';
  const { id } = await stream({ message: 'first' });
  await stream({ conversationId: id, message: 'second' });

  assert.deepEqual(sent.at(-1).messages.map((m) => m.content), [
    'TEST SYSTEM PROMPT',
    'first',
    'Hello there\nfriend',
    'second',
  ]);
  assert.equal((await history(id)).data.messageCount, 4);
});

test('errors before streaming are normal JSON responses', async () => {
  const cases = [
    [{ message: '' }, 'ok', 400],
    [{ message: 'Hi', conversationId: 'abc' }, 'ok', 400],
    [{ message: 'Hi', conversationId: '00000000-0000-4000-8000-000000000000' }, 'ok', 404],
    [{ message: 'Hi' }, 'auth', 502],
    [{ message: 'Hi' }, 'ratelimit', 429],
    [{ message: 'Hi' }, 'model', 503],
  ];

  for (const [body, fakeMode, status] of cases) {
    mode = fakeMode;
    const res = await post(body);
    const text = await res.text();
    assert.equal(res.status, status, text);
    assert.match(res.headers.get('content-type'), /application\/json/);
    assert.ok(!text.includes('SECRET'));
  }
});

test('a failure after streaming started sends an error event and saves nothing', async () => {
  process.env.STREAM_IDLE_TIMEOUT_MS = '200';

  for (const [fakeMode, status] of [['error-mid', 502], ['cut', 502], ['drop', 502], ['hang', 504]]) {
    mode = fakeMode;
    const { res, text, events, id } = await stream({ message: 'Hi' });

    assert.equal(res.status, 200, fakeMode);
    assert.equal(events.at(-1).event, 'error', `${fakeMode}: ${text}`);
    assert.equal(events.at(-1).data.statusCode, status, fakeMode);
    assert.ok(!text.includes('SECRET'));
    assert.equal((await history(id)).status, 404, fakeMode);
  }

  delete process.env.STREAM_IDLE_TIMEOUT_MS;
});

test('a reply cut off by the token limit is not saved', async () => {
  mode = 'length';
  const { events, id } = await stream({ message: 'Hi' });

  assert.equal(events.at(-1).data.finishReason, 'length');
  assert.equal(events.at(-1).data.saved, false);
  assert.equal((await history(id)).status, 404);
});

test('a disconnect cancels the Groq request, saves nothing and unlocks', async () => {
  mode = 'ok';
  const { id } = await stream({ message: 'first' });

  mode = 'hang';
  const client = new AbortController();
  const res = await post({ conversationId: id, message: 'interrupted' }, client.signal);
  const reader = res.body.getReader();
  await reader.read(); // the stream has started
  client.abort();
  await upstreamClosed; // would time out if the app kept the Groq request open
  await wait(20);

  assert.equal((await history(id)).data.messageCount, 2);
  mode = 'ok';
  assert.equal((await stream({ conversationId: id, message: 'again' })).events.at(-1).event, 'done');
});
