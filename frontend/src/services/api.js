// The one Axios client. Every request to the backend goes through this file.

import axios from 'axios';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');

export const api = axios.create({ baseURL: API_BASE_URL, timeout: 90_000 });

// Every failure reaches the UI as this one type, with a readable message.
export class ApiError extends Error {
  constructor(message, { status = null, retryAfter } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export function toApiError(error) {
  if (error instanceof ApiError) return error;
  if (axios.isCancel(error)) return new ApiError('Request cancelled');

  const { response } = error;
  if (!response) {
    const message =
      error.code === 'ECONNABORTED'
        ? 'The server took too long to respond.'
        : `Cannot reach the server at ${API_BASE_URL}. Check that the backend is running.`;
    return new ApiError(message);
  }

  const retryAfter = response.headers?.['retry-after'];
  let message = response.data?.error?.message || `Request failed (HTTP ${response.status})`;
  if (retryAfter) message += ` Try again in ${retryAfter} seconds.`;
  return new ApiError(message, { status: response.status, retryAfter });
}

api.interceptors.response.use(undefined, (error) => Promise.reject(toApiError(error)));

// Checks the backend's { success: true, ... } envelope.
export function checkBody(response) {
  if (response.data?.success !== true) {
    throw new ApiError('The server sent an unexpected response.', { status: response.status });
  }
  return response.data;
}

// Most endpoints put their result in "data".
export async function request(config) {
  const body = checkBody(await api(config));
  if (body.data === undefined) throw new ApiError('The server sent an unexpected response.');
  return body.data;
}
