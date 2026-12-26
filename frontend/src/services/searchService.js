import { ApiError, request } from './api.js';

export async function searchDocuments(query, limit) {
  const data = await request({ url: '/api/vectors/search', method: 'post', data: { query, limit } });
  if (!Array.isArray(data.results)) throw new ApiError('The server sent unexpected search results.');
  return data.results;
}
