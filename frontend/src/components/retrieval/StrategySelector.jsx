import { useSettings } from '../../context/SettingsContext.jsx';

const STRATEGIES = [
  ['vector', 'Vector search'],
  ['hybrid', 'Hybrid search'],
];

// Shared preference: meaning only, or meaning plus keywords.
export default function StrategySelector() {
  const { settings, setSettings } = useSettings();
  return (
    <div role="group" aria-label="Retrieval strategy" className="inline-flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
      {STRATEGIES.map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={settings.strategy === value}
          onClick={() => setSettings((s) => ({ ...s, strategy: value }))}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium ${settings.strategy === value ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
