// Dense, sparse and fused results for one question, side by side.
import { useState } from 'react';
import { ScanSearch } from 'lucide-react';
import { useDocuments } from '../../context/DocumentsContext.jsx';
import { searchHybrid } from '../../services/searchService.js';
import { Badge, Button, EmptyState, ErrorState, SkeletonList } from '../common/ui.jsx';
import ChunkCard from './ChunkCard.jsx';
import ClassificationSummary from './ClassificationSummary.jsx';
import ModeSelector from './ModeSelector.jsx';
import RetrievalFilters, { NO_FILTERS, describeFilters } from './RetrievalFilters.jsx';

function Column({ title, hint, results, fused }) {
  return (
    <section className="min-w-0">
      <h2 className="font-semibold">{title}</h2>
      <p className="mb-3 text-xs text-slate-500">{hint} · {results.length} chunk(s)</p>
      {results.length === 0 ? (
        <div className="card"><EmptyState title="No results" /></div>
      ) : (
        <ol className="space-y-3">
          {results.map((chunk, i) => (
            <ChunkCard key={chunk.pointId} chunk={chunk} inspect>
              <Badge>Rank {i + 1}</Badge>
              {fused && <Badge>Dense rank {chunk.denseRank ?? '—'} · Keyword rank {chunk.sparseRank ?? '—'}</Badge>}
              {fused && <Badge tone={chunk.usedInAsk ? 'green' : 'amber'}>{chunk.usedInAsk ? 'Would be sent to the model' : 'Not sent'}</Badge>}
            </ChunkCard>
          ))}
        </ol>
      )}
    </section>
  );
}

export default function HybridComparison() {
  const { documents } = useDocuments();
  const [question, setQuestion] = useState('');
  const [mode, setMode] = useState('all');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [run, setRun] = useState({ data: null, error: null, loading: false });

  async function submit(event) {
    event?.preventDefault();
    const text = question.trim();
    if (!text || run.loading) return;
    setRun({ data: null, error: null, loading: true });
    try {
      setRun({ data: await searchHybrid({ question: text, mode, filters }), error: null, loading: false });
    } catch (error) {
      setRun({ data: null, error, loading: false });
    }
  }

  const { data, error, loading } = run;

  return (
    <>
      <form onSubmit={submit} className="card mb-6 space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-60 flex-1">
            <span className="label">Question or keywords</span>
            <input className="input" value={question} maxLength={1000} onChange={(e) => setQuestion(e.target.value)} placeholder="e.g. password 14 characters" />
          </label>
          <Button type="submit" icon={ScanSearch} loading={loading} disabled={!question.trim()} className="py-2.5">Compare</Button>
        </div>
        <ModeSelector value={mode} onChange={setMode} />
        {mode === 'manual' && <div className="flex flex-wrap items-end gap-3"><RetrievalFilters value={filters} onChange={setFilters} /></div>}
      </form>

      {loading && <div className="card"><SkeletonList rows={5} /></div>}
      {error && <ErrorState error={error} onRetry={error.status === 404 ? undefined : submit} />}
      {!loading && !error && !data && <div className="card"><EmptyState icon={ScanSearch} title="Nothing retrieved yet" /></div>}

      {data && (
        <div className="space-y-4">
          {data.warning && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{data.warning}</p>}
          <ClassificationSummary classification={data.classification} />
          <p className="text-sm text-slate-600">
            Active filters: <strong>{describeFilters(data.appliedFilters, documents)}</strong> · Keyword index: {data.sparseCoverage.withSparse}/{data.sparseCoverage.total} chunks
          </p>
          <div className="grid gap-4 xl:grid-cols-3">
            <Column title="Dense" hint="By meaning" results={data.denseResults} />
            <Column title="Sparse" hint="By keywords (BM25)" results={data.sparseResults} />
            <Column title="Fused" hint={data.fusion ? `Combined with ${data.fusion.toUpperCase()}` : 'Vector search only'} results={data.fusedResults} fused />
          </div>
        </div>
      )}
    </>
  );
}
