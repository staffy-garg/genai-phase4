// Turns text into an embedding (a list of numbers) using a model on this machine.

import { pipeline } from '@huggingface/transformers';
import { VECTOR_SIZE } from '../config/qdrant.js';
import { AppError } from '../middleware/error.middleware.js';

export const EMBEDDING_MODEL = 'onnx-community/all-MiniLM-L6-v2-ONNX';

// The first call downloads the model, then keeps a copy on disk.
let loadExtractor = () => pipeline('feature-extraction', EMBEDDING_MODEL, { dtype: 'fp32' });

// The PROMISE is stored, so requests arriving while the model loads share one load.
let extractorPromise;
let status = 'not_loaded'; // 'loading', 'ready' or 'failed'

export function getEmbeddingStatus() {
  return status;
}

// Lets the automated tests use a fake model instead of downloading the real one.
export function setExtractorLoader(loader) {
  loadExtractor = loader;
  extractorPromise = undefined;
  status = 'not_loaded';
}

async function getExtractor() {
  if (!extractorPromise) {
    status = 'loading';
    extractorPromise = loadExtractor();
  }

  try {
    const extractor = await extractorPromise;
    status = 'ready';
    return extractor;
  } catch (error) {
    extractorPromise = undefined; // try again on the next request
    status = 'failed';
    console.error(`Embedding model failed to load: ${error.message}`);
    throw new AppError(503, 'The embedding model is not available', { expose: true });
  }
}

// Returns an array of 384 numbers that represents the meaning of the text.
export async function embedText(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    throw new AppError(400, 'Text to embed must be a non-empty string');
  }

  const extractor = await getExtractor();

  let vector;
  try {
    // pooling: average the token vectors into one. normalize: make its length 1.
    const output = await extractor(text, { pooling: 'mean', normalize: true });
    vector = Array.from(output.data); // Float32Array -> ordinary array
  } catch (error) {
    console.error(`Embedding failed: ${error.message}`);
    throw new AppError(500, 'Could not create an embedding', { expose: true });
  }

  if (vector.length !== VECTOR_SIZE || !vector.every(Number.isFinite)) {
    console.error(`Unexpected embedding: ${vector.length} values, expected ${VECTOR_SIZE}`);
    throw new AppError(500, 'The embedding model returned an unexpected result', { expose: true });
  }

  return vector;
}
