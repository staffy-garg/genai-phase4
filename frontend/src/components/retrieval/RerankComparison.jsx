// Before and after reranking: candidates, reranked order, and the final context.
import { useState } from 'react';
import { ArrowDownUp } from 'lucide-react';
import { useDocuments } from '../../context/DocumentsContext.jsx';
import { searchReranked } from '../../services/searchService.js';
import { Badge, Button, EmptyState, ErrorState, SkeletonList } from '../common/ui.jsx';
import ChunkCard from './ChunkCard.jsx';
import ClassificationSummary from './ClassificationSummary.jsx';
import ModeSelector from './ModeSelector.jsx';
import RetrievalFilters, { NO_FILTERS, describeFilters } from './RetrievalFilters.jsx';

function Column({ title, hint, results, ranks }) {
  return (
    <section className="min-w-0">
      <h2 className="font-semibold">{title}</h2>
      <p className="mb-3 text-xs text-slate-500">{hint} · {results.length} chunk(s)</p>
      {results.length === 0 ? (
        <div className="card"><EmptyState title="No results" /></div>
      ) : (
        <ol className="space-y-3">
          {results.map((chunk) => (
            <ChunkCard key={chunk.pointId} chunk={chunk} inspect>
              {ranks(chunk)}
            </ChunkCard>
          ))}
        </ol>
      )}
    </section>
  );
}

export default function RerankComparison() {
  const { documents } = useDocuments();
  const [question, setQuestion] = useState('');
  const [mode, setMode] = useState('all');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [rerank, setRerank] = useState(true);
  const [run, setRun] = useState({ data: null, error: null, loading: false });

  async function submit(event) {
    event?.preventDefault();
    const text = question.trim();
    if (!text || run.loading) return;
    setRun({ data: null, error: null, loading: true });
    try {
      setRun({ data: await searchReranked({ question: text, mode, filters, rerank }), error: null, loading: false });
    } catch (error) {
      setRun({ data: null, error, loading: false });
    }
  }

  const { data, error, loading } = run;
  const after = new Map(data?.rerankedCandidates.map((c) => [c.pointId, c.rerankRank]));
  const used = new Set(data?.finalChunks.map((c) => c.pointId));

  return (
    <>
      <form onSubmit={submit} className="card mb-6 space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-60 flex-1">
            <span className="label">Question</span>
            <input className="input" value={question} maxLength={1000} onChange={(e) => setQuestion(e.target.value)} placeholder="e.g. How long must a password be?" />
          </label>
          <Button type="submit" icon={ArrowDownUp} loading={loading} disabled={!question.trim()} className="py-2.5">Rerank</Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ModeSelector value={mode} onChange={setMode} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-indigo-600" checked={rerank} onChange={(e) => setRerank(e.target.checked)} />
            Reranking
          </label>
        </div>
        {mode === 'manual' && <div className="flex flex-wrap items-end gap-3"><RetrievalFilters value={filters} onChange={setFilters} /></div>}
      </form>

      {loading && <div className="card"><SkeletonList rows={5} /></div>}
      {error && <ErrorState error={error} onRetry={error.status === 404 ? undefined : submit} />}
      {!loading && !error && !data && <div className="card"><EmptyState icon={ArrowDownUp} title="Nothing retrieved yet" /></div>}

      {data && (
        <div className="space-y-4">
          {data.warning && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{data.warning}</p>}
          {data.reranking.reason && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{data.reranking.reason}</p>}
          <ClassificationSummary classification={data.classification} />
          <p className="text-sm text-slate-600">
            Active filters: <strong>{describeFilters(data.appliedFilters, documents)}</strong> · Retrieval {data.timings.retrievalMs} ms · Reranking {data.timings.rerankMs} ms
          </p>
          <p className="text-xs text-slate-500">
            Model {data.reranking.model}. Its score is not a similarity: higher is more relevant, and it can be negative.
          </p>
          <div className="grid gap-4 xl:grid-cols-3">
            <Column
              title="1. Hybrid search" hint="Initial order" results={data.initialCandidates}
              ranks={(c) => (
                <>
                  <Badge>Rank {c.initialRank}{after.has(c.pointId) && ` → ${after.get(c.pointId)}`}</Badge>
                  {!c.usedInAsk && <Badge tone="amber">Below relevance threshold</Badge>}
                </>
              )}
            />
            <Column
              title="2. Reranked" hint="Ordered by the cross-encoder" results={data.rerankedCandidates}
              ranks={(c) => (
                <>
                  <Badge>Before {c.initialRank} · After {c.rerankRank}</Badge>
                  <Badge tone={used.has(c.pointId) ? 'green' : 'amber'}>{used.has(c.pointId) ? 'In final context' : 'Cut'}</Badge>
                </>
              )}
            />
            <Column
              title="3. Final context" hint="What Groq would receive" results={data.finalChunks}
              ranks={(c) => <Badge>Before {c.initialRank}{c.rerankRank && ` · After ${c.rerankRank}`}</Badge>}
            />
          </div>
        </div>
      )}
    </>
  );
}
