import { ApiError, checkBody, api, request } from './api.js';

export const SUPPORTED_EXTENSIONS = ['.pdf', '.docx', '.txt'];

export async function listDocuments() {
  const data = await request({ url: '/api/documents' });
  if (!Array.isArray(data.documents)) throw new ApiError('The server sent an unexpected document list.');
  return data.documents;
}

export const getDocument = (id) => request({ url: `/api/documents/${encodeURIComponent(id)}` });

export const getChunks = (id) => request({ url: `/api/documents/${encodeURIComponent(id)}/chunks` });

export const deleteDocument = (id) =>
  request({ url: `/api/documents/${encodeURIComponent(id)}`, method: 'delete' });

// onProgress receives 0-100 while the file is being SENT. The server then works
// on it and replies only when it is indexed.
export async function uploadDocument(file, category, onProgress) {
  const form = new FormData();
  form.append('file', file);
  if (category) form.append('category', category);

  const response = await api.post('/api/documents/upload', form, {
    timeout: 0, // large documents take a while to embed
    onUploadProgress: ({ loaded, total }) => total && onProgress(Math.round((loaded / total) * 100)),
  });
  const { data } = checkBody(response);
  if (!data?.documentId || data.status !== 'ready') {
    throw new ApiError('The server did not confirm that the document was indexed.');
  }
  return data;
}
