import { useRef, useState } from 'react';
import { Check, Loader2, UploadCloud, X } from 'lucide-react';
import { useDocuments } from '../../context/DocumentsContext.jsx';
import { SUPPORTED_EXTENSIONS } from '../../services/documentService.js';
import { CATEGORIES } from '../../utils/categories.js';
import { formatSize } from '../../utils/format.js';
import { Button } from '../common/ui.jsx';

// The server does these in one request and reports only the final result.
const STEPS = ['Uploading', 'Extracting → Chunking → Embedding → Indexing', 'Completed'];
const STEP_OF = { queued: -1, uploading: 0, processing: 1, completed: 3 };

function UploadItem({ upload }) {
  const { stage, progress, name, size, error, record } = upload;
  const current = STEP_OF[stage];

  return (
    <li className="fade-in rounded-xl border border-slate-200 p-3 text-sm">
      <div className="flex justify-between gap-3">
        <span className="truncate font-medium">{name}</span>
        <span className="shrink-0 text-slate-400">{formatSize(size)}</span>
      </div>
      {stage === 'failed' ? (
        <p className="mt-2 flex items-start gap-2 text-red-700"><X size={16} className="mt-0.5 shrink-0" /> Failed: {error}</p>
      ) : (
        <>
          <ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {STEPS.map((step, i) => (
              <li key={step} className={`flex items-center gap-1.5 text-xs ${i <= current ? 'text-indigo-700' : 'text-slate-400'}`}>
                {i < current ? <Check size={14} /> : i === current ? <Loader2 size={14} className="animate-spin" /> : <span className="size-1.5 rounded-full bg-slate-300" />}
                {step}
              </li>
            ))}
          </ol>
          {stage === 'uploading' && (
            <div className="mt-2 flex items-center gap-2">
              <progress value={progress} max="100" className="h-1.5 flex-1 accent-indigo-600" />
              <span className="text-xs text-slate-500">{progress}%</span>
            </div>
          )}
          {stage === 'queued' && <p className="mt-1 text-xs text-slate-500">Waiting for the previous upload</p>}
          {stage === 'completed' && <p className="mt-1 text-xs text-emerald-700">Indexed {record.chunkCount} chunk(s)</p>}
        </>
      )}
    </li>
  );
}

export default function UploadPanel() {
  const { uploads, addFiles, clearFinished } = useDocuments();
  const [category, setCategory] = useState('General');
  const [dragging, setDragging] = useState(false);
  const input = useRef(null);

  const add = (files) => addFiles([...files], category);

  return (
    <section className="card mb-6 p-5">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); add(e.dataTransfer.files); }}
        className={`flex flex-col items-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
          dragging ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300'
        }`}
      >
        <UploadCloud className="mb-2 text-indigo-600" size={28} />
        <p className="font-medium">Drag and drop files here</p>
        <p className="mb-3 text-sm text-slate-500">PDF, DOCX or TXT. The server enforces the size limit.</p>
        <Button onClick={() => input.current.click()}>Browse files</Button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          accept={SUPPORTED_EXTENSIONS.join(',')}
          onChange={(e) => { add(e.target.files); e.target.value = ''; }}
        />
      </div>

      <label className="mt-4 block max-w-xs">
        <span className="label">Category for the next upload</span>
        <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>

      {uploads.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Uploads</h2>
            <Button variant="ghost" onClick={clearFinished}>Clear finished</Button>
          </div>
          <ul className="space-y-2">{uploads.map((u) => <UploadItem key={u.id} upload={u} />)}</ul>
        </div>
      )}
    </section>
  );
}
