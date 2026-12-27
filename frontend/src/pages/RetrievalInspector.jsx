// Runs retrieval only, so you can see exactly what the model WOULD receive.
import { useState } from 'react';
import { ScanSearch } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorState, PageHeader, SkeletonList } from '../components/common/ui.jsx';
import ChunkCard from '../components/retrieval/ChunkCard.jsx';
import RetrievalFilters, { NO_FILTERS, describeFilters } from '../components/retrieval/RetrievalFilters.jsx';
import { useDocuments } from '../context/DocumentsContext.jsx';
import { activeFilters, searchChunks } from '../services/searchService.js';

const key = (chunk) => `${chunk.documentId}-${chunk.chunkIndex}`;

function Column({ title, subtitle, data, otherKeys, otherLabel }) {
  return (
    <section className="min-w-0">
      <h2 className="font-semibold">{title}</h2>
      <p className="mb-3 text-xs break-words text-slate-500">{subtitle} · {data.count} chunk(s)</p>
      {data.count === 0 ? (
        <div className="card"><EmptyState title="No chunks retrieved">Nothing matches these filters.</EmptyState></div>
      ) : (
        <ol className="space-y-3">
          {data.results.map((chunk) => (
            <ChunkCard key={key(chunk)} chunk={chunk} inspect>
              <Badge tone={chunk.usedInAsk ? 'green' : 'amber'}>
                {chunk.usedInAsk ? 'Would be sent to the model' : `Below minimum score ${data.minScore}`}
              </Badge>
              {otherKeys && <Badge>{otherKeys.has(key(chunk)) ? `Also in ${otherLabel}` : `Not in ${otherLabel}`}</Badge>}
            </ChunkCard>
          ))}
        </ol>
      )}
    </section>
  );
}

export default function RetrievalInspector() {
  const { documents } = useDocuments();
  const [question, setQuestion] = useState('');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [limit, setLimit] = useState(5);
  const [run, setRun] = useState({ filtered: null, unfiltered: null, error: null, loading: false });

  async function submit(event) {
    event?.preventDefault();
    const text = question.trim();
    if (!text || run.loading) return;
    setRun({ filtered: null, unfiltered: null, error: null, loading: true });
    try {
      const filtering = Object.keys(activeFilters(filters)).length > 0;
      const [unfiltered, filtered] = await Promise.all([
        searchChunks({ question: text, filters: NO_FILTERS, limit }),
        filtering ? searchChunks({ question: text, filters, limit }) : null,
      ]);
      setRun({ filtered, unfiltered, error: null, loading: false });
    } catch (error) {
      setRun({ filtered: null, unfiltered: null, error, loading: false });
    }
  }

  const { filtered, unfiltered, error, loading } = run;
  const keys = (data) => new Set(data.results.map(key));

  return (
    <>
      <PageHeader title="Retrieval Inspector" description="See which chunks a question retrieves, with their metadata and scores. No answer is generated. Set a filter to compare with unfiltered retrieval." />

      <form onSubmit={submit} className="card mb-6 space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-60 flex-1">
            <span className="label">Question</span>
            <input className="input" value={question} maxLength={1000} onChange={(e) => setQuestion(e.target.value)} placeholder="e.g. How many annual leave days are provided?" />
          </label>
          <Button type="submit" icon={ScanSearch} loading={loading} disabled={!question.trim()} className="py-2.5">Run retrieval</Button>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <RetrievalFilters value={filters} onChange={setFilters} />
          <label>
            <span className="label">Results</span>
            <select className="input" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
              {[3, 5, 10].map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
        </div>
      </form>

      {loading && <div className="card"><SkeletonList /></div>}
      {error && <ErrorState error={error} onRetry={error.status === 404 ? undefined : submit} />}
      {!loading && !error && !unfiltered && <div className="card"><EmptyState icon={ScanSearch} title="Nothing retrieved yet" /></div>}

      {unfiltered && (
        <div className={`grid gap-4 ${filtered ? 'lg:grid-cols-2' : ''}`}>
          {filtered && (
            <Column title="Filtered" subtitle={describeFilters(filtered.appliedFilters, documents)} data={filtered} otherKeys={keys(unfiltered)} otherLabel="unfiltered" />
          )}
          <Column title="Unfiltered" subtitle="All documents" data={unfiltered} otherKeys={filtered && keys(filtered)} otherLabel="filtered" />
        </div>
      )}
    </>
  );
}
