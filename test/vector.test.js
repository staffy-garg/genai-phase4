// Run with: npm test
// Uses a fake embedding model and a fake Qdrant, so no Docker or download is needed.

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';

let fakeQdrant;
let server;
let baseUrl;
let setExtractorLoader;
let exists = false;
let requests = []; // what the app sent to "Qdrant"

const listen = (s) => new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));

const workingModel = async () => async () => ({ data: new Float32Array(384).fill(0.05) });

before(async () => {
  fakeQdrant = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const path = req.url.split('?')[0];
    const body = raw ? JSON.parse(raw) : null;
    requests.push({ method: req.method, path, body });

    const send = (status, result) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(status === 200 ? { result } : { status: { error: 'SECRET-DETAIL' } }));
    };

    if (path.endsWith('/exists')) return send(200, { exists });
    if (req.method === 'PUT' && !path.endsWith('/points')) {
      exists = true;
      return send(200, true);
    }
    if (!exists) return send(404);
    if (path.endsWith('/points/query')) {
      return send(200, {
        points: [{ id: 'x', score: 0.9, payload: { documentId: 'doc-1', text: 'Leave', category: 'HR' } }],
      });
    }
    if (req.method === 'GET') {
      return send(200, { config: { params: { sparse_vectors: { 'text-sparse': { modifier: 'idf' } } } } });
    }
    return send(200, { status: 'completed' });
  });
  await listen(fakeQdrant);

  process.env.QDRANT_URL = `http://127.0.0.1:${fakeQdrant.address().port}`;
  process.env.QDRANT_COLLECTION = 'test_documents';

  ({ setExtractorLoader } = await import('../src/services/embedding.service.js'));
  setExtractorLoader(workingModel);

  const { default: app } = await import('../src/app.js');
  server = http.createServer(app);
  await listen(server);
  baseUrl = `http://127.0.0.1:${server.address().port}/api/vectors`;
});

after(() => {
  server.close();
  fakeQdrant.closeAllConnections();
  fakeQdrant.close();
});

async function call(path, body) {
  const res = await fetch(`${baseUrl}/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, ...(await res.json()) };
}
const doc = (extra) => ({ id: 'doc-1', text: 'Annual leave', ...extra });

test('searching before anything is indexed returns 404', async () => {
  const res = await call('search', { query: 'leave' });
  assert.equal(res.status, 404);
  assert.match(res.error.message, /Index some documents first/);
});

test('index creates the collection once and upserts with stable IDs', async () => {
  requests = [];
  const first = await call('index', { documents: [doc(), doc({ text: 'Newer', category: 'HR' })] });
  assert.equal(first.status, 200);
  assert.deepEqual(first.data, { indexed: 1, ids: ['doc-1'] });

  const created = requests.find((r) => r.method === 'PUT' && !r.path.endsWith('/points'));
  assert.deepEqual(created.body.vectors, { size: 384, distance: 'Cosine' });

  const point = requests.at(-1).body.points[0];
  assert.match(point.id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(point.vector[''].length, 384); // dense
  assert.equal(point.vector['text-sparse'].indices.length, 1); // "newer"
  assert.equal(point.payload.text, 'Newer'); // the last duplicate wins

  requests = [];
  await call('index', { documents: [doc()] });
  assert.equal(requests.at(-1).body.points[0].id, point.id);
  assert.equal(requests.filter((r) => r.method === 'PUT').length, 1); // no second create
});

test('search returns documents and uses the limit', async () => {
  requests = [];
  const res = await call('search', { query: 'vacation' });

  assert.equal(res.status, 200);
  assert.deepEqual(res.data.results, [{ id: 'doc-1', text: 'Leave', category: 'HR', score: 0.9 }]);
  assert.equal(requests.at(-1).body.limit, 3);
});

test('invalid requests return 400 and never reach Qdrant', async () => {
  requests = [];
  const bad = [
    ['index', {}],
    ['index', { documents: [] }],
    ['index', { documents: 'text' }],
    ['index', { documents: [null] }],
    ['index', { documents: [{ text: 'no id' }] }],
    ['index', { documents: [doc({ id: 5 })] }],
    ['index', { documents: [doc({ text: '  ' })] }],
    ['index', { documents: [doc({ text: 'a'.repeat(1001) })] }],
    ['index', { documents: [doc({ extra: 1 })] }],
    ['index', { documents: Array.from({ length: 51 }, () => doc()) }],
    ['search', {}],
    ['search', { query: '' }],
    ['search', { query: 'x', limit: 0 }],
    ['search', { query: 'x', limit: 21 }],
    ['search', { query: 'x', limit: '3' }],
  ];
  for (const [path, body] of bad) {
    assert.equal((await call(path, body)).status, 400, JSON.stringify(body).slice(0, 60));
  }
  assert.equal(requests.length, 0);
});

test('embedding model problems give safe errors', async () => {
  setExtractorLoader(async () => {
    throw new Error('SECRET-DETAIL');
  });
  const unavailable = await call('search', { query: 'x' });
  assert.equal(unavailable.status, 503);
  assert.ok(!JSON.stringify(unavailable).includes('SECRET'));

  setExtractorLoader(async () => async () => ({ data: new Float32Array(10) }));
  assert.equal((await call('search', { query: 'x' })).status, 500);

  setExtractorLoader(workingModel);
  assert.equal((await call('search', { query: 'x' })).status, 200);
});

test('health reports whether Qdrant is reachable', async () => {
  const up = await call('health');
  assert.equal(up.status, 200);
  assert.equal(up.data.qdrant, 'reachable');

  fakeQdrant.closeAllConnections();
  await new Promise((resolve) => fakeQdrant.close(resolve));

  for (const res of [
    await call('health'),
    await call('search', { query: 'x' }),
    await call('index', { documents: [doc()] }),
  ]) {
    assert.equal(res.status, 503);
    assert.equal(res.error.message, 'Could not connect to the vector database');
  }
});
