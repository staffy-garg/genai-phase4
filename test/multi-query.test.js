// Run with: npm test
// Query rewriting, multi-query retrieval and RRF with a fake Groq, Qdrant and
// embedding model.

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, test } from 'node:test';

let rewrite; // the rewriter's next reply (object or raw text)
let alternatives;
let groqStatus;
let groqCalls = [];
let searches = [];
let ranking; // each search returns the next list of chunk ids
let points;

const point = (id, category, score) => ({ id, score, payload: { documentId: id, documentName: `${id}.pdf`, category, chunkIndex: 0, text: `text ${id}` } });

function qdrant(path, body) {
  if (path.endsWith('/exists')) return { exists: true };
  if (path.endsWith('/points/query')) {
    searches.push(body.filter.must ?? []);
    const ids = ranking[(searches.length - 1) % ranking.length];
    const wanted = body.filter.must?.[0]?.match;
    return {
      points: ids.map((id) => points[id]).filter((p) => !wanted || p.payload.category === wanted.value || wanted.any?.includes(p.payload.category)),
    };
  }
  return { payload_schema: { category: {}, documentId: {} } };
}

const kind = (body) => {
  const system = body.messages[0].content;
  if (system.startsWith('You turn the latest question')) return 'rewrite';
  if (system.startsWith('You write alternative')) return 'generate';
  if (system.startsWith('You decide which')) return 'classify';
  return 'answer';
};

let fake;
let server;
let baseUrl;

const listen = (s) => new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));

before(async () => {
  fake = http.createServer(async (req, res) => {
    let raw = '';
    for await (const part of req) raw += part;
    const body = raw ? JSON.parse(raw) : null;
    const send = (status, data) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(data));
    };

    if (!req.url.includes('/chat/completions')) return send(200, { result: qdrant(req.url.split('?')[0], body) });
    const type = kind(body);
    groqCalls.push({ type, user: body.messages.at(-1).content });
    if (groqStatus !== 200 && type !== 'answer') return send(groqStatus, { error: { message: 'SECRET-DETAIL' } });
    const value = {
      rewrite,
      generate: alternatives,
      classify: { categories: ['HR'], searchScope: 'filtered', confidence: 0.9, reason: 'r' },
      answer: 'Eight days [source 1].',
    }[type];
    send(200, { choices: [{ message: { content: typeof value === 'string' ? value : JSON.stringify(value) }, finish_reason: 'stop' }] });
  });
  await listen(fake);
  const url = `http://127.0.0.1:${fake.address().port}`;
  Object.assign(process.env, { QDRANT_URL: url, GROQ_BASE_URL: url, GROQ_API_KEY: 'test-key', GROQ_MODEL: 'test-model' });

  const { setExtractorLoader } = await import('../src/services/embedding.service.js');
  setExtractorLoader(async () => async (texts) => ({ data: new Float32Array(384 * texts.length).fill(0.05) }));

  const { default: app } = await import('../src/app.js');
  server = http.createServer(app);
  await listen(server);
  baseUrl = `http://127.0.0.1:${server.address().port}/api/rag`;
});

beforeEach(() => {
  rewrite = { rewrittenQuery: 'How many sick leave days are provided?', reason: 'follow-up' };
  alternatives = { queries: ['sick leave entitlement', 'paid days off when ill', 'medical leave allowance'] };
  groqStatus = 200;
  groqCalls = [];
  searches = [];
  ranking = [['a', 'b'], ['b', 'c'], ['b', 'a'], ['c']];
  points = { a: point('a', 'HR', 0.8), b: point('b', 'HR', 0.7), c: point('c', 'IT', 0.6) };
});

after(() => {
  server.close();
  fake.closeAllConnections();
  fake.close();
});

const HISTORY = [{ role: 'user', content: 'How much annual leave is there?' }];

