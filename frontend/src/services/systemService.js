import { ApiError, api, request, toApiError } from './api.js';

export const getHealth = () => request({ url: '/api/health', timeout: 10_000 });
export const getVectorHealth = () => request({ url: '/api/vectors/health', timeout: 15_000 });
export const getAiConfig = () => request({ url: '/api/ai/config' });
export const getModels = () => request({ url: '/api/ai/models' });

// Answers 503 with details when something is degraded, so read the body either way.
export async function getRagHealth() {
  const response = await api.get('/api/rag/health', { timeout: 15_000, validateStatus: () => true });
  if (!response.data?.data?.dependencies) throw toApiError({ response });
  return response.data.data;
}

// For the API Playground: returns whatever the server said, including errors.
export async function sendRaw(method, url, body) {
  const started = performance.now();
  const response = await api({ method, url, data: body, validateStatus: () => true, timeout: 120_000 });
  if (!response) throw new ApiError('No response');
  return { status: response.status, data: response.data, ms: Math.round(performance.now() - started) };
}
