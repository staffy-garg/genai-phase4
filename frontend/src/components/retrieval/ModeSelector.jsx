const MODES = [
  ['automatic', 'Automatic'],
  ['manual', 'Manual filters'],
  ['all', 'All documents'],
];

export default function ModeSelector({ value, onChange }) {
  return (
    <div role="group" aria-label="Retrieval mode" className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1">
      {MODES.map(([mode, label]) => (
        <button
          key={mode}
          type="button"
          aria-pressed={value === mode}
          onClick={() => onChange(mode)}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium ${value === mode ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
