import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { documentLabel } from '../../utils/format.js';
import ClassificationSummary from '../retrieval/ClassificationSummary.jsx';
import { formatScore, scoreList } from '../retrieval/Scores.jsx';
import { describeFilters } from '../retrieval/RetrievalFilters.jsx';
import CopyButton from '../common/CopyButton.jsx';
import Markdown from '../common/Markdown.jsx';
import { Button } from '../common/ui.jsx';

// Shows only what the server returned.
function Chunks({ title, chunks }) {
  return (
    <details className="group mt-3 rounded-xl border border-slate-200 bg-slate-50">
      <summary className="flex list-none items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600">
        <ChevronRight size={14} className="transition-transform group-open:rotate-90" />
        {title} ({chunks.length})
      </summary>
      <ul className="space-y-2 px-3 pb-3">
        {chunks.map((s, i) => (
          <li key={`${s.id}-${s.chunkIndex ?? i}`} className="rounded-lg bg-white p-3 text-xs shadow-sm">
            <div className="flex flex-wrap items-center gap-x-2 font-medium text-slate-700">
              <Link to={`/documents/${encodeURIComponent(s.id)}`} className="text-indigo-700 hover:underline">{documentLabel(s)}</Link>
              {s.category && <span>· {s.category}</span>}
              {s.pageNumber != null && <span>· Page {s.pageNumber}</span>}
              {s.chunkIndex != null && <span>· Chunk {s.chunkIndex + 1}</span>}
              {scoreList(s).map(([label, value]) => (
                <span key={label} className="text-slate-400">· {label} {formatScore(value)}</span>
              ))}
              {s.usedInAsk === false && <span className="text-amber-700">· Not sent to the model</span>}
            </div>
            <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap text-slate-600">{s.text}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function Message({ message, onRetry, documents, onOverride }) {
  if (message.role === 'user') {
    return (
      <div className="fade-in flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-indigo-600 px-4 py-2.5 text-sm whitespace-pre-wrap break-words text-white">
          {message.content}
        </div>
      </div>
    );
  }

  const { content, status, error, note, sources, metadata, chunks, appliedFilters, classification, queries, warning } = message;
  return (
    <div className="fade-in flex">
      <div className="max-w-[92%] min-w-0 rounded-2xl rounded-bl-md border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm">
        {classification && (
          <div className="mb-2">
            <ClassificationSummary classification={classification} onOverride={onOverride} />
          </div>
        )}
        {appliedFilters && <p className="mb-2 text-xs break-words text-slate-400">Searched: {describeFilters(appliedFilters, documents)}</p>}
        {queries && (queries.rewritten !== queries.original || queries.generated.length > 0) && (
          <details className="mb-2 text-xs text-slate-500">
            <summary>Search queries ({1 + queries.generated.length})</summary>
            <ul className="mt-1 list-disc pl-5 break-words">
              <li>{queries.rewritten}{queries.rewritten !== queries.original && ' (rewritten)'}</li>
              {queries.generated.map((q) => <li key={q}>{q}</li>)}
            </ul>
          </details>
        )}
        {warning && <p className="mb-2 text-xs text-amber-700">{warning}</p>}
        {content && <Markdown text={content} />}
        {status === 'streaming' && !content && (
          <span className="flex gap-1 py-1.5" aria-label="Waiting for the reply">
            {[0, 150, 300].map((delay) => (
              <span key={delay} className="size-2 animate-bounce rounded-full bg-indigo-400" style={{ animationDelay: `${delay}ms` }} />
            ))}
          </span>
        )}
        {status === 'stopped' && <p className="mt-2 text-xs text-amber-700">Stopped. This reply is not part of the conversation memory.</p>}
        {status === 'error' && (
          <div role="alert" className="text-red-700">
            <p className="mb-2">{error}</p>
            {onRetry && <Button variant="secondary" onClick={onRetry}>Retry</Button>}
          </div>
        )}
        {note && <p className="mt-2 text-xs text-amber-700">{note}</p>}
        {sources?.length > 0 && (
          <Chunks title={metadata?.sourcesCited ? 'Sources' : 'Sent to the model, not cited'} chunks={sources} />
        )}
        {chunks?.length > 0 && <Chunks title="Retrieved context" chunks={chunks} />}
        {content && status !== 'streaming' && <div className="mt-2 -mb-1 -ml-2"><CopyButton text={content} /></div>}
      </div>
    </div>
  );
}
