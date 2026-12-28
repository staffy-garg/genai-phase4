// Runs retrieval only, so you can see what the model WOULD receive.
import { useState } from 'react';
import { PageHeader } from '../components/common/ui.jsx';
import FilterComparison from '../components/retrieval/FilterComparison.jsx';
import HybridComparison from '../components/retrieval/HybridComparison.jsx';
import RerankComparison from '../components/retrieval/RerankComparison.jsx';
import MultiQueryInspector from '../components/retrieval/MultiQueryInspector.jsx';

const TABS = [
  ['pipeline', 'Query pipeline', MultiQueryInspector],
  ['hybrid', 'Hybrid comparison', HybridComparison],
  ['rerank', 'Reranking', RerankComparison],
  ['compare', 'Filter comparison', FilterComparison],
];

export default function RetrievalInspector() {
  const [tab, setTab] = useState('pipeline');
  const View = TABS.find(([id]) => id === tab)[2];

  return (
    <>
      <PageHeader title="Retrieval Inspector" description="See how a question is searched and which chunks come back. No answer is generated.">
        <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === id ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
              {label}
            </button>
          ))}
        </div>
      </PageHeader>
      <View />
    </>
  );
}
