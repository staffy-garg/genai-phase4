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

// Query rewriting + multi-query retrieval. No answer is generated.
export async function searchMultiQuery({ question, history, mode, filters, multiQuery }) {
  const data = await request({
    url: '/api/rag/search-multi-query',
    method: 'post',
    data: { ...retrievalRequest({ question, mode, filters }), history, multiQuery },
  });
  if (!Array.isArray(data.rankedResults)) throw new ApiError('The server sent unexpected search results.');
  return data;
}

// Dense + keyword search. No answer is generated.
export async function searchHybrid({ question, mode, filters, limit }) {
  const data = await request({ url: '/api/rag/search-hybrid', method: 'post', data: retrievalRequest({ question, mode, filters, limit }) });
  if (!Array.isArray(data.fusedResults)) throw new ApiError('The server sent unexpected search results.');
  return data;
}

// Hybrid search, then a local cross-encoder reorders the candidates.
export async function searchReranked({ question, mode, filters, rerank }) {
  const data = await request({ url: '/api/rag/search-reranked', method: 'post', data: { ...retrievalRequest({ question, mode, filters }), rerank } });
  if (!Array.isArray(data.finalChunks)) throw new ApiError('The server sent unexpected search results.');
  return data;
}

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
