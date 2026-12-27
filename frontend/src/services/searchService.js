import { ApiError, request } from './api.js';

// Only filters that are set are sent. An empty object means "search everything".
export const activeFilters = (filters) =>
  Object.fromEntries(Object.entries(filters).filter(([, value]) => value?.length));

// Filters are sent only in manual mode. The server does the rest.
export const retrievalRequest = ({ question, limit, mode, filters }) => ({
  question,
  limit,
  mode,
  filters: mode === 'manual' ? activeFilters(filters) : {},
});

// Retrieval only: no language model is called.
export async function searchChunks({ question, filters, limit, mode = 'manual' }) {
  const data = await request({
    url: '/api/rag/search-advanced',
    method: 'post',
    data: retrievalRequest({ question, limit, mode, filters }),
  });
  if (!Array.isArray(data.results)) throw new ApiError('The server sent unexpected search results.');
  return data;
}
