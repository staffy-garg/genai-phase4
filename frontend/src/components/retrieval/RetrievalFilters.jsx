import { X } from 'lucide-react';
import { useDocuments } from '../../context/DocumentsContext.jsx';
import { CATEGORIES } from '../../utils/categories.js';
import { documentLabel } from '../../utils/format.js';
import { Button } from '../common/ui.jsx';

export const NO_FILTERS = { categories: [], documentId: '' };

// Readable text for the filters a request used, e.g. "Categories: HR, General".
export function describeFilters(filters, documents) {
  const categories = filters?.categories ?? (filters?.category ? [filters.category] : []);
  const parts = [];
  if (categories.length) parts.push(`${categories.length > 1 ? 'Categories' : 'Category'}: ${categories.join(', ')}`);
  if (filters?.documentId) {
    const record = documents?.find((d) => d.documentId === filters.documentId);
    parts.push(`Document: ${record ? documentLabel(record) : filters.documentId}`);
  }
  return parts.join(' · ') || 'All documents';
}

export default function RetrievalFilters({ value, onChange }) {
  const { documents, error } = useDocuments();
  const toggle = (category) =>
    onChange({
      ...value,
      categories: value.categories.includes(category)
        ? value.categories.filter((c) => c !== category)
        : [...value.categories, category],
    });

  return (
    <>
      <fieldset>
        <legend className="label">Categories</legend>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((category) => (
            <label
              key={category}
              className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm ${
                value.categories.includes(category) ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-300'
              }`}
            >
              <input type="checkbox" className="sr-only" checked={value.categories.includes(category)} onChange={() => toggle(category)} />
              {category}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="min-w-48 flex-1">
        <span className="label">Document</span>
        <select className="input" value={value.documentId} onChange={(e) => onChange({ ...value, documentId: e.target.value })}>
          <option value="">{error ? 'Document list unavailable' : 'All documents'}</option>
          {documents?.map((d) => (
            <option key={d.documentId} value={d.documentId}>
              {documentLabel(d)}{d.category ? ` (${d.category})` : ''}
            </option>
          ))}
        </select>
      </label>
      <Button variant="ghost" icon={X} disabled={!value.categories.length && !value.documentId} onClick={() => onChange(NO_FILTERS)}>
        Clear filters
      </Button>
    </>
  );
}
