// Run with: npm test
// Sparse encoding, hybrid retrieval and reindexing with fakes: no real Groq,
// Qdrant or embedding model.

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { encodeDocument, encodeQuery, termIndex, tokenize } from '../src/services/sparse.service.js';

let configured; // does the collection have the sparse vector?
let points;
let calls;
let groqCalls;
let groqStatus;
let qdrantStatus;

const point = (id, category, score, extra) => ({ id, score, payload: { documentId: id, documentName: `${id}.pdf`, category, chunkIndex: 0, text: `annual leave ${id}`, ...extra } });
const matches = (payload, filter) =>
  (filter?.must ?? []).every((c) => c.has_vector !== undefined || (c.match.any ? c.match.any.includes(payload[c.key]) : payload[c.key] === c.match.value));
const find = (ids, filter) => ({ points: ids.map((id) => points[id]).filter((p) => p && matches(p.payload, filter)) });

function qdrant(method, path, body) {
  if (path.endsWith('/exists')) return { exists: true };
  if (path.includes('/vectors/text-sparse')) { configured = true; return {}; }
  if (path.endsWith('/points/query/batch')) {
    const [dense, sparse, fused] = body.searches;
    const out = [find(['a', 'b'], dense.filter)];
    if (sparse) out.push(find(['c', 'a'], sparse.filter), find(['a', 'c', 'b'], fused.prefetch[0].filter));
    return out;
  }
  if (path.endsWith('/points/count')) {
    const all = Object.values(points);
    return { count: body.filter ? all.filter((p) => (body.filter.must[0].has_vector ? p.payload.sparseEncoder : matches(p.payload, body.filter))).length : all.length };
  }
  if (path.endsWith('/points/scroll')) return { points: Object.values(points), next_page_offset: null };
  if (path.endsWith('/points/vectors') && method === 'PUT') return {};
  if (path.endsWith('/points/payload')) {
    for (const id of body.points) Object.assign(points[id].payload, body.payload);
    return {};
  }
  return { config: { params: configured ? { sparse_vectors: { 'text-sparse': {} } } : {} }, payload_schema: { category: {}, documentId: {} } };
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
    const path = req.url.split('?')[0];
    const send = (status, data) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(data));
    };

    if (path.includes('/chat/completions')) {
      groqCalls.push(body.messages);
      if (groqStatus !== 200) return send(groqStatus, { error: { message: 'SECRET-DETAIL' } });
      return send(200, { choices: [{ message: { content: 'Eighteen days [source 1].' }, finish_reason: 'stop' }] });
    }
    calls.push({ method: req.method, path, body });
    if (qdrantStatus !== 200) return send(qdrantStatus, { status: { error: 'SECRET-DETAIL' } });
    send(200, { result: qdrant(req.method, path, body) });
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
  configured = true;
  calls = [];
  groqCalls = [];
  groqStatus = 200;
  qdrantStatus = 200;
  points = {
    a: point('a', 'HR', 0.8, { sparseEncoder: 'old' }),
    b: point('b', 'IT', 0.05),
    c: point('c', 'HR', 0.02, { sparseEncoder: 'old' }),
  };
});

after(() => {
  server.close();
  fake.closeAllConnections();
  fake.close();
});

