// The ingestion pipeline and document management.
// Extraction, chunking, embedding and Qdrant each live in their own service.

import { createHash, randomUUID } from 'node:crypto';
import { MAX_CHUNKS_PER_DOCUMENT, getBatchSize, getChunkSettings } from '../config/documents.js';
import { AppError } from '../middleware/error.middleware.js';
import { generateChunks } from './chunking.service.js';
import { embedTexts } from './embedding.service.js';
import { extractDocument } from './extraction.service.js';
import {
  countPoints,
  deletePoints,
  listPayloads,
  markDocumentReady,
  prepareCollection,
  toPointId,
  upsertPoints,
} from './vector.service.js';

// What this server process is working on right now.
const activeHashes = new Set(); // file contents being uploaded
const activeIds = new Set(); // document IDs being indexed

// Turns the chunk payloads stored in Qdrant into one record per document.
function toRecords(payloads) {
  const groups = Map.groupBy(payloads, (payload) => payload.documentId);

  return [...groups].map(([documentId, chunks]) => {
    const first = chunks[0];
    const uploaded = first.uploadedAt !== undefined;
    const complete =
      !uploaded ||
      (chunks.length === first.totalChunks && chunks.every((chunk) => chunk.status === 'ready'));

    let status = 'ready';
    if (!complete) status = activeIds.has(documentId) ? 'indexing' : 'incomplete';

    return {
      documentId,
      documentName: first.documentName ?? null,
      category: first.category ?? null,
      source: uploaded ? 'upload' : 'manual', // manual = added with /api/vectors/index
      fileType: first.fileType ?? null,
      pageCount: first.pageCount ?? null,
      chunkCount: chunks.length,
      status,
      uploadedAt: first.uploadedAt ?? first.indexedAt ?? null,
    };
  });
}

export async function listDocumentRecords() {
  const records = toRecords(await listPayloads());
  return records.sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
}

export async function getDocumentRecord(documentId) {
  const [record] = toRecords(await listPayloads({ documentId }));
  if (!record) throw new AppError(404, 'Document not found');
  return record;
}

// The stored text of one document, in reading order.
export async function getDocumentChunks(documentId) {
  const payloads = await listPayloads({ documentId }, { includeText: true });
  if (payloads.length === 0) throw new AppError(404, 'Document not found');

  return payloads
    .map((payload) => ({
      chunkIndex: payload.chunkIndex ?? 0,
      pageNumber: payload.pageNumber ?? null,
      text: payload.text,
    }))
    .sort((a, b) => a.chunkIndex - b.chunkIndex);
}

export async function deleteDocument(documentId) {
  if (activeIds.has(documentId)) {
    throw new AppError(409, 'This document is still being indexed');
  }

  const chunkCount = await countPoints({ documentId });
  if (chunkCount === 0) throw new AppError(404, 'Document not found');

  await deletePoints({ documentId });
  return chunkCount;
}

// The same file uploaded again is a duplicate, whatever its name.
async function removeDuplicate(contentHash) {
  const [existing] = toRecords(await listPayloads({ contentHash }));
  if (!existing) return;

  if (existing.status === 'ready') {
    throw new AppError(409, `This file is already indexed as document ${existing.documentId}`);
  }
  // Left over from an interrupted upload: clear it and index again.
  await deletePoints({ documentId: existing.documentId });
}

// Embeds and saves a few chunks at a time, so memory use stays small.
async function saveChunks(chunks, shared) {
  const batchSize = getBatchSize();

  for (let start = 0; start < chunks.length; start += batchSize) {
    const batch = chunks.slice(start, start + batchSize);
    const vectors = await embedTexts(batch.map((chunk) => chunk.text));

    await upsertPoints(
      batch.map(({ pageNumber, ...chunk }, i) => ({
        id: toPointId(`${shared.documentId}#chunk-${chunk.chunkIndex}`),
        vector: vectors[i],
        payload: { ...shared, ...chunk, ...(pageNumber !== null && { pageNumber }) },
      }))
    );
  }
}

export async function ingestDocument({ buffer, documentName, category }) {
  const contentHash = createHash('sha256').update(buffer).digest('hex');
  if (activeHashes.has(contentHash)) {
    throw new AppError(409, 'This file is already being indexed');
  }
  activeHashes.add(contentHash);
  const documentId = randomUUID();

  try {
    // 1. Extract text, then 2. split it into chunks.
    const settings = getChunkSettings();
    const { fileType, pageCount, pages } = await extractDocument(buffer, documentName);
    const chunks = generateChunks(pages, settings);

    if (chunks.length > MAX_CHUNKS_PER_DOCUMENT) {
      throw new AppError(422, `The document is too long (maximum ${MAX_CHUNKS_PER_DOCUMENT} chunks)`);
    }

    // Check the database before spending time on embeddings.
    await prepareCollection();
    await removeDuplicate(contentHash);

    // 3. Embed and store. Chunks start as "indexing", which search ignores.
    activeIds.add(documentId);
    const shared = {
      documentId,
      documentName,
      category,
      fileType,
      pageCount,
      contentHash,
      totalChunks: chunks.length,
      uploadedAt: new Date().toISOString(),
      status: 'indexing',
    };

    try {
      await saveChunks(chunks, shared);
      // 4. Every chunk is stored: make the whole document searchable at once.
      await markDocumentReady(documentId);
    } catch (error) {
      // Remove the half-finished document.
      try {
        await deletePoints({ documentId });
      } catch {
        // Qdrant is probably down. The leftovers are hidden from search and
        // appear as "incomplete" in GET /api/documents.
        console.error(`Could not clean up document ${documentId}`);
      }
      throw error;
    }

    return {
      documentId,
      documentName,
      category,
      fileType,
      pageCount,
      chunkCount: chunks.length,
      uploadedAt: shared.uploadedAt,
      status: 'ready',
    };
  } finally {
    activeHashes.delete(contentHash);
    activeIds.delete(documentId);
  }
}
