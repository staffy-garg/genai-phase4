// Stores and searches documents in Qdrant.

import { createHash } from 'node:crypto';
import { DISTANCE, VECTOR_SIZE, getCollectionName, getQdrantClient } from '../config/qdrant.js';
import { AppError } from '../middleware/error.middleware.js';
import { embedText } from './embedding.service.js';

// Qdrant point IDs must be whole numbers or UUIDs, so "doc-1" cannot be used
// directly. Hashing gives the SAME UUID for the same ID every time, which is what
// makes indexing an ID again update it instead of adding a copy.
export function toPointId(documentId) {
  const hex = createHash('sha256').update(documentId).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// Turns a Qdrant error into a safe error for our clients.
function toVectorError(error) {
  if (error instanceof AppError) return error;

  console.error(`Qdrant request failed: ${error.name} status=${error.status ?? 'none'}`);

  const fail = (status, message) => new AppError(status, message, { expose: true });

  if (error.name === 'QdrantClientTimeoutError') {
    return fail(504, 'The vector database took too long to respond');
  }
  if (error.status === 404) {
    return fail(404, 'Collection not found. Index some documents first');
  }
  if (error.status) {
    return fail(502, 'The vector database could not process the request');
  }
  // No HTTP status means we never got an answer.
  return fail(503, 'Could not connect to the vector database');
}

// Creates the collection only if it does not exist. It never recreates one.
async function ensureCollection() {
  const client = getQdrantClient();
  const name = getCollectionName();

  if ((await client.collectionExists(name)).exists) return;

  try {
    await client.createCollection(name, { vectors: { size: VECTOR_SIZE, distance: DISTANCE } });
  } catch (error) {
    // 409: another request created it a moment ago, which is fine.
    if (error.status !== 409) throw error;
  }
}

// documents: [{ id, text, category }], already validated, with unique IDs.
export async function indexDocuments(documents) {
  try {
    // Check Qdrant first: there is no point embedding if we cannot save.
    await ensureCollection();

    const indexedAt = new Date().toISOString();
    const points = [];

    // One at a time keeps memory use low.
    for (const { id, text, category } of documents) {
      points.push({
        id: toPointId(id),
        vector: await embedText(text),
        // The payload is ordinary data stored next to the vector.
        payload: { documentId: id, text, category, indexedAt },
      });
    }

    // upsert = insert, or update when the point ID already exists.
    // wait: true = reply only once the data is searchable.
    await getQdrantClient().upsert(getCollectionName(), { wait: true, points });

    return documents.map((document) => document.id);
  } catch (error) {
    throw toVectorError(error);
  }
}

// ---- Used by document ingestion (Lesson 9) ----

// Matches points whose payload fields equal the given values.
const matching = (fields) => ({
  must: Object.entries(fields).map(([key, value]) => ({ key, match: { value } })),
});

// Search filters: every condition must match; a list of categories means "any of
// these". If user permissions are added later, add them HERE as an extra "must",
// so that neither a client nor the classifier can remove them.
const searchConditions = ({ category, categories, documentId }) => [
  ...(category ? [{ key: 'category', match: { value: category } }] : []),
  ...(categories ? [{ key: 'category', match: { any: categories } }] : []),
  ...(documentId ? [{ key: 'documentId', match: { value: documentId } }] : []),
];

// Runs a Qdrant call and turns its errors into safe ones.
async function safely(action) {
  try {
    return await action(getQdrantClient(), getCollectionName());
  } catch (error) {
    throw toVectorError(error);
  }
}

// The payload fields we filter on. A payload index lets Qdrant find matching
// points without reading every payload.
const INDEXED_FIELDS = ['category', 'documentId'];

// Creates only the missing indexes, so it is safe to call again and again.
// Qdrant builds each index over the points already stored: nothing is
// re-embedded, changed or deleted.
async function ensurePayloadIndexes() {
  const client = getQdrantClient();
  const name = getCollectionName();
  const { payload_schema: existing = {} } = await client.getCollection(name);

  for (const field of INDEXED_FIELDS.filter((key) => !existing[key])) {
    await client.createPayloadIndex(name, { field_name: field, field_schema: 'keyword', wait: true });
  }
}

// Creates the collection if needed and checks that our vectors will fit it.
export async function prepareCollection() {
  await safely(async (client, name) => {
    await ensureCollection();
    const { config } = await client.getCollection(name);

    if (config.params.vectors?.size !== VECTOR_SIZE) {
      console.error(`Collection "${name}" does not hold ${VECTOR_SIZE}-number vectors`);
      throw new AppError(503, 'The document collection is not compatible', { expose: true });
    }
    await ensurePayloadIndexes();
  });
}

export function upsertPoints(points) {
  return safely((client, name) => client.upsert(name, { wait: true, points }));
}

export function markDocumentReady(documentId) {
  return safely((client, name) =>
    client.setPayload(name, { wait: true, payload: { status: 'ready' }, filter: matching({ documentId }) })
  );
}

export function countPoints(fields) {
  return safely(async (client, name) => {
    if (!(await client.collectionExists(name)).exists) return 0;
    return (await client.count(name, { filter: matching(fields), exact: true })).count;
  });
}

export function deletePoints(fields) {
  return safely((client, name) => client.delete(name, { wait: true, filter: matching(fields) }));
}

// Returns the payloads of all matching points. Vectors are never included, and
// the chunk text only when includeText is true.
export function listPayloads(fields, { includeText = false } = {}) {
  return safely(async (client, name) => {
    if (!(await client.collectionExists(name)).exists) return [];

    const payloads = [];
    let offset;
    do {
      // Qdrant returns large results one page at a time.
      const page = await client.scroll(name, {
        filter: fields && matching(fields),
        limit: 256,
        offset,
        with_payload: includeText ? true : { exclude: ['text'] },
        with_vector: false,
      });
      payloads.push(...page.points.map((point) => point.payload));
      offset = page.next_page_offset;
    } while (offset !== null && offset !== undefined);

    return payloads;
  });
}

// filters: { category?, categories?, documentId? }. Every filter given must match (AND).
// Qdrant applies them DURING the search, so we still get up to "limit" results.
async function queryPoints(query, limit, filters = {}) {
  const vector = await embedText(query);
  const hasFilters = Object.keys(filters).length > 0;

  // Qdrant returns the points whose vectors are most similar, best first.
  const { points } = await getQdrantClient().query(getCollectionName(), {
    query: vector,
    limit,
    with_payload: true,
    filter: {
      ...(hasFilters && { must: searchConditions(filters) }),
      // Hide documents that are only partly indexed.
      must_not: [{ key: 'status', match: { value: 'indexing' } }],
    },
  });

  return points;
}

// Search with metadata filters, returning all the metadata of each chunk.
// Values a chunk does not have are null: nothing is made up.
export async function searchChunks(query, limit, filters) {
  try {
    if (Object.keys(filters).length > 0 && (await getQdrantClient().collectionExists(getCollectionName())).exists) {
      await ensurePayloadIndexes();
    }

    return (await queryPoints(query, limit, filters)).map(({ payload, score }) => ({
      id: payload.documentId,
      documentId: payload.documentId,
      documentName: payload.documentName ?? null,
      category: payload.category ?? null,
      fileType: payload.fileType ?? null,
      chunkIndex: payload.chunkIndex ?? null,
      pageNumber: payload.pageNumber ?? null,
      uploadedAt: payload.uploadedAt ?? payload.indexedAt ?? null,
      text: payload.text,
      score,
    }));
  } catch (error) {
    throw toVectorError(error);
  }
}

export async function searchDocuments(query, limit) {
  try {
    return (await queryPoints(query, limit)).map((point) => ({
      id: point.payload.documentId,
      text: point.payload.text,
      category: point.payload.category,
      score: point.score,
      // Only uploaded documents have these.
      ...(point.payload.documentName !== undefined && {
        documentName: point.payload.documentName,
        chunkIndex: point.payload.chunkIndex,
      }),
      ...(point.payload.pageNumber !== undefined && { pageNumber: point.payload.pageNumber }),
    }));
  } catch (error) {
    throw toVectorError(error);
  }
}

export async function checkHealth() {
  try {
    const { exists } = await getQdrantClient().collectionExists(getCollectionName());
    return { status: 'ok', qdrant: 'reachable', collectionExists: exists };
  } catch (error) {
    throw toVectorError(error);
  }
}
