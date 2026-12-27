// Run with: npm test
// Automatic category detection with a fake Groq, Qdrant and embedding model.

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, test } from 'node:test';

let reply; // the classifier's next reply: an object or raw text
let groqStatus;
let groqCalls = [];
let queries = [];
let points = [];

const matches = (payload, filter) => {
  const ok = (c) => (c.match.any ? c.match.any.includes(payload[c.key]) : payload[c.key] === c.match.value);
  return (filter?.must ?? []).every(ok) && !(filter?.must_not ?? []).some(ok);
};

const point = (id, category, score) => ({ id, score, payload: { documentId: id, category, text: id } });

function qdrant(path, body) {
  if (path.endsWith('/exists')) return { exists: true };
  if (path.endsWith('/points/count')) return { count: points.filter((p) => matches(p.payload, body.filter)).length };
  if (path.endsWith('/points/query')) {
    queries.push(body.filter.must ?? []);
    return { points: points.filter((p) => matches(p.payload, body.filter)).slice(0, body.limit) };
  }
  return { payload_schema: { category: {}, documentId: {} } };
}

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
    groqCalls.push(body);
    if (groqStatus !== 200) return send(groqStatus, { error: { message: 'SECRET-DETAIL' } });
    const content = typeof reply === 'string' ? reply : JSON.stringify(reply);
    send(200, { choices: [{ message: { content }, finish_reason: 'stop' }] });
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

const classified = (categories, extra) => ({ categories, searchScope: 'filtered', confidence: 0.95, reason: 'r', ...extra });

beforeEach(() => {
  reply = classified(['HR']);
  groqStatus = 200;
  groqCalls = [];
  queries = [];
  points = [point('leave', 'HR', 0.8), point('security', 'IT', 0.7), point('guide', 'General', 0.6), point('old', null, 0.5)];
});

after(() => {
  server.close();
  fake.closeAllConnections();
  fake.close();
});

async function search(body) {
  const res = await fetch(`${baseUrl}/search-advanced`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'q', limit: 10, mode: 'automatic', ...body }),
  });
  const json = await res.json();
  return { status: res.status, ...json.data, error: json.error };
}
const ids = (res) => res.results.map((r) => r.documentId);
const everything = ['leave', 'security', 'guide', 'old'];

test('a confident answer filters by category and keeps General', async () => {
  const res = await search();
  assert.deepEqual(ids(res), ['leave', 'guide']);
  assert.deepEqual(res.appliedFilters, { categories: ['HR', 'General'] });
  assert.deepEqual(res.classification.categories, ['HR']);
  assert.equal(res.classification.applied, true);
  assert.deepEqual(groqCalls[0].response_format.type, 'json_schema');
});

test('several categories are matched together', async () => {
  reply = classified(['HR', 'IT']);
  assert.deepEqual(ids(await search()), ['leave', 'security', 'guide']);
});

test('uncertain, broad or invalid replies search everything', async () => {
  const cases = [
    [classified(['HR'], { confidence: 0.4 }), 'ok'],
    [classified([], { searchScope: 'all' }), 'ok'],
    [classified(['Legal']), 'invalid'],
    [classified(['HR'], { confidence: 7 }), 'invalid'],
    [{ must: [{ key: 'documentId' }] }, 'invalid'],
    ['not json', 'invalid'],
  ];
  for (const [next, status] of cases) {
    reply = next;
    const res = await search();
    assert.deepEqual(ids(res), everything, JSON.stringify(next));
    assert.deepEqual([res.classification.status, res.classification.applied, res.appliedFilters], [status, false, {}]);
  }
});

test('the threshold can be configured', async () => {
  process.env.AUTO_FILTER_MIN_CONFIDENCE = '0.99';
  assert.deepEqual(ids(await search()), everything);
  delete process.env.AUTO_FILTER_MIN_CONFIDENCE;
});

test('Groq failing falls back to unfiltered retrieval, without retries', async () => {
  for (const status of [429, 500, 401]) {
    groqStatus = status;
    groqCalls = [];
    const res = await search();
    assert.equal(res.status, 200);
    assert.deepEqual(ids(res), everything);
    assert.equal(res.classification.status, 'unavailable');
    assert.equal(groqCalls.length, 1);
    assert.ok(!JSON.stringify(res).includes('SECRET-DETAIL'));
  }
});

test('manual filters win: Groq is not asked, even if nothing matches', async () => {
  points = [point('leave', 'HR', 0.8)];
  const res = await search({ filters: { category: 'IT' } });
  assert.deepEqual([res.retrievalMode, res.results, res.appliedFilters], ['manual', [], { category: 'IT' }]);
  assert.equal(groqCalls.length, 0);
});

test('a filtered search with nothing relevant is widened', async () => {
  reply = classified(['Finance']);
  points = points.filter((p) => p.payload.category !== 'General');
  const res = await search();
  assert.equal(res.classification.widened, true);
  assert.deepEqual([res.appliedFilters, ids(res)], [{}, ['leave', 'security', 'old']]);
});

test('mode "all" ignores filters, and no mode behaves as before', async () => {
  const all = await search({ mode: 'all', filters: { category: 'IT' } });
  assert.deepEqual([ids(all), all.appliedFilters], [everything, {}]);
  const plain = await search({ mode: undefined, filters: { categories: ['it', 'HR'] } });
  assert.deepEqual([plain.retrievalMode, ids(plain)], ['manual', ['leave', 'security']]);
  assert.equal(groqCalls.length, 0);
  assert.equal((await search({ mode: 'magic' })).status, 400);
  assert.equal((await search({ filters: { categories: ['HR', 'Nope'] } })).status, 400);
});
