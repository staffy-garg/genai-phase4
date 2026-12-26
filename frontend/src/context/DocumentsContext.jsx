// The document list and the upload queue. Living above the router means an
// upload keeps its progress while you move between pages.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import * as documentService from '../services/documentService.js';
import { newId } from '../utils/storage.js';

const DocumentsContext = createContext(null);
export const useDocuments = () => useContext(DocumentsContext);

function checkFile(file) {
  const dot = file.name.lastIndexOf('.');
  const extension = dot === -1 ? '' : file.name.slice(dot).toLowerCase();
  if (!documentService.SUPPORTED_EXTENSIONS.includes(extension)) return 'Only PDF, DOCX and TXT files are supported.';
  if (file.size === 0) return 'The file is empty.';
  return null;
}

export function DocumentsProvider({ children }) {
  const [state, setState] = useState({ documents: null, error: null, loading: true });
  const [uploads, setUploads] = useState([]);
  const queue = useRef(Promise.resolve()); // uploads run one at a time

  const refresh = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      setState({ documents: await documentService.listDocuments(), error: null, loading: false });
    } catch (error) {
      setState({ documents: null, error, loading: false });
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Keep checking while the server is still indexing something.
  useEffect(() => {
    if (!state.documents?.some((d) => d.status === 'indexing')) return;
    const timer = setTimeout(refresh, 4000);
    return () => clearTimeout(timer);
  }, [state.documents, refresh]);

  const update = (id, changes) =>
    setUploads((list) => list.map((u) => (u.id === id ? { ...u, ...changes } : u)));

  const addFiles = useCallback(
    (files, category) => {
      for (const file of files) {
        const id = newId();
        const problem = checkFile(file);
        const item = { id, name: file.name, size: file.size, progress: 0, stage: problem ? 'failed' : 'queued', error: problem };
        setUploads((list) => [item, ...list]);
        if (problem) continue;

        queue.current = queue.current.then(async () => {
          update(id, { stage: 'uploading' });
          try {
            const record = await documentService.uploadDocument(file, category, (progress) =>
              update(id, { progress, stage: progress >= 100 ? 'processing' : 'uploading' })
            );
            update(id, { stage: 'completed', record });
          } catch (error) {
            update(id, { stage: 'failed', error: error.message });
          }
          await refresh();
        });
      }
    },
    [refresh]
  );

  const remove = useCallback(
    async (documentId) => {
      const result = await documentService.deleteDocument(documentId);
      await refresh();
      return result;
    },
    [refresh]
  );

  const clearFinished = () =>
    setUploads((list) => list.filter((u) => !['completed', 'failed'].includes(u.stage)));

  return (
    <DocumentsContext value={{ ...state, refresh, remove, uploads, addFiles, clearFinished }}>
      {children}
    </DocumentsContext>
  );
}
