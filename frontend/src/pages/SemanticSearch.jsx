import { useState } from 'react';
import { Search } from 'lucide-react';
import { Button, EmptyState, ErrorState, PageHeader, SkeletonList } from '../components/common/ui.jsx';
import ChunkCard from '../components/retrieval/ChunkCard.jsx';
import ClassificationSummary from '../components/retrieval/ClassificationSummary.jsx';
import StrategySelector from '../components/retrieval/StrategySelector.jsx';
import ModeSelector from '../components/retrieval/ModeSelector.jsx';
import RetrievalFilters, { NO_FILTERS, describeFilters } from '../components/retrieval/RetrievalFilters.jsx';
import { useDocuments } from '../context/DocumentsContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { searchChunks, searchHybrid } from '../services/searchService.js';

const LIMITS = [3, 5, 10];

// Gives hybrid results the same shape as vector results.
async function hybrid(options) {
  const data = await searchHybrid(options);
  return { ...data, question: data.originalQuery, results: data.fusedResults, count: data.fusedResults.length };
}

export default function SemanticSearch() {
  const { settings } = useSettings();
  const { documents } = useDocuments();
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [mode, setMode] = useState('automatic');
  const [limit, setLimit] = useState(LIMITS.includes(settings.resultLimit) ? settings.resultLimit : 3);
  const [search, setSearch] = useState({ data: null, error: null, loading: false });

  async function submit(event) {
    event?.preventDefault();
    const question = query.trim();
    if (!question || search.loading) return;
    setSearch({ data: null, error: null, loading: true });
    try {
      setSearch({ data: await (settings.strategy === 'hybrid' ? hybrid : searchChunks)({ question, filters, limit, mode }), error: null, loading: false });
    } catch (error) {
      setSearch({ data: null, error, loading: false });
    }
  }

  const { data, error, loading } = search;
  const applied = data && describeFilters(data.appliedFilters, documents);

  // Start manual mode from what was detected, for the user to adjust.
  function override(categories) {
    setFilters({ ...NO_FILTERS, categories });
    setMode('manual');
  }

  return (
    <>
      <PageHeader title="Semantic Search" description="Find passages by meaning, not just matching words. In Automatic mode, the language model only picks the categories to search." />

      <form onSubmit={submit} className="card mb-6 space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-60 flex-1">
            <span className="label">Question or phrase</span>
            <input className="input" value={query} maxLength={1000} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. time off for new parents" />
          </label>
          <Button type="submit" icon={Search} loading={loading} disabled={!query.trim()} className="py-2.5">Search</Button>
        </div>
        <div className="flex flex-wrap gap-3">
          <StrategySelector />
          <ModeSelector value={mode} onChange={setMode} />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {mode === 'manual' && <RetrievalFilters value={filters} onChange={setFilters} />}
          <label>
            <span className="label">Results</span>
            <select className="input" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
              {LIMITS.map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
        </div>
        <p className="text-xs text-slate-500">
          {mode === 'automatic' && 'Categories are detected from your question when you press Search.'}
          {mode === 'manual' && 'Filters apply when you press Search.'}
          {mode === 'all' && 'No filters: every indexed document is searched.'}
        </p>
      </form>

      {loading && <div className="card"><SkeletonList /></div>}
      {error && <ErrorState error={error} onRetry={error.status === 404 ? undefined : submit} />}
      {!loading && !error && !data && <div className="card"><EmptyState icon={Search} title="Search your indexed documents" /></div>}
      {data?.classification && (
        <div className="mb-4">
          <ClassificationSummary classification={data.classification} onOverride={override} />
        </div>
      )}
      {data?.warning && <p role="status" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{data.warning}</p>}
      {data?.count === 0 && (
        <div className="card">
          <EmptyState icon={Search} title="No results">
            Nothing matches these filters ({applied}). Documents without a category never match a category filter.
          </EmptyState>
        </div>
      )}

      {data?.count > 0 && (
        <>
          <p className="mb-3 text-sm text-slate-500">
            {data.count} passage(s) for “{data.question}” · Filters used: <strong>{applied}</strong>. A higher score ranks higher.
          </p>
          <ol className="space-y-3">
            {data.results.map((chunk) => <ChunkCard key={`${chunk.documentId}-${chunk.chunkIndex}`} chunk={chunk} />)}
          </ol>
        </>
      )}
    </>
  );
}
