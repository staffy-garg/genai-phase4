// HTTP handling for indexing and searching documents.

import { AppError } from '../middleware/error.middleware.js';
import { checkHealth, indexDocuments, searchDocuments } from '../services/vector.service.js';
import { getLimitedString, sendSuccess } from '../utils/http.js';

const MAX_DOCUMENTS = 50;
const MAX_ID_LENGTH = 200;
// The model only reads the first few hundred tokens, so keep documents short.
const MAX_TEXT_LENGTH = 1000;
const MAX_CATEGORY_LENGTH = 100;
const MAX_QUERY_LENGTH = 1000;
const DEFAULT_LIMIT = 3;
const MAX_LIMIT = 20;

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function rejectUnknownFields(object, allowed) {
  const unknown = Object.keys(object).filter((field) => !allowed.includes(field));
  if (unknown.length > 0) {
    throw new AppError(400, `Unsupported field(s): ${unknown.join(', ')}. Allowed: ${allowed.join(', ')}`);
  }
}

function readDocument(document, index) {
  try {
    if (!isObject(document)) throw new AppError(400, 'Each document must be an object');
    rejectUnknownFields(document, ['id', 'text', 'category']);

    return {
      id: getLimitedString(document, 'id', MAX_ID_LENGTH),
      text: getLimitedString(document, 'text', MAX_TEXT_LENGTH),
      category:
        document.category === undefined
          ? null
          : getLimitedString(document, 'category', MAX_CATEGORY_LENGTH),
    };
  } catch (error) {
    // Say which document was wrong.
    if (!(error instanceof AppError)) throw error;
    throw new AppError(error.statusCode, `documents[${index}]: ${error.message}`);
  }
}

export async function postIndex(req, res) {
  const { documents } = isObject(req.body) ? req.body : {};

  if (!Array.isArray(documents) || documents.length === 0 || documents.length > MAX_DOCUMENTS) {
    throw new AppError(400, `Field "documents" must be an array of 1 to ${MAX_DOCUMENTS} documents`);
  }
  rejectUnknownFields(req.body, ['documents']);

  // Validate everything before doing any work. A Map keeps one entry per ID,
  // so when an ID is repeated the last one wins (the same as upsert).
  const unique = new Map(documents.map(readDocument).map((document) => [document.id, document]));

  const ids = await indexDocuments([...unique.values()]);

  sendSuccess(res, { indexed: ids.length, ids });
}

export async function postSearch(req, res) {
  const query = getLimitedString(req.body, 'query', MAX_QUERY_LENGTH);
  rejectUnknownFields(req.body, ['query', 'limit']);

  const { limit = DEFAULT_LIMIT } = req.body;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new AppError(400, `Field "limit" must be a whole number from 1 to ${MAX_LIMIT}`);
  }

  const results = await searchDocuments(query, limit);

  sendSuccess(res, { query, count: results.length, results });
}

export async function getVectorHealth(req, res) {
  sendSuccess(res, await checkHealth());
}
