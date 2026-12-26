// Qdrant settings and client.

import { QdrantClient } from '@qdrant/js-client-rest';

export const VECTOR_SIZE = 384; // must match the embedding model
export const DISTANCE = 'Cosine';

let client;

export function getCollectionName() {
  return process.env.QDRANT_COLLECTION?.trim() || 'documents';
}

// Created on first use, so the server still starts when Qdrant is not running.
export function getQdrantClient() {
  client ??= new QdrantClient({
    url: process.env.QDRANT_URL?.trim() || 'http://localhost:6333',
    timeout: 10 * 1000,
    checkCompatibility: false, // the version is pinned in docker-compose.yml
  });

  return client;
}