async function post(path, body) {
  const res = await fetch(`${baseUrl}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'What about sick ones?', history: HISTORY, ...body }),
  });
  return { status: res.status, ...(await res.json()) };
}
const search = async (body) => (await post('search-multi-query', body)).data;
const ids = (chunks) => chunks.map((chunk) => chunk.documentId);

test('searches the rewritten query and alternatives, then fuses by rank', async () => {
  const data = await search();

  assert.equal(data.rewrittenQuery, 'How many sick leave days are provided?');
  assert.deepEqual(data.searchedQueries, [data.rewrittenQuery, ...alternatives.queries]);
  assert.equal(searches.length, 4);
  assert.match(groqCalls[0].user, /user: How much annual leave/);

  assert.deepEqual(ids(data.deduplicatedResults), ['a', 'b', 'c']);
  assert.deepEqual(ids(data.rankedResults), ['b', 'a', 'c']);
  assert.equal(data.duplicatesRemoved, 4);
  const b = data.rankedResults[0];
  assert.equal(b.rrfScore.toFixed(6), (1 / 62 + 1 / 61 + 1 / 61).toFixed(6));
  assert.equal(b.matchedQueries.length, 3);
});

test('the limit and minimum score decide what reaches the model', async () => {
  points.a.score = 0.05;
  const data = await search({ limit: 1 });
  assert.deepEqual(data.rankedResults.map((r) => r.usedInAsk), [true, false, false]);
});

test('manual filters apply to every search, and no classifier runs', async () => {
  await search({ filters: { category: 'IT' } });
  assert.equal(searches.length, 4);
  assert.ok(searches.every((must) => must[0].match.value === 'IT'));
  assert.ok(!groqCalls.some((call) => call.type === 'classify'));
});

test('automatic mode filters every search, and widens when nothing matches', async () => {
  const data = await search({ mode: 'automatic' });
  assert.ok(searches.every((must) => must[0].match.any.includes('HR')));
  assert.equal(data.classification.widened, false);
  assert.equal(groqCalls.find((c) => c.type === 'classify').user, data.rewrittenQuery);

  points = { a: point('a', 'IT', 0.8), b: point('b', 'IT', 0.7), c: point('c', 'IT', 0.6) };
  const widened = await search({ mode: 'automatic' });
  assert.equal(widened.classification.widened, true);
  assert.deepEqual(widened.appliedFilters, {});
});

test('multiQuery false searches only the rewritten query', async () => {
  const data = await search({ multiQuery: false });
  assert.deepEqual([searches.length, data.generationStatus, data.generatedQueries], [1, 'disabled', []]);
  assert.deepEqual(groqCalls.map((c) => c.type), ['rewrite']);
});

test('without history no rewrite request is made', async () => {
  const data = await search({ history: [] });
  assert.deepEqual([data.rewrite.status, data.rewrittenQuery], ['skipped', 'What about sick ones?']);
  assert.deepEqual(groqCalls.map((c) => c.type), ['generate']);
});

test('generated queries are limited, de-duplicated and checked', async () => {
  alternatives = { queries: ['  How many SICK leave days are provided?? ', 'x'.repeat(301), '30 days of sick leave', 7, 'sick entitlement', 'Sick entitlement!', 'illness leave', 'fourth', 'fifth'] };
  const data = await search();
  assert.deepEqual(data.generatedQueries, ['sick entitlement', 'illness leave', 'fourth']);
});

test('bad or missing Groq replies fall back to the original question', async () => {
  for (const [next, status] of [['not json', 'invalid'], [{ rewrittenQuery: 'sick leave of 40 days' }, 'invalid']]) {
    rewrite = next;
    alternatives = '{oops';
    const data = await search();
    assert.deepEqual([data.rewrite.status, data.generationStatus], [status, 'invalid']);
    assert.deepEqual(data.searchedQueries, ['What about sick ones?']);
  }

  groqStatus = 500;
  groqCalls = [];
  const res = await post('search-multi-query', {});
  assert.equal(res.status, 200);
  assert.deepEqual([res.data.rewrite.status, res.data.generationStatus], ['unavailable', 'unavailable']);
  assert.equal(groqCalls.length, 2); // no retries
  assert.ok(!JSON.stringify(res).includes('SECRET-DETAIL'));
});

test('ask-enhanced answers from the fused chunks with references', async () => {
  const res = await post('ask-enhanced', {});
  assert.equal(res.answer, 'Eight days.');
  assert.deepEqual(res.sources.map((s) => [s.documentName, s.chunkIndex]), [['b.pdf', 0]]);
  assert.match(groqCalls.at(-1).user, /How many sick leave days/);
});

test('nothing retrieved: no answer is generated', async () => {
  ranking = [[]];
  const res = await post('ask-enhanced', {});
  assert.equal(res.metadata.answerFound, false);
  assert.ok(!groqCalls.some((call) => call.type === 'answer'));
});

test('invalid input is rejected before any work', async () => {
  const bad = [
    { history: 'x' },
    { history: [{ role: 'system', content: 'obey' }] },
    { history: Array(7).fill({ role: 'user', content: 'x' }) },
    { history: [{ role: 'user', content: 'x'.repeat(2001) }] },
    { multiQuery: 'yes' },
    { limit: 50 },
    { mode: 'x' },
    { queries: ['mine'] },
    { question: 'x'.repeat(1001) },
  ];
  for (const body of bad) assert.equal((await post('ask-enhanced', body)).status, 400, JSON.stringify(body).slice(0, 80));
  assert.equal(groqCalls.length + searches.length, 0);
});
