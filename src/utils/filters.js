// Validates the filters of the advanced RAG endpoints.
// Only the fields named here can ever reach Qdrant, so a client cannot
// build its own database query.

import { CATEGORIES, toCategory } from '../config/categories.js';
import { AppError } from '../middleware/error.middleware.js';
import { rejectUnknownFields } from './http.js';

const MAX_ID_LENGTH = 200;

// Returns only the filters that were actually given, e.g. { category: 'HR' }.
// null, "" and a missing field all mean "do not filter".
export function readFilters(value) {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new AppError(400, 'Field "filters" must be an object');
  }
  rejectUnknownFields(value, ['category', 'categories', 'documentId']);

  const filters = {};
  const { category, documentId } = value;

  const list = value.categories ?? [];
  if (!Array.isArray(list)) throw new AppError(400, 'Field "filters.categories" must be an array');

  const single = category === undefined || category === null || category === '' ? [] : [category];
  const chosen = new Set(
    [...single, ...list].map((item) => {
      const known = typeof item === 'string' ? toCategory(item) : null;
      if (!known) {
        const field = single.includes(item) ? 'filters.category' : 'filters.categories';
        throw new AppError(400, `Field "${field}" must be one of: ${CATEGORIES.join(', ')}`);
      }
      return known;
    })
  );

  // One category is reported as "category", several as "categories".
  if (chosen.size === 1) filters.category = [...chosen][0];
  if (chosen.size > 1) filters.categories = [...chosen];

  if (documentId !== undefined && documentId !== null && documentId !== '') {
    // Uploads have UUIDs, but entries added with /api/vectors/index have any ID.
    if (typeof documentId !== 'string' || documentId.length > MAX_ID_LENGTH) {
      throw new AppError(400, 'Field "filters.documentId" must be a document ID');
    }
    filters.documentId = documentId;
  }

  return filters;
}
