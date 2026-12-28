import { useState } from 'react';
import { ScanSearch } from 'lucide-react';
import { useDocuments } from '../../context/DocumentsContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { searchMultiQuery } from '../../services/searchService.js';
import { documentLabel } from '../../utils/format.js';
import { Badge, Button, EmptyState, ErrorState, SkeletonList } from '../common/ui.jsx';
import ChunkCard from './ChunkCard.jsx';
import ClassificationSummary from './ClassificationSummary.jsx';
import ModeSelector from './ModeSelector.jsx';
import RetrievalFilters, { NO_FILTERS, describeFilters } from './RetrievalFilters.jsx';

const STATUS_NOTE = {
  unavailable: 'Groq was unavailable.',
  invalid: 'The model reply was unusable.',
  disabled: 'Multi-query is turned off.',
};

function Queries({ data }) {
  return (
    <section className="card space-y-3 p-4 text-sm">
      <div>
        <h3 className="text-xs font-medium text-slate-500 uppercase">Original question</h3>
        <p className="break-words">{data.originalQuery}</p>
      </div>
      <div>
        <h3 className="text-xs font-medium text-slate-500 uppercase">Rewritten question</h3>
        <p className="break-words">{data.rewrittenQuery}</p>
        <p className="text-xs text-slate-500">
          {data.rewrittenQuery === data.originalQuery && 'Unchanged. '}
          {data.rewrite.reason}
        </p>
      </div>
      <div>
        <h3 className="text-xs font-medium text-slate-500 uppercase">Alternative queries</h3>
        {data.generatedQueries.length ? (
          <ol className="list-decimal pl-5">{data.generatedQueries.map((q) => <li key={q}>{q}</li>)}</ol>
        ) : (
          <p className="text-slate-500">None. {STATUS_NOTE[data.generationStatus]}</p>
        )}
      </div>
    </section>
  );
}

export default function MultiQueryInspector() {
  const { documents } = useDocuments();
  const { settings, setSettings } = useSettings();
  const [question, setQuestion] = useState('');
  const [previous, setPrevious] = useState('');
  const [mode, setMode] = useState('automatic');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [run, setRun] = useState({ data: null, error: null, loading: false });

  async function submit(event) {
    event?.preventDefault();
    const text = question.trim();
    if (!text || run.loading) return;
    setRun({ data: null, error: null, loading: true });
    try {
      const history = previous.trim() ? [{ role: 'user', content: previous.trim() }] : [];
      const data = await searchMultiQuery({ question: text, history, mode, filters, multiQuery: settings.multiQuery });
      setRun({ data, error: null, loading: false });
    } catch (error) {
      setRun({ data: null, error, loading: false });
    }
  }

  const { data, error, loading } = run;

  return (
    <>
      <form onSubmit={submit} className="card mb-6 space-y-3 p-4">
        <label className="block">
          <span className="label">Previous question (optional, to test follow-ups)</span>
          <input className="input" value={previous} maxLength={2000} onChange={(e) => setPrevious(e.target.value)} placeholder="e.g. How many annual leave days are provided?" />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-60 flex-1">
            <span className="label">Question</span>
            <input className="input" value={question} maxLength={1000} onChange={(e) => setQuestion(e.target.value)} placeholder="e.g. What about sick leave?" />
          </label>
          <Button type="submit" icon={ScanSearch} loading={loading} disabled={!question.trim()} className="py-2.5">Run pipeline</Button>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <ModeSelector value={mode} onChange={setMode} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-indigo-600" checked={settings.multiQuery} onChange={(e) => setSettings((s) => ({ ...s, multiQuery: e.target.checked }))} />
            Multi-query retrieval
          </label>
        </div>
        {mode === 'manual' && <div className="flex flex-wrap items-end gap-3"><RetrievalFilters value={filters} onChange={setFilters} /></div>}
      </form>

      {loading && <div className="card"><SkeletonList rows={5} /></div>}
      {error && <ErrorState error={error} onRetry={error.status === 404 ? undefined : submit} />}
      {!loading && !error && !data && <div className="card"><EmptyState icon={ScanSearch} title="Nothing retrieved yet" /></div>}

      {data && (
        <div className="space-y-4">
          <Queries data={data} />
          <ClassificationSummary classification={data.classification} />
          <p className="text-sm text-slate-600">Active filters: <strong>{describeFilters(data.appliedFilters, documents)}</strong></p>

          <section className="card p-4">
            <h2 className="mb-2 font-semibold">Results for each query</h2>
            {data.queryResults.map((list) => (
              <details key={list.query} className="border-t border-slate-100 py-2 text-sm">
                <summary className="break-words">{list.query} <span className="text-slate-400">({list.results.length})</span></summary>
                <ol className="mt-1 list-decimal pl-6 text-xs text-slate-600">
                  {list.results.map((c) => (
                    <li key={`${c.documentId}-${c.chunkIndex}`}>
                      {documentLabel(c)}
                      {c.chunkIndex !== null && `, chunk ${c.chunkIndex + 1}`} · score {c.score.toFixed(3)}
                    </li>
                  ))}
                </ol>
              </details>
            ))}
          </section>

          <p className="text-sm text-slate-600">
            {data.deduplicatedResults.length} unique chunk(s); <strong>{data.duplicatesRemoved} duplicate(s) removed</strong>.
          </p>

          <h2 className="font-semibold">Final ranking (Reciprocal Rank Fusion, k = {data.settings.rrfK})</h2>
          {data.rankedResults.length === 0 ? (
            <div className="card"><EmptyState title="No chunks retrieved">Nothing matches these filters.</EmptyState></div>
          ) : (
            <ol className="space-y-3">
              {data.rankedResults.map((chunk, i) => (
                <ChunkCard key={`${chunk.documentId}-${chunk.chunkIndex}`} chunk={chunk} inspect>
                  <Badge tone="indigo">Rank {i + 1} · RRF {chunk.rrfScore.toFixed(4)}</Badge>
                  <Badge>Found by {chunk.matchedQueries.length} of {data.searchedQueries.length} queries</Badge>
                  <Badge tone={chunk.usedInAsk ? 'green' : 'amber'}>{chunk.usedInAsk ? 'Would be sent to the model' : 'Not sent'}</Badge>
                </ChunkCard>
              ))}
            </ol>
          )}
        </div>
      )}
    </>
  );
}
