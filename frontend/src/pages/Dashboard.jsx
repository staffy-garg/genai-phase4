import { Database, FileText, Layers, MessageSquare, RefreshCw, Server } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge, Button, EmptyState, ErrorState, PageHeader, Skeleton, SkeletonList, StatusBadge } from '../components/common/ui.jsx';
import { useDocuments } from '../context/DocumentsContext.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { getHealth, getVectorHealth } from '../services/systemService.js';
import { documentLabel, formatDate } from '../utils/format.js';

function Stat({ icon: Icon, label, loading, children, hint }) {
  return (
    <div className="card p-5">
      <div className="flex items-center gap-2 text-sm text-slate-500"><Icon size={16} className="text-indigo-600" /> {label}</div>
      <div className="mt-2 text-2xl font-semibold text-slate-900">{loading ? <Skeleton className="h-8 w-16" /> : children}</div>
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

function Status({ check, ok }) {
  if (check.loading) return <Skeleton className="h-8 w-20" />;
  return check.error ? <Badge tone="red">Unavailable</Badge> : <Badge tone="green">{ok}</Badge>;
}

export default function Dashboard() {
  const { documents, error, loading, refresh } = useDocuments();
  const api = useAsync(getHealth);
  const vector = useAsync(getVectorHealth);
  const chunks = documents?.reduce((total, d) => total + d.chunkCount, 0);
  const unavailable = <span className="text-base font-medium text-slate-400">Unavailable</span>;

  return (
    <>
      <PageHeader title="Your AI Knowledge Workspace" description="Upload documents and ask questions about them using AI. Answers show which documents they came from.">
        <Button variant="secondary" icon={RefreshCw} onClick={() => { refresh(); api.reload(); vector.reload(); }}>Refresh</Button>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Stat icon={FileText} label="Documents" loading={!documents && loading}>{documents ? documents.length : unavailable}</Stat>
        <Stat icon={Layers} label="Indexed chunks" loading={!documents && loading}>{documents ? chunks : unavailable}</Stat>
        <Stat icon={MessageSquare} label="Total conversations" hint="The backend does not report this.">{unavailable}</Stat>
        <Stat icon={Database} label="Vector database">
          <Status check={vector} ok={vector.data?.collectionExists ? 'Connected' : 'Connected, empty'} />
        </Stat>
        <Stat icon={Server} label="Backend API"><Status check={api} ok="Online" /></Stat>
      </div>

      <section className="card mt-6">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h2 className="font-semibold">Recent documents</h2>
          <Link to="/documents" className="text-sm font-medium text-indigo-700 hover:underline">Manage documents</Link>
        </div>
        {error ? (
          <div className="p-4"><ErrorState error={error} onRetry={refresh} /></div>
        ) : !documents ? (
          <SkeletonList />
        ) : documents.length === 0 ? (
          <EmptyState icon={FileText} title="No documents yet">Upload your first file on the Documents page.</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100">
            {documents.slice(0, 5).map((d) => (
              <li key={d.documentId}>
                <Link to={`/documents/${encodeURIComponent(d.documentId)}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                  <FileText size={18} className="shrink-0 text-slate-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{documentLabel(d)}</span>
                    <span className="text-xs text-slate-500">{formatDate(d.uploadedAt)} · {d.chunkCount} chunk(s)</span>
                  </span>
                  <StatusBadge status={d.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
