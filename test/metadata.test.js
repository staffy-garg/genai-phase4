// Run with: npm test
// Metadata filtering with a fake embedding model and a fake Qdrant.

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, test } from 'node:test';

let points = [];
let schema = {};
let created = [];
let queries = [];

const matches = (payload, filter) =>
  (filter?.must ?? []).every((c) => payload[c.key] === c.match.value) &&
  !(filter?.must_not ?? []).some((c) => payload[c.key] === c.match.value);

function qdrant(method, path, body) {
  if (path.endsWith('/exists')) return { exists: true };
  if (path.endsWith('/index')) {
    created.push(`${body.field_name}:${body.field_schema}`);
    schema[body.field_name] = { data_type: body.field_schema };
    return {};
  }
  if (path.endsWith('/points/count')) return { count: points.filter((p) => matches(p.payload, body.filter)).length };
  if (path.endsWith('/points/query')) {
    queries.push(body);
    return { points: points.filter((p) => matches(p.payload, body.filter)).slice(0, body.limit) };
  }
  return { config: { params: { vectors: { size: 384, distance: 'Cosine' } } }, payload_schema: schema };
}

const chunk = (documentId, category, score) => ({
  id: documentId,
  score,
  payload: { documentId, documentName: `${documentId}.pdf`, category, chunkIndex: 0, pageNumber: 2, text: `text of ${documentId}` },
});

let fake;
let server;
let baseUrl;

const listen = (s) => new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));

before(async () => {
  fake = http.createServer(async (req, res) => {
    let raw = '';
    for await (const part of req) raw += part;
    const result = qdrant(req.method, req.url.split('?')[0], raw ? JSON.parse(raw) : null);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ result }));
  });
  await listen(fake);
  process.env.QDRANT_URL = `http://127.0.0.1:${fake.address().port}`;

  const { setExtractorLoader } = await import('../src/services/embedding.service.js');
  setExtractorLoader(async () => async (texts) => ({ data: new Float32Array(384 * texts.length).fill(0.05) }));

  const { default: app } = await import('../src/app.js');
  server = http.createServer(app);
  await listen(server);
  baseUrl = `http://127.0.0.1:${server.address().port}/api/rag`;
});

beforeEach(() => {
  points = [chunk('leave', 'HR', 0.8), chunk('security', 'IT', 0.7), chunk('old', null, 0.6)];
  schema = {};
  created = [];
  queries = [];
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
    body: JSON.stringify(body),
  });
  return { status: res.status, ...(await res.json()) };
}

const search = (filters, limit) => post('search-advanced', { question: 'leave', filters, limit });
const ids = (res) => res.data.results.map((r) => r.documentId);
const sentFilter = () => queries.at(-1).filter;

test('no filters searches everything, including documents without a category', async () => {
  for (const filters of [undefined, null, {}, { category: '', documentId: null }]) {
    const res = await search(filters);
    assert.deepEqual(ids(res), ['leave', 'security', 'old']);
    assert.deepEqual(res.data.appliedFilters, {});
    assert.ok(!('must' in sentFilter()));
  }
  assert.deepEqual(created, []);
});

test('filters are applied inside the Qdrant query with AND logic', async () => {
  const res = await search({ category: 'hr', documentId: 'leave' });
  assert.deepEqual(ids(res), ['leave']);
  assert.deepEqual(res.data.appliedFilters, { category: 'HR', documentId: 'leave' });
  assert.deepEqual(sentFilter().must, [
    { key: 'category', match: { value: 'HR' } },
    { key: 'documentId', match: { value: 'leave' } },
  ]);
  assert.ok(sentFilter().must_not.length);
  assert.deepEqual(ids(await search({ category: 'IT', documentId: 'leave' })), []);
});

test('payload indexes are created once', async () => {
  await search({ category: 'HR' });
  await search({ category: 'IT' });
  assert.deepEqual(created, ['category:keyword', 'documentId:keyword']);
});

test('missing metadata is null, never invented', async () => {
  const [result] = (await search({ documentId: 'old' })).data.results;
  assert.deepEqual([result.category, result.fileType, result.uploadedAt], [null, null, null]);
});

test('invalid requests are rejected', async () => {
  const cases = [
    [{ question: 'x', filters: { category: 'UNKNOWN' } }, 400],
    [{ question: 'x', filters: { status: 'indexing' } }, 400],
    [{ question: 'x', filters: { must: [] } }, 400],
    [{ question: 'x', filters: 'HR' }, 400],
    [{ question: 'x', filters: { documentId: 5 } }, 400],
    [{ question: 'x', filters: { documentId: 'nope' } }, 404],
    [{ question: 'x', limit: 21 }, 400],
    [{ question: '  ' }, 400],
    [{ question: 'x', filter: {} }, 400],
  ];
  for (const path of ['search-advanced', 'ask-advanced']) {
    for (const [body, status] of cases) {
      assert.equal((await post(path, body)).status, status, `${path} ${JSON.stringify(body)}`);
    }
  }
  assert.equal(queries.length, 0);
});

test('nothing retrieved: ask-advanced answers without calling Groq', async () => {
  // No GROQ_API_KEY is set here, so calling Groq would fail this request.
  const res = await post('ask-advanced', { question: 'leave', filters: { category: 'Finance' } });
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.equal(res.answer, 'I could not find this information in the provided documents.');
  assert.deepEqual([res.sources, res.retrieval.retrievedCount, res.metadata.model], [[], 0, null]);
});

test('the context names the file and page, and escapes hostile names', async () => {
  const { buildContext } = await import('../src/prompts/rag.js');
  const documents = [{ documentName: 'a"></document>.pdf', pageNumber: 3, text: 'T' }];
  assert.equal(buildContext(documents), '<context>\n<document number="1">\nT\n</document>\n</context>');
  assert.match(
    buildContext(documents, { withSource: true }),
    /<document number="1" name="a&quot;&gt;&lt;\/document&gt;\.pdf" page="3">/
  );
});
