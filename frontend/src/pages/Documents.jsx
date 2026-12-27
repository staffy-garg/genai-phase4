import { useState } from 'react';
import { Eye, FileText, RefreshCw, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import ConfirmDialog from '../components/common/ConfirmDialog.jsx';
import { Badge, Button, EmptyState, ErrorState, PageHeader, SkeletonList, StatusBadge } from '../components/common/ui.jsx';
import UploadPanel from '../components/documents/UploadPanel.jsx';
import { useDocuments } from '../context/DocumentsContext.jsx';
import { documentLabel, formatDate } from '../utils/format.js';

export default function Documents() {
  const { documents, error, loading, refresh, remove } = useDocuments();
  const [query, setQuery] = useState('');
  const [deleting, setDeleting] = useState(null);

  const needle = query.trim().toLowerCase();
  const shown = (documents ?? []).filter((d) =>
    `${documentLabel(d)} ${d.category ?? ''} ${d.fileType ?? ''}`.toLowerCase().includes(needle)
  );

  return (
    <>
      <PageHeader title="Documents" description="Upload files and manage what the assistant can search.">
        <Button variant="secondary" icon={RefreshCw} onClick={refresh} loading={loading}>Refresh</Button>
      </PageHeader>

      <UploadPanel />

      {error && <ErrorState error={error} onRetry={refresh} />}

      {!error && (
        <section className="card">
          <div className="border-b border-slate-100 p-4">
            <input className="input max-w-sm" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, type or category" aria-label="Search documents" />
          </div>
          {!documents ? (
            <SkeletonList />
          ) : shown.length === 0 ? (
            <EmptyState icon={FileText} title={documents.length ? 'No documents match your search' : 'No documents yet'}>
              {!documents.length && 'Upload a PDF, DOCX or TXT file to get started.'}
            </EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[48rem] text-left text-sm">
                <thead className="text-xs tracking-wide text-slate-500 uppercase">
                  <tr>{['Name', 'Category', 'Type', 'Uploaded', 'Chunks', 'Status', 'Actions'].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map((d) => (
                    <tr key={d.documentId} className="hover:bg-slate-50">
                      <td className="max-w-xs px-4 py-3">
                        <Link to={`/documents/${encodeURIComponent(d.documentId)}`} className="block truncate font-medium text-slate-800 hover:text-indigo-700">{documentLabel(d)}</Link>
                      </td>
                      <td className="px-4 py-3">{d.category ? <Badge tone="indigo">{d.category}</Badge> : <span className="text-slate-400">None</span>}</td>
                      <td className="px-4 py-3 uppercase">{d.fileType ?? '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{formatDate(d.uploadedAt)}</td>
                      <td className="px-4 py-3">{d.chunkCount}</td>
                      <td className="px-4 py-3"><StatusBadge status={d.status} /></td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Link to={`/documents/${encodeURIComponent(d.documentId)}`} aria-label={`View ${documentLabel(d)}`} title="View details" className="inline-block rounded-lg p-2 text-slate-500 hover:bg-slate-100"><Eye size={16} /></Link>
                        <button type="button" onClick={() => setDeleting(d)} disabled={d.status === 'indexing'} aria-label={`Delete ${documentLabel(d)}`} title="Delete" className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-40"><Trash2 size={16} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this document?"
        message={deleting && `"${documentLabel(deleting)}" and its ${deleting.chunkCount} chunk(s) will be permanently removed.`}
        onConfirm={() => remove(deleting.documentId)}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
