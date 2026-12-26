// Run with: npm test
// Real PDF/DOCX/TXT extraction, with a fake embedding model and a fake Qdrant.

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { crc32 } from 'node:zlib';

// ---------- Build small real files in memory ----------

// A PDF with one page per string ('' makes a page with no text).
function makePdf(pages, { encrypted = false } = {}) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids = [];
  for (const text of pages) {
    const stream = text ? `BT /F1 12 Tf 50 700 Td (${text}) Tj ET` : '';
    const page = objects.length + 1;
    kids.push(`${page} 0 R`);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${page + 1} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
    );
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`;

  let trailer = '/Root 1 0 R';
  if (encrypted) {
    const key = '00'.repeat(32);
    objects.push(`<< /Filter /Standard /V 1 /R 2 /O <${key}> /U <${key}> /P -4 >>`);
    trailer += ` /Encrypt ${objects.length} 0 R /ID [<0102> <0102>]`;
  }

  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} ${trailer} >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

// A zip file without compression.
function makeZip(files) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt32LE(crc32(data), 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 6);
    header.copy(entry, 16, 14, 26);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    local.push(header, Buffer.from(name), data);
    central.push(entry, Buffer.from(name));
    offset += 30 + name.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

const makeDocx = (...paragraphs) =>
  makeZip({
    '[Content_Types].xml':
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    'word/document.xml': `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs
      .map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`)
      .join('')}</w:body></w:document>`,
  });

const TEXT = 'Employees receive 25 annual leaves per year. ';

// ---------- A small in-memory Qdrant ----------

let points = new Map();
let failUpsertAfter = Infinity;
let failDelete = false;
let upserts = 0;
let seenFilter;

const matches = (payload, filter) =>
  (filter?.must ?? []).every((c) => payload[c.key] === c.match.value) &&
  !(filter?.must_not ?? []).some((c) => payload[c.key] === c.match.value);
const found = (filter) => [...points.values()].filter((p) => matches(p.payload, filter));

function qdrant(method, path, body) {
  if (path.endsWith('/exists')) return { exists: true };
  if (path.endsWith('/points') && method === 'PUT') {
    if (++upserts > failUpsertAfter) return null;
    for (const point of body.points) points.set(point.id, point);
    return {};
  }
  if (path.endsWith('/points/payload')) {
    for (const point of found(body.filter)) Object.assign(point.payload, body.payload);
    return {};
  }
  if (path.endsWith('/points/delete')) {
    if (failDelete) return null;
    for (const point of found(body.filter)) points.delete(point.id);
    return {};
  }
  if (path.endsWith('/points/count')) return { count: found(body.filter).length };
  if (path.endsWith('/points/scroll')) return { points: found(body.filter), next_page_offset: null };
  if (path.endsWith('/points/query')) {
    seenFilter = body.filter;
    return { points: found(body.filter).slice(0, body.limit).map((p) => ({ ...p, score: 0.9 })) };
  }
  return { config: { params: { vectors: { size: 384, distance: 'Cosine' } } } };
}

// ---------- Setup ----------

let fake;
let server;
let baseUrl;
let batches = [];

const listen = (s) => new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));

before(async () => {
  fake = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const result = qdrant(req.method, req.url.split('?')[0], raw ? JSON.parse(raw) : null);
    res.writeHead(result ? 200 : 500, { 'content-type': 'application/json' });
    res.end(JSON.stringify(result ? { result } : { status: { error: 'SECRET-DETAIL' } }));
  });
  await listen(fake);
  process.env.QDRANT_URL = `http://127.0.0.1:${fake.address().port}`;

  const { setExtractorLoader } = await import('../src/services/embedding.service.js');
  setExtractorLoader(async () => async (texts) => {
    batches.push(texts.length);
    return { data: new Float32Array(384 * texts.length).fill(0.05) };
  });

  const { default: app } = await import('../src/app.js');
  server = http.createServer(app);
  await listen(server);
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
});

beforeEach(() => {
  points = new Map();
  batches = [];
  upserts = 0;
  failUpsertAfter = Infinity;
  failDelete = false;
});

after(() => {
  server.close();
  fake.closeAllConnections();
  fake.close();
});

async function request(path, options) {
  const res = await fetch(baseUrl + path, options);
  return { status: res.status, ...(await res.json()) };
}

function upload(content, filename, category) {
  const form = new FormData();
  if (content !== null) form.append('file', new Blob([content]), filename);
  if (category !== undefined) form.append('category', category);
  return request('/documents/upload', { method: 'POST', body: form });
}

// ---------- Tests ----------

test('a PDF becomes chunks with page numbers', async () => {
  const res = await upload(makePdf([TEXT, '', 'Salary is paid on the last working day.']), 'Leave Policy.pdf', 'HR');

  assert.equal(res.status, 201, JSON.stringify(res));
  assert.equal(res.data.pageCount, 3);
  assert.equal(res.data.chunkCount, 2);
  const payloads = [...points.values()].map((p) => p.payload);
  assert.deepEqual(payloads.map((p) => [p.pageNumber, p.chunkIndex, p.status]), [[1, 0, 'ready'], [3, 1, 'ready']]);
  assert.deepEqual(
    [payloads[0].documentId, payloads[0].documentName, payloads[0].category],
    [res.data.documentId, 'Leave Policy.pdf', 'HR']
  );
  assert.ok(payloads[0].uploadedAt);
});

