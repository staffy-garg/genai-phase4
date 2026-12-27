// HTTP handling for document upload and management.

import { CATEGORIES, toCategory } from '../config/categories.js';
import { AppError } from '../middleware/error.middleware.js';
import {
  deleteDocument,
  getDocumentChunks,
  getDocumentRecord,
  ingestDocument,
  listDocumentRecords,
} from '../services/document.service.js';
import { getLimitedString, rejectUnknownFields, sendSuccess } from '../utils/http.js';

// The name is only stored and displayed. Any folder parts are removed.
function cleanName(originalName) {
  const name = originalName.split(/[\\/]/).pop().replace(/[\u0000-\u001F\u007F]/g, '').trim();
  const dot = name.lastIndexOf('.');
  const extension = dot === -1 ? '' : name.slice(dot);

  // Shorten long names without losing the extension.
  return name.length > 200 ? name.slice(0, 200 - extension.length) + extension : name;
}

function readDocumentId(req) {
  const { id } = req.params;
  if (id.length > 200) throw new AppError(400, 'Invalid document ID');
  return id;
}

export async function postUpload(req, res) {
  if (!req.file) throw new AppError(400, 'Field "file" is required');
  if (req.file.size === 0) throw new AppError(400, 'The uploaded file is empty');

  const body = req.body ?? {};
  rejectUnknownFields(body, ['category']);
  // An empty category field in a form means "no category".
  let category = null;
  if (body.category?.trim()) {
    category = toCategory(getLimitedString(body, 'category', 100));
    if (!category) throw new AppError(400, `Field "category" must be one of: ${CATEGORIES.join(', ')}`);
  }

  const record = await ingestDocument({
    buffer: req.file.buffer,
    documentName: cleanName(req.file.originalname),
    category,
  });

  res.status(201).json({ success: true, data: record });
}

export async function getDocuments(req, res) {
  const documents = await listDocumentRecords();
  sendSuccess(res, { count: documents.length, documents });
}

export async function getDocument(req, res) {
  sendSuccess(res, await getDocumentRecord(readDocumentId(req)));
}

export async function getChunks(req, res) {
  const documentId = readDocumentId(req);
  const chunks = await getDocumentChunks(documentId);
  sendSuccess(res, { documentId, count: chunks.length, chunks });
}

export async function removeDocument(req, res) {
  const documentId = readDocumentId(req);
  const deletedChunks = await deleteDocument(documentId);
  sendSuccess(res, { documentId, deletedChunks });
}
