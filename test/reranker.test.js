// Run with: npm test
// Reranking with a fake model, Groq and Qdrant: nothing is downloaded or billed.

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, test } from 'node:test';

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

const { closeTruncated, rerank, setRerankerLoader } = await import('../src/services/reranker.service.js');

// The fake prefers chunk "c", then "b", then "a".
const SCORES = { 'annual leave a': -2, 'annual leave b': 1, 'annual leave c': 5 };
let loads;
let pairs;
const fakeModel = async () => {
  loads++;
  return async (query, texts) => {
    pairs.push({ query, texts });
    return { scores: texts.map((text) => SCORES[text]), truncated: 0 };
  };
};
beforeEach(() => {
  loads = 0;
  pairs = [];
  setRerankerLoader(fakeModel);
});

test('candidates are reranked in batches, keeping both rankings, with one model load', async () => {
  process.env.RERANK_BATCH_SIZE = '1';
  const { data } = await post('search-reranked', {});
  await post('search-reranked', {});
  delete process.env.RERANK_BATCH_SIZE;

  assert.equal(loads, 1);
  assert.deepEqual(ids(data.initialCandidates), ['a', 'c', 'b']);
  assert.deepEqual(data.rerankedCandidates.map((c) => [c.documentId, c.rerankScore, c.initialRank, c.rerankRank]),
    [['c', 5, 2, 1], ['a', -2, 1, 2]]); // b is not relevant enough to be a candidate
  assert.deepEqual(ids(data.finalChunks), ['c', 'a']);
  assert.equal(data.reranking.status, 'applied');
  assert.ok(data.reranking.timeMs >= 0 && pairs.every((p) => p.texts.length === 1));
  assert.equal(groqCalls.length, 0);
});

test('the original question is reranked against, unless configured otherwise', async () => {
  const history = [{ role: 'user', content: 'How much sick leave is there?' }];
  await post('search-reranked', { history });
  assert.equal(pairs[0].query, 'annual leave days');
});

test('limit, candidate count and metadata filters are applied', async () => {
  const { data } = await post('search-reranked', { limit: 1, filters: { category: 'HR' } });

  assert.deepEqual(ids(data.finalChunks), ['c']);
  assert.deepEqual(data.appliedFilters, { category: 'HR' });
  assert.equal(data.reranking.candidateLimit, 20);
  const [dense, sparse, fused] = batch();
  assert.deepEqual([dense.limit, sparse.limit, fused.limit], [20, 20, 20]);
  assert.deepEqual(dense.filter.must, [{ key: 'category', match: { value: 'HR' } }]);
});

test('candidateLimit and finalLimit can be set per request', async () => {
  const { data } = await post('search-reranked', { candidateLimit: 30, finalLimit: 1 });
  assert.deepEqual([data.reranking.candidateLimit, data.reranking.finalLimit, data.finalChunks.length], [30, 1, 1]);
  assert.equal(batch()[0].limit, 30);

  for (const body of [{ finalLimit: 1, limit: 2 }, { candidateLimit: 51 }, { finalLimit: 0 }, { candidateLimit: 2, finalLimit: 3 }]) {
    assert.equal((await post('ask-reranked', body)).status, 400, JSON.stringify(body));
  }
});

test('ask-reranked sends the reranked chunks to Groq and abstains without any', async () => {
  const res = await post('ask-reranked', { limit: 1 });
  assert.deepEqual(res.sources.map((s) => s.documentName), ['c.pdf']);
  const prompt = JSON.stringify(groqCalls[0]);
  assert.ok(prompt.includes('annual leave c') && !prompt.includes('annual leave a'));

  groqCalls = [];
  pairs = [];
  const none = await post('ask-reranked', { filters: { category: 'Finance' } });
  assert.equal(none.metadata.answerFound, false);
  assert.equal(none.retrieval.reranking.status, 'skipped');
  assert.deepEqual([groqCalls.length, pairs.length], [0, 0]);
});

test('reranking can be turned off per request or on the server', async () => {
  for (const [body, env] of [[{ rerank: false }, 'true'], [{}, 'false']]) {
    process.env.RERANK_ENABLED = env;
    const { data } = await post('search-reranked', body);
    assert.equal(data.reranking.status, 'disabled');
    assert.deepEqual(ids(data.finalChunks), ['a', 'c']);
  }
  delete process.env.RERANK_ENABLED;
  assert.equal(loads, 0);
});

test('a model that cannot load, fails or is too slow falls back to the initial ranking', async () => {
  const cases = {
    load: async () => { throw new Error('SECRET-DETAIL'); },
    inference: async () => async () => { throw new Error('SECRET-DETAIL'); },
    'bad scores': async () => async () => ({ scores: [NaN], truncated: 0 }),
    slow: async () => () => new Promise(() => {}),
  };
  process.env.RERANK_TIMEOUT_MS = '50';
  for (const [name, loader] of Object.entries(cases)) {
    setRerankerLoader(loader);
    const res = await post('ask-reranked', {});
    assert.equal(res.status, 200, name);
    assert.equal(res.retrieval.reranking.status, 'failed', name);
    assert.deepEqual(ids(res.retrieval.finalChunks), ['a', 'c'], name);
    assert.ok(!JSON.stringify(res).includes('SECRET-DETAIL'), name);
  }
  delete process.env.RERANK_TIMEOUT_MS;

  // A failed load is tried again on the next request.
  setRerankerLoader(async () => { if (loads++ === 0) throw new Error('offline'); return fakeModel(); });
  assert.equal((await post('search-reranked', {})).data.reranking.status, 'failed');
  assert.equal((await post('search-reranked', {})).data.reranking.status, 'applied');
});

test('the closing token is restored only on rows that were cut', () => {
  const tensor = (rows) => ({ dims: [rows.length, rows[0].length], data: BigInt64Array.from(rows.flat(), BigInt) });
  const inputs = { input_ids: tensor([[101, 5, 6], [101, 5, 102], [101, 102, 0]]), attention_mask: tensor([[1, 1, 1], [1, 1, 1], [1, 1, 0]]) };
  assert.equal(closeTruncated(inputs, 102), 1);
  assert.deepEqual(Array.from(inputs.input_ids.data, Number), [101, 5, 102, 101, 5, 102, 101, 102, 0]);
});

test('bad input is rejected, and nothing to score needs no model', async () => {
  for (const body of [{ rerank: 'yes' }, { candidates: 100 }]) {
    assert.equal((await post('search-reranked', body)).status, 400);
  }
  assert.equal((await post('search-hybrid', { rerank: true })).status, 400); // old endpoint unchanged
  assert.deepEqual(await rerank('q', [], {}), { ranked: [], truncated: 0 });
});
