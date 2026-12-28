import { useState } from 'react';
import { Send } from 'lucide-react';
import CopyButton from '../components/common/CopyButton.jsx';
import { Badge, Button, EmptyState, ErrorState, PageHeader } from '../components/common/ui.jsx';
import { API_BASE_URL } from '../services/api.js';
import { sendRaw } from '../services/systemService.js';

// Only endpoints that exist in the backend. To add one, add one entry.
const ENDPOINTS = [
  { name: 'AI chat (single message)', method: 'POST', path: '/api/ai/chat', body: { message: 'Explain an API in one sentence.' } },
  {
    name: 'Prompt template',
    method: 'POST',
    path: '/api/ai/template-test',
    body: { template: 'technical_tutor', message: 'What is middleware?' },
    help: 'Templates: general_assistant, coding_assistant, text_summarizer, sentiment_analyzer, information_extractor, technical_tutor',
  },
  { name: 'Prompt test', method: 'POST', path: '/api/ai/prompt-test', body: { systemPrompt: 'Answer like a friendly librarian.', message: 'How do I find a good book?' } },
  { name: 'Prompt chain (summarize)', method: 'POST', path: '/api/ai/prompt-chain', body: { text: 'Paste a paragraph here to summarize it in steps.' } },
  {
    name: 'Content generator',
    method: 'POST',
    path: '/api/ai/content-generator',
    body: { contentType: 'tweet', topic: 'Learning REST APIs', tone: 'friendly', targetAudience: 'students' },
    help: 'Types: linkedin_post, blog_post, email, tweet, product_description, ad_copy. Tones: professional, friendly, casual, persuasive, informative, enthusiastic',
  },
  { name: 'RAG question', method: 'POST', path: '/api/rag/ask', body: { question: 'How many annual leaves do employees receive?', limit: 3 } },
  { name: 'RAG retrieval only', method: 'POST', path: '/api/rag/search', body: { question: 'annual leave', limit: 3 } },
  { name: 'Filtered retrieval', method: 'POST', path: '/api/rag/search-advanced', body: { question: 'annual leave', filters: { category: 'HR' }, limit: 5 } },
  { name: 'Filtered RAG question', method: 'POST', path: '/api/rag/ask-advanced', body: { question: 'How many annual leave days are provided?', filters: { category: 'HR' }, limit: 5 } },
  { name: 'Automatic retrieval', method: 'POST', path: '/api/rag/search-advanced', body: { question: 'What is our maternity leave policy?', mode: 'automatic', limit: 5 } },
  { name: 'Multi-query retrieval', method: 'POST', path: '/api/rag/search-multi-query', body: { question: 'What about sick ones?', history: [{ role: 'user', content: 'How many annual leave days are provided?' }], mode: 'automatic' } },
  { name: 'Enhanced RAG question', method: 'POST', path: '/api/rag/ask-enhanced', body: { question: 'How long must a password be?', mode: 'automatic', multiQuery: true } },
  { name: 'Hybrid search', method: 'POST', path: '/api/rag/search-hybrid', body: { question: 'password 14 characters', mode: 'all' } },
  { name: 'Hybrid RAG question', method: 'POST', path: '/api/rag/ask-hybrid', body: { question: 'How long must a password be?', mode: 'automatic' } },
  { name: 'Reranked search', method: 'POST', path: '/api/rag/search-reranked', body: { question: 'How long must a password be?', mode: 'all' } },
  { name: 'Reranked RAG question', method: 'POST', path: '/api/rag/ask-reranked', body: { question: 'How long must a password be?', mode: 'automatic' } },
  { name: 'Semantic search', method: 'POST', path: '/api/vectors/search', body: { query: 'annual leave', limit: 3 } },
];

const pretty = (value) => (typeof value === 'string' ? value : JSON.stringify(value, null, 2));

export default function ApiPlayground() {
  const [index, setIndex] = useState(0);
  const [body, setBody] = useState(pretty(ENDPOINTS[0].body));
  const [state, setState] = useState({ response: null, error: null, loading: false });
  const endpoint = ENDPOINTS[index];

  function choose(i) {
    setIndex(i);
    setBody(pretty(ENDPOINTS[i].body));
    setState({ response: null, error: null, loading: false });
  }

  async function submit() {
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch (error) {
      setState({ response: null, loading: false, error: new Error(`The request body is not valid JSON: ${error.message}`) });
      return;
    }
    setState({ response: null, error: null, loading: true });
    try {
      setState({ response: await sendRaw(endpoint.method, endpoint.path, parsed), error: null, loading: false });
    } catch (error) {
      setState({ response: null, error, loading: false });
    }
  }

  const { response, error, loading } = state;

  return (
    <>
      <PageHeader title="API Playground" description="Send real requests to your backend and inspect the responses. API keys stay on the server." />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-4 p-5">
          <label className="block">
            <span className="label">Endpoint</span>
            <select className="input" value={index} onChange={(e) => choose(Number(e.target.value))} disabled={loading}>
              {ENDPOINTS.map((e, i) => <option key={e.name} value={i}>{e.name}</option>)}
            </select>
          </label>
          <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs">
            <Badge tone="indigo">{endpoint.method}</Badge>
            <code className="break-all">{API_BASE_URL}{endpoint.path}</code>
          </div>
          <label className="block">
            <span className="label">Request body (JSON)</span>
            <textarea className="input font-mono text-xs" rows={10} value={body} spellCheck={false} onChange={(e) => setBody(e.target.value)} />
          </label>
          {endpoint.help && <p className="text-xs text-slate-500">{endpoint.help}</p>}
          <Button icon={Send} onClick={submit} loading={loading}>Send request</Button>
        </section>

        <section className="card min-w-0 p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto font-semibold">Response</h2>
            {response && (
              <>
                <Badge tone={response.status < 400 ? 'green' : 'red'}>HTTP {response.status}</Badge>
                <Badge>{response.ms} ms</Badge>
                <CopyButton text={pretty(response.data)} />
              </>
            )}
          </div>
          {error && <ErrorState error={error} />}
          {response ? (
            <pre className="max-h-[32rem] overflow-auto rounded-xl bg-slate-900 p-4 text-xs break-words whitespace-pre-wrap text-slate-100">{pretty(response.data)}</pre>
          ) : (
            !error && <EmptyState title={loading ? 'Waiting for the server…' : 'No response yet'} />
          )}
        </section>
      </div>
    </>
  );
}
