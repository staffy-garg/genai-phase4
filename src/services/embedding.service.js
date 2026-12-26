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

// Embeds several texts in one model run. Returns one array of 384 numbers each.
export async function embedTexts(texts) {
  if (texts.length === 0 || !texts.every((text) => typeof text === 'string' && text.trim() !== '')) {
    throw new AppError(400, 'Text to embed must be a non-empty string');
  }

  const extractor = await getExtractor();

  let values;
  try {
    // pooling: average the token vectors into one. normalize: make its length 1.
    const output = await extractor(texts, { pooling: 'mean', normalize: true });
    values = Array.from(output.data); // Float32Array -> ordinary array
  } catch (error) {
    console.error(`Embedding failed: ${error.message}`);
    throw new AppError(500, 'Could not create an embedding', { expose: true });
  }

  // The values for all texts arrive in one long list, 384 per text.
  if (values.length !== texts.length * VECTOR_SIZE || !values.every(Number.isFinite)) {
    console.error(`Unexpected embedding: ${values.length} values for ${texts.length} text(s)`);
    throw new AppError(500, 'The embedding model returned an unexpected result', { expose: true });
  }

  return texts.map((_, i) => values.slice(i * VECTOR_SIZE, (i + 1) * VECTOR_SIZE));
}

// Returns an array of 384 numbers that represents the meaning of the text.
export async function embedText(text) {
  const [vector] = await embedTexts([text]);
  return vector;
}
