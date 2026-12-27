// What automatic mode detected, and whether it actually filtered the search.
import { Badge, Button } from '../common/ui.jsx';

function outcome({ status, applied, widened, confidence, threshold, categories }) {
  if (status === 'unavailable') return 'Category detection is unavailable, so all documents were searched.';
  if (status === 'invalid') return 'Category detection gave an unusable reply, so all documents were searched.';
  if (widened) return 'The filtered search found nothing relevant, so all documents were searched.';
  if (applied) return 'Filtering was applied.';
  if (categories.length && confidence < threshold) return 'Not confident enough, so all documents were searched.';
  return 'No clear category, so all documents were searched.';
}

export default function ClassificationSummary({ classification, onOverride }) {
  if (!classification) return null;
  const { categories, confidence, threshold, reason } = classification;

  return (
    <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 text-xs text-slate-600">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium text-slate-700">Detected:</span>
        {categories.length ? categories.map((c) => <Badge key={c} tone="indigo">{c}</Badge>) : <Badge>No category</Badge>}
        {confidence !== null && (
          <span title="The model's own estimate, not a measured probability">
            confidence {confidence.toFixed(2)} (needs {threshold})
          </span>
        )}
      </div>
      <p className="mt-1">{outcome(classification)}{reason && ` Model's reason: ${reason}`}</p>
      {onOverride && (
        <Button variant="secondary" className="mt-2 !px-2.5 !py-1 !text-xs" onClick={() => onOverride(categories)}>
          Override filters
        </Button>
      )}
    </div>
  );
}
