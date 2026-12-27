import { Link } from 'react-router-dom';
import { documentLabel } from '../../utils/format.js';
import { Badge } from '../common/ui.jsx';

// One retrieved chunk. Missing values are left out, never filled in.
export default function ChunkCard({ chunk, children, inspect = false }) {
  const { text, ...metadata } = chunk;
  return (
    <li className="card fade-in p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Link to={`/documents/${encodeURIComponent(chunk.documentId)}`} className="mr-auto font-medium break-all text-indigo-700 hover:underline">
          {documentLabel(chunk)}
        </Link>
        <Badge>{chunk.category ?? 'No category'}</Badge>
        {chunk.pageNumber !== null && <Badge>Page {chunk.pageNumber}</Badge>}
        {chunk.chunkIndex !== null && <Badge>Chunk {chunk.chunkIndex + 1}</Badge>}
        <Badge tone="indigo">Score {chunk.score.toFixed(3)}</Badge>
      </div>
      <p className="text-sm break-words whitespace-pre-wrap text-slate-700">{text}</p>
      {children && <div className="mt-2 flex flex-wrap gap-2">{children}</div>}
      {inspect && (
        <details className="mt-3 text-xs text-slate-500">
          <summary>Raw metadata</summary>
          <pre className="mt-1 overflow-x-auto rounded-lg bg-slate-100 p-2">{JSON.stringify(metadata, null, 2)}</pre>
        </details>
      )}
    </li>
  );
}
