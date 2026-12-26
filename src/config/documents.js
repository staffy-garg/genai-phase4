// Settings for document ingestion. All can be changed in .env.

import { AppError } from '../middleware/error.middleware.js';
import { readNumber } from './llm.js';

const whole = (name, fallback, min, max) => readNumber(name, fallback, { min, max, integer: true });

export function getMaxUploadMb() {
  return whole('MAX_UPLOAD_MB', 10, 1, 100);
}

export function getChunkSettings() {
  // Sizes are in CHARACTERS, not tokens.
  const size = whole('CHUNK_SIZE', 500, 100, 4000);
  const overlap = whole('CHUNK_OVERLAP', 100, 0, 2000);

  // More than half would make each chunk mostly a copy of the one before it.
  if (overlap > size / 2) {
    console.error('Invalid environment variable: CHUNK_OVERLAP must be at most half of CHUNK_SIZE');
    throw new AppError(503, 'Document processing is not configured correctly', { expose: true });
  }

  return { size, overlap };
}

export function getBatchSize() {
  return whole('EMBEDDING_BATCH_SIZE', 16, 1, 128);
}

export const MAX_CHUNKS_PER_DOCUMENT = 2000;
export const MAX_PDF_PAGES = 500;
// A DOCX is a zip file: a small upload could unpack into something enormous.
export const MAX_DOCX_UNPACKED_BYTES = 100 * 1024 * 1024;