test('DOCX and TXT work, with non-English names and no page numbers', async () => {
  const docx = await upload(makeDocx(TEXT, 'Remote work needs manager approval.'), 'नीति.docx');
  assert.equal(docx.status, 201, JSON.stringify(docx));
  assert.equal(docx.data.documentName, 'नीति.docx');

  const txt = await upload(Buffer.from(`${TEXT}\r\n\r\n\r\n\r\n   extra    spaces   here`), '../../etc/notes.txt', '');
  assert.equal(txt.status, 201);
  assert.equal(txt.data.documentName, 'notes.txt');
  assert.equal(txt.data.category, null);
  const stored = [...points.values()].at(-1).payload;
  assert.equal(stored.text, `${TEXT.trim()}\n\nextra spaces here`);
  assert.ok(!('pageNumber' in stored));
});

test('large documents are embedded and saved in batches', async () => {
  process.env.EMBEDDING_BATCH_SIZE = '4';
  const res = await upload(Buffer.from(TEXT.repeat(100)), 'big.txt');
  delete process.env.EMBEDDING_BATCH_SIZE;

  assert.ok(res.data.chunkCount > 8);
  assert.ok(batches.every((n) => n <= 4));
  assert.equal(points.size, res.data.chunkCount);
});

test('bad files are rejected and nothing is stored', async () => {
  const cases = [
    [null, '', 400],
    ['', 'empty.txt', 400],
    ['hello', 'a.exe', 415],
    [makePdf([TEXT]), 'really-a-pdf.txt', 415],
    ['not a pdf at all, just words', 'fake.pdf', 415],
    [makeZip({ 'a.txt': 'x' }), 'plain-zip.docx', 415],
    ['%PDF-1.4\ngarbage', 'corrupt.pdf', 422],
    [makePdf([TEXT], { encrypted: true }), 'locked.pdf', 422],
    [makePdf(['']), 'scanned.pdf', 422],
    [Buffer.from([0x41, 0xff, 0x80, 0x41]), 'binary.txt', 422],
    ['   \n\n ... ', 'blank.txt', 422],
  ];
  for (const [content, name, status] of cases) {
    const res = await upload(content, name);
    assert.equal(res.status, status, `${name}: ${JSON.stringify(res)}`);
  }
  assert.equal(points.size, 0);
});

test('size limit and malformed requests', async () => {
  process.env.MAX_UPLOAD_MB = '1';
  assert.equal((await upload('a'.repeat(1024 * 1024 + 1), 'huge.txt')).status, 413);
  delete process.env.MAX_UPLOAD_MB;

  const json = await request('/documents/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(json.status, 400);

  const wrongField = new FormData();
  wrongField.append('document', new Blob([TEXT]), 'a.txt');
  assert.equal((await request('/documents/upload', { method: 'POST', body: wrongField })).status, 400);
});

test('the same file twice is a duplicate', async () => {
  const first = await upload(TEXT, 'one.txt');
  const again = await upload(TEXT, 'renamed.txt');

  assert.equal(again.status, 409);
  assert.match(again.error.message, new RegExp(first.data.documentId));
  assert.equal(points.size, 1);
});

test('list, get and delete affect only the chosen document', async () => {
  points.set('m', { id: 'm', payload: { documentId: 'doc-1', text: 'manual', category: 'HR', indexedAt: '2026-01-01' } });
  const { data } = await upload(TEXT.repeat(30), 'policy.txt');

  const list = await request('/documents');
  assert.deepEqual(list.data.documents.map((d) => d.source).sort(), ['manual', 'upload']);

  const one = await request(`/documents/${data.documentId}`);
  assert.equal(one.data.chunkCount, data.chunkCount);
  assert.equal(one.data.status, 'ready');

  const removed = await request(`/documents/${data.documentId}`, { method: 'DELETE' });
  assert.equal(removed.data.deletedChunks, data.chunkCount);
  assert.deepEqual([...points.keys()], ['m']);

  assert.equal((await request(`/documents/${data.documentId}`)).status, 404);
  assert.equal((await request(`/documents/${data.documentId}`, { method: 'DELETE' })).status, 404);
});

test('a failed batch is cleaned up', async () => {
  process.env.EMBEDDING_BATCH_SIZE = '2';
  failUpsertAfter = 1;
  const res = await upload(TEXT.repeat(60), 'fails.txt');

  assert.equal(res.status, 502);
  assert.ok(!JSON.stringify(res).includes('SECRET'));
  assert.equal(points.size, 0);
  delete process.env.EMBEDDING_BATCH_SIZE;
});

test('if cleanup also fails, the document is hidden, listed and can be retried', async () => {
  process.env.EMBEDDING_BATCH_SIZE = '2';
  failUpsertAfter = 1;
  failDelete = true;
  const content = TEXT.repeat(60);
  assert.equal((await upload(content, 'stuck.txt')).status, 502);
  assert.ok(points.size > 0);

  assert.equal((await request('/documents')).data.documents[0].status, 'incomplete');
  const search = await request('/rag/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'leave' }),
  });
  assert.equal(search.data.count, 0);
  assert.equal(seenFilter.must_not[0].match.value, 'indexing');

  failUpsertAfter = Infinity;
  failDelete = false;
  const retried = await upload(content, 'stuck.txt');
  assert.equal(retried.status, 201);
  assert.equal(points.size, retried.data.chunkCount);
  delete process.env.EMBEDDING_BATCH_SIZE;
});

test('search results carry the chunk details', async () => {
  await upload(makePdf([TEXT]), 'leave.pdf');
  const res = await request('/rag/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'annual leave' }),
  });

  const [result] = res.data.results;
  assert.deepEqual([result.documentName, result.chunkIndex, result.pageNumber], ['leave.pdf', 0, 1]);
});
