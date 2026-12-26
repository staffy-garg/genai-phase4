import { useState } from 'react';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ConfirmDialog from '../components/common/ConfirmDialog.jsx';
import { Badge, Button, EmptyState, ErrorState, PageHeader, SkeletonList, StatusBadge } from '../components/common/ui.jsx';
import { useDocuments } from '../context/DocumentsContext.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { getChunks, getDocument } from '../services/documentService.js';
import { documentLabel, formatDate } from '../utils/format.js';

const PAGE = 20;

export default function DocumentDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { remove } = useDocuments();
  const record = useAsync(() => getDocument(id), [id]);
  const chunks = useAsync(() => getChunks(id), [id]);
  const [visible, setVisible] = useState(PAGE);
  const [confirming, setConfirming] = useState(false);

  const back = (
    <Link to="/documents" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-indigo-700">
      <ArrowLeft size={15} /> All documents
    </Link>
  );

  if (record.loading) return <>{back}<div className="card"><SkeletonList rows={5} /></div></>;
  if (record.error) return <>{back}<ErrorState error={record.error} onRetry={record.error.status === 404 ? undefined : record.reload} /></>;

  const d = record.data;
  const facts = [
    ['File type', d.fileType?.toUpperCase() ?? '—'],
    ['Uploaded', formatDate(d.uploadedAt)],
    ['Total chunks', d.chunkCount],
    ['Pages', d.pageCount ?? '—'],
    ['Category', d.category ?? '—'],
    ['Source', d.source === 'upload' ? 'File upload' : 'Added through /api/vectors/index'],
    ['Document ID', d.documentId],
  ];
  const list = chunks.data?.chunks ?? [];

  return (
    <>
      {back}
      <PageHeader title={documentLabel(d)}>
        <div className="flex items-center gap-3">
          <StatusBadge status={d.status} />
          <Button variant="danger" icon={Trash2} onClick={() => setConfirming(true)} disabled={d.status === 'indexing'}>Delete</Button>
        </div>
      </PageHeader>

      <dl className="card mb-6 grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
        {facts.map(([term, value]) => (
          <div key={term}>
            <dt className="text-xs text-slate-500">{term}</dt>
            <dd className="mt-0.5 text-sm font-medium break-all">{value}</dd>
          </div>
        ))}
      </dl>

      <h2 className="mb-1 font-semibold">Extracted text, by chunk</h2>
      <p className="mb-3 text-sm text-slate-500">This is what search and the assistant read. Neighbouring chunks overlap, so some text repeats.</p>

      {chunks.loading && <div className="card"><SkeletonList /></div>}
      {chunks.error && <ErrorState error={chunks.error} onRetry={chunks.reload} />}
      {chunks.data && list.length === 0 && <div className="card"><EmptyState title="No text is stored for this document" /></div>}

      <ol className="space-y-3">
        {list.slice(0, visible).map((chunk) => (
          <li key={chunk.chunkIndex} className="card p-4">
            <div className="mb-2 flex gap-2">
              <Badge tone="indigo">Chunk {chunk.chunkIndex + 1}</Badge>
              {chunk.pageNumber !== null && <Badge>Page {chunk.pageNumber}</Badge>}
              <Badge>{chunk.text?.length ?? 0} characters</Badge>
            </div>
            <p className="text-sm break-words whitespace-pre-wrap text-slate-700">{chunk.text}</p>
          </li>
        ))}
      </ol>
      {list.length > visible && (
        <Button variant="secondary" className="mt-4" onClick={() => setVisible((v) => v + PAGE)}>
          Show more ({list.length - visible} left)
        </Button>
      )}

      <ConfirmDialog
        open={confirming}
        title="Delete this document?"
        message={`"${documentLabel(d)}" and its ${d.chunkCount} chunk(s) will be permanently removed.`}
        onConfirm={async () => { await remove(d.documentId); navigate('/documents'); }}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
