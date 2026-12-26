import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

export default function CopyButton({ text, label = 'Copy' }) {
  const [state, setState] = useState(label);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState('Copied');
    } catch {
      setState('Copy failed');
    }
    setTimeout(() => setState(label), 1500);
  }

  return (
    <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100">
      {state === 'Copied' ? <Check size={14} /> : <Copy size={14} />} {state}
    </button>
  );
}
