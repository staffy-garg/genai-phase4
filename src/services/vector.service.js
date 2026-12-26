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

export async function searchDocuments(query, limit) {
  try {
    const vector = await embedText(query);

    // Qdrant returns the points whose vectors are most similar, best first.
    const { points } = await getQdrantClient().query(getCollectionName(), {
      query: vector,
      limit,
      with_payload: true,
    });

    return points.map((point) => ({
      id: point.payload.documentId,
      text: point.payload.text,
      category: point.payload.category,
      score: point.score,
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
