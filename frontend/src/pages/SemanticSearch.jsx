import { useState } from 'react';
import { Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge, Button, EmptyState, ErrorState, PageHeader, SkeletonList } from '../components/common/ui.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { searchDocuments } from '../services/searchService.js';
import { documentLabel } from '../utils/format.js';

export default function SemanticSearch() {
  const { settings } = useSettings();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(settings.resultLimit);
  const [search, setSearch] = useState({ query: null, results: null, error: null, loading: false });

  async function submit(event) {
    event?.preventDefault();
    const q = query.trim();
    if (!q || search.loading) return;
    setSearch({ query: q, results: null, error: null, loading: true });
    try {
      setSearch({ query: q, results: await searchDocuments(q, limit), error: null, loading: false });
    } catch (error) {
      setSearch({ query: q, results: null, error, loading: false });
    }
  }

  return (
    <>
      <PageHeader title="Semantic Search" description="Find passages by meaning, not just matching words. No language model is called." />

      <form onSubmit={submit} className="card mb-6 flex flex-wrap items-end gap-3 p-4">
        <label className="min-w-60 flex-1">
          <span className="label">Query</span>
          <input className="input" value={query} maxLength={1000} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. time off for new parents" />
        </label>
        <label>
          <span className="label">Results</span>
          <select className="input" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
            {[...new Set([3, 5, 10, 20, settings.resultLimit])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
        <Button type="submit" icon={Search} loading={search.loading} disabled={!query.trim()} className="py-2.5">Search</Button>
      </form>

      {search.loading && <div className="card"><SkeletonList /></div>}
      {search.error && <ErrorState error={search.error} onRetry={search.error.status === 404 ? undefined : submit} />}
      {!search.query && <div className="card"><EmptyState icon={Search} title="Search your indexed documents" /></div>}
      {search.results?.length === 0 && <div className="card"><EmptyState icon={Search} title="No results">Nothing is indexed yet.</EmptyState></div>}

      {search.results?.length > 0 && (
        <>
          <p className="mb-3 text-sm text-slate-500">{search.results.length} closest passage(s) for “{search.query}”. A higher score means more similar; low scores may be unrelated.</p>
          <ol className="space-y-3">
            {search.results.map((r, i) => (
              <li key={`${r.id}-${r.chunkIndex ?? i}`} className="card fade-in p-4">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Link to={`/documents/${encodeURIComponent(r.id)}`} className="mr-auto font-medium break-all text-indigo-700 hover:underline">{documentLabel(r)}</Link>
                  {r.pageNumber !== undefined && <Badge>Page {r.pageNumber}</Badge>}
                  {r.chunkIndex !== undefined && <Badge>Chunk {r.chunkIndex + 1}</Badge>}
                  {r.category && <Badge>{r.category}</Badge>}
                  <Badge tone="indigo">Score {r.score.toFixed(3)}</Badge>
                </div>
                <p className="text-sm break-words whitespace-pre-wrap text-slate-700">{r.text}</p>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
}