async function post(path, body) {
  const res = await fetch(`${baseUrl}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'annual leave days', ...body }),
  });
  return { status: res.status, ...(await res.json()) };
}
const ids = (chunks) => chunks.map((chunk) => chunk.documentId);
const batch = () => calls.find((call) => call.path.endsWith('/points/query/batch')).body.searches;

test('tokenizer keeps numbers and codes, drops filler words and plurals', () => {
  assert.deepEqual(tokenize('What are the 14-day policies in HR-POL-004?'), ['14-day', '14', 'day', 'policy', 'hr-pol-004', 'hr', 'pol', '004']);
  assert.ok(tokenize('छुट्टी नीति').length === 2);
});

test('sparse vectors are reproducible, unique and valid', () => {
  assert.equal(termIndex('leave'), termIndex('leave'));
  const vector = encodeDocument('leave leave leave password');
  assert.equal(new Set(vector.indices).size, vector.indices.length);
  assert.ok(vector.indices.every((i) => Number.isInteger(i) && i >= 0 && i <= 0xffffffff));
  assert.ok(vector.values.every((v) => Number.isFinite(v) && v > 0));
  const value = (term) => vector.values[vector.indices.indexOf(termIndex(term))];
  assert.ok(value('leave') > value('password') && value('leave') < 2.2); // saturates
  assert.deepEqual(encodeQuery('leave, leave!'), { indices: [termIndex('leave')], values: [1] });
  assert.deepEqual(encodeQuery('what is the'), { indices: [], values: [] });
});

test('hybrid search returns each branch and the fused list, filtering all of them', async () => {
  const { data } = await post('search-hybrid', { filters: { category: 'HR' } });

  assert.equal(data.strategy, 'hybrid');
  assert.deepEqual([ids(data.denseResults), ids(data.sparseResults), ids(data.fusedResults)], [['a'], ['c', 'a'], ['a', 'c']]);
  const c = data.fusedResults[1];
  assert.deepEqual([c.denseScore, c.denseRank, c.sparseRank, c.usedInAsk], [null, null, 1, true]);

  const [dense, sparse, fused] = batch();
  for (const filter of [dense.filter, sparse.filter, ...fused.prefetch.map((p) => p.filter)]) {
    assert.deepEqual(filter.must, [{ key: 'category', match: { value: 'HR' } }]);
  }
  assert.deepEqual(fused.query, { rrf: { k: 60 } });
  assert.equal(groqCalls.length, 0); // no history: nothing to rewrite
});

test('fusion can be chosen', async () => {
  await post('search-hybrid', { fusion: 'dbsf' });
  assert.deepEqual(batch()[2].query, { fusion: 'dbsf' });
});

test('without a sparse index, or when disabled, it is vector search with a warning', async () => {
  configured = false;
  let { data } = await post('search-hybrid', {});
  assert.deepEqual([data.strategy, data.sparseResults, ids(data.fusedResults)], ['vector', [], ['a', 'b']]);
  assert.match(data.warning, /reindex:sparse/);
  assert.deepEqual(data.fusedResults.map((r) => r.usedInAsk), [true, false]);
  assert.equal(data.fusedResults[0].fusionScore, null);

  configured = true;
  process.env.HYBRID_SEARCH_ENABLED = 'false';
  ({ data } = await post('search-hybrid', {}));
  delete process.env.HYBRID_SEARCH_ENABLED;
  assert.equal(data.strategy, 'vector');
});

test('partially migrated collections are reported', async () => {
  const { data } = await post('search-hybrid', {});
  assert.deepEqual(data.sparseCoverage, { configured: true, total: 3, withSparse: 2 });
  assert.match(data.warning, /Some chunks/);
});

test('ask-hybrid answers with sources, and abstains when nothing matches', async () => {
  const res = await post('ask-hybrid', {});
  assert.equal(res.answer, 'Eighteen days.');
  assert.deepEqual(res.sources.map((s) => s.documentName), ['a.pdf']);

  groqCalls = [];
  const none = await post('ask-hybrid', { filters: { category: 'Finance' } });
  assert.equal(none.metadata.answerFound, false);
  assert.equal(groqCalls.length, 0);
});

test('Groq and Qdrant failures are safe', async () => {
  groqStatus = 500;
  const answer = await post('ask-hybrid', {});
  assert.equal(answer.status, 502);
  qdrantStatus = 500;
  const search = await post('search-hybrid', {});
  assert.equal(search.status, 502);
  assert.ok(!JSON.stringify([answer, search]).includes('SECRET-DETAIL'));
});

test('bad input is rejected', async () => {
  for (const body of [{ fusion: 'max' }, { rewrite: 'yes' }, { denseLimit: 5 }, { question: ' ' }, { limit: 99 }]) {
    assert.equal((await post('search-hybrid', body)).status, 400, JSON.stringify(body));
  }
  assert.equal(calls.length, 0);
});

test('reindexing adds only what is missing, deletes nothing and can be repeated', async () => {
  const { reindexSparse } = await import('../src/services/vector.service.js');
  configured = false;
  const dry = await reindexSparse({ dryRun: true });
  assert.deepEqual(dry, { total: 3, pending: 3, updated: 0 });
  assert.ok(calls.every((c) => c.method === 'GET' || c.path.endsWith('/scroll')));

  calls = [];
  assert.equal((await reindexSparse()).updated, 3);
  assert.equal((await reindexSparse()).updated, 0);
  assert.ok(!calls.some((c) => c.path.includes('/delete') || c.method === 'DELETE'));
  const vectors = calls.find((c) => c.path.endsWith('/points/vectors')).body.points;
  assert.deepEqual(Object.keys(vectors[0].vector), ['text-sparse']); // dense untouched
});
