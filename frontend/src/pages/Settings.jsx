import { RotateCcw } from 'lucide-react';
import { Badge, Button, ErrorState, PageHeader, SkeletonList } from '../components/common/ui.jsx';
import { DEFAULT_SETTINGS, useSettings } from '../context/SettingsContext.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { API_BASE_URL } from '../services/api.js';
import { getAiConfig, getModels, getRagHealth } from '../services/systemService.js';

const PARAMETERS = [
  { key: 'temperature', label: 'Temperature', min: 0, max: 2, step: 0.1, fallback: 'defaultTemperature' },
  { key: 'maxCompletionTokens', label: 'Max completion tokens', min: 1, step: 1, fallback: 'defaultMaxCompletionTokens' },
  { key: 'topP', label: 'Top P', min: 0, max: 1, step: 0.05, fallback: 'defaultTopP' },
];

const good = ['ok', 'configured', 'ready', 'not_loaded'];

export default function Settings() {
  const { settings, setSettings } = useSettings();
  const config = useAsync(getAiConfig);
  const health = useAsync(getRagHealth);
  const models = useAsync(getModels);
  const set = (key, value) => setSettings((s) => ({ ...s, [key]: value }));

  return (
    <>
      <PageHeader title="Settings" description="Preferences are saved in this browser. Server configuration is read-only; change it in the backend .env file." />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">Chat and search preferences</h2>
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" className="size-4 accent-indigo-600" checked={settings.streaming} onChange={(e) => set('streaming', e.target.checked)} />
            Stream chat replies as they are written
          </label>
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" className="size-4 accent-indigo-600" checked={settings.multiQuery} onChange={(e) => set('multiQuery', e.target.checked)} />
            Multi-query retrieval for document questions (extra Groq calls)
          </label>
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" className="size-4 accent-indigo-600" checked={settings.rerank} onChange={(e) => set('rerank', e.target.checked)} />
            Rerank results of hybrid search (runs on the server, no Groq calls)
          </label>
          {PARAMETERS.map((p) => (
            <label key={p.key} className="block">
              <span className="label">{p.label}</span>
              <input
                className="input" type="number" min={p.min} max={p.max} step={p.step}
                value={settings[p.key]}
                placeholder={config.data ? `Server default: ${config.data[p.fallback]}` : 'Server default'}
                onChange={(e) => set(p.key, e.target.value)}
              />
            </label>
          ))}
          <label className="block">
            <span className="label">Passages to retrieve (1–20)</span>
            <input
              className="input" type="number" min={1} max={20} value={settings.resultLimit}
              onChange={(e) => set('resultLimit', Math.min(20, Math.max(1, Math.round(Number(e.target.value)) || 1)))}
            />
          </label>
          <p className="text-xs text-slate-500">Temperature, tokens and Top P apply to General chat. The server rejects values out of range.</p>
          <Button variant="secondary" icon={RotateCcw} onClick={() => setSettings(DEFAULT_SETTINGS)}>Reset to defaults</Button>
        </section>

        <div className="space-y-4">
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Server</h2>
            <p className="mb-3 text-sm break-all"><span className="text-slate-500">API address:</span> {API_BASE_URL}</p>
            {config.error && <ErrorState error={config.error} onRetry={config.reload} />}
            {config.data && <p className="text-sm"><span className="text-slate-500">LLM:</span> {config.data.provider} · {config.data.model}</p>}
            {health.loading && <SkeletonList rows={2} />}
            {health.error && <div className="mt-3"><ErrorState error={health.error} onRetry={health.reload} /></div>}
            {health.data && (
              <ul className="mt-3 space-y-2 text-sm">
                {Object.entries(health.data.dependencies).map(([name, d]) => (
                  <li key={name} className="flex justify-between">
                    <span className="capitalize">{name}</span>
                    <Badge tone={good.includes(d.status) ? 'green' : 'red'}>{d.status.replaceAll('_', ' ')}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Models available on Groq</h2>
            {models.loading && <SkeletonList rows={2} />}
            {models.error && <ErrorState error={models.error} onRetry={models.reload} />}
            {models.data && (
              <ul className="max-h-56 space-y-1 overflow-y-auto text-sm">
                {models.data.models.map((m) => <li key={m.id ?? m} className="break-all">{m.id ?? m}</li>)}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
