import { useEffect, useRef, useState } from 'react';
import { BookOpen, MessageSquare, Plus, Send, Square, Trash2 } from 'lucide-react';
import Message from '../components/chat/Message.jsx';
import ConfirmDialog from '../components/common/ConfirmDialog.jsx';
import { Button, EmptyState, PageHeader } from '../components/common/ui.jsx';
import StrategySelector from '../components/retrieval/StrategySelector.jsx';
import ModeSelector from '../components/retrieval/ModeSelector.jsx';
import RetrievalFilters, { describeFilters } from '../components/retrieval/RetrievalFilters.jsx';
import { useDocuments } from '../context/DocumentsContext.jsx';
import { useChat } from '../context/ChatContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';

// The backend's limits.
const MAX_LENGTH = { general: 4000, documents: 1000 };

const EXAMPLES = [
  "What is our company's leave policy?",
  'How many maternity leave weeks are provided?',
  'Which document contains the information about employee attendance?',
];

export default function Chat() {
  const { sessions, active, mode, isPending, filters, setFilters, retrievalMode, setRetrievalMode, send, retry, stop, clear, open, newChat } = useChat();
  const { documents } = useDocuments();
  const { settings, setSettings } = useSettings();
  const [text, setText] = useState('');
  const [confirming, setConfirming] = useState(false);
  const scroller = useRef(null);
  const follow = useRef(true); // stop auto-scrolling if the user scrolls up
  const messages = active?.messages ?? [];
  const max = MAX_LENGTH[mode];

  useEffect(() => {
    const el = scroller.current;
    if (follow.current && el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  // Switches to manual filters, starting from what was detected, and puts the
  // question back so it can be sent again.
  function override(categories, question) {
    setFilters({ categories, documentId: '' });
    setRetrievalMode('manual');
    if (question) setText(question);
  }

  function submit(value = text) {
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > max || isPending) return;
    follow.current = true;
    send(trimmed);
    setText('');
  }

  const tab = (value, label, Icon) => (
    <button
      type="button"
      onClick={() => newChat(value)}
      aria-pressed={mode === value}
      className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium ${mode === value ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
    >
      <Icon size={15} /> {label}
    </button>
  );

  return (
    <>
      <PageHeader
        title="AI Chat"
        description={
          mode === 'documents'
            ? 'Answers come only from your indexed documents. Recent messages are used to understand follow-up questions.'
            : 'A general conversation with memory. It does not read your documents.'
        }
      >
        <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
          {tab('general', 'General', MessageSquare)}
          {tab('documents', 'Ask documents', BookOpen)}
        </div>
      </PageHeader>

      <div className="grid gap-4 md:grid-cols-[15rem_1fr]">
        <aside className="card order-last flex max-h-48 flex-col p-3 md:order-none md:max-h-[calc(100dvh-13rem)]">
          <Button icon={Plus} onClick={() => newChat()} className="mb-2">New conversation</Button>
          <ul className="min-h-0 space-y-1 overflow-y-auto">
            {sessions.length === 0 && <li className="px-2 py-3 text-xs text-slate-500">No conversations yet. History is kept in this browser.</li>}
            {sessions.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => { follow.current = true; open(s.id); }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm ${active?.id === s.id ? 'bg-indigo-50 text-indigo-700' : 'hover:bg-slate-100'}`}
                >
                  {s.mode === 'documents' ? <BookOpen size={14} className="shrink-0" /> : <MessageSquare size={14} className="shrink-0" />}
                  <span className="truncate">{s.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="card flex h-[calc(100dvh-15rem)] min-h-80 flex-col md:h-[calc(100dvh-13rem)] md:min-h-96">
          {active && (
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
              <span className="truncate text-sm font-medium">{active.title}</span>
              <Button variant="ghost" icon={Trash2} onClick={() => setConfirming(true)}>Clear</Button>
            </div>
          )}

          <div
            ref={scroller}
            onScroll={({ currentTarget: el }) => { follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}
            className="flex-1 space-y-4 overflow-y-auto bg-slate-50/60 p-4"
          >
            {active?.expired && !active.conversationId && (
              <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                The server no longer remembers this conversation. Your next message starts fresh: the model will not see the messages above.
              </p>
            )}
            {messages.length === 0 && (
              <EmptyState icon={mode === 'documents' ? BookOpen : MessageSquare} title={mode === 'documents' ? 'Ask about your documents' : 'Start a conversation'}>
                {mode === 'documents' && (
                  <div className="mt-3 flex flex-col gap-2">
                    {EXAMPLES.map((q) => <Button key={q} variant="secondary" onClick={() => submit(q)}>{q}</Button>)}
                  </div>
                )}
              </EmptyState>
            )}
            {messages.map((m, i) => (
              <Message key={m.id} message={m} documents={documents} onOverride={(categories) => override(categories, messages[i - 1]?.content)} onRetry={i === messages.length - 1 && !isPending ? retry : undefined} />
            ))}
          </div>

          {mode === 'documents' && (
            <div className="max-h-56 overflow-y-auto border-t border-slate-200 px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <StrategySelector />
                <ModeSelector value={retrievalMode} onChange={setRetrievalMode} />
                {settings.strategy === 'vector' && <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" className="size-4 accent-indigo-600" checked={settings.multiQuery} onChange={(e) => setSettings((s) => ({ ...s, multiQuery: e.target.checked }))} />
                  Multi-query
                </label>}
                {settings.strategy === 'hybrid' && <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" className="size-4 accent-indigo-600" checked={settings.rerank} onChange={(e) => setSettings((s) => ({ ...s, rerank: e.target.checked }))} />
                  Rerank
                </label>}
              </div>
              {retrievalMode === 'manual' && (
                <details open className="mt-2">
                  <summary className="text-xs font-medium break-words text-indigo-700">
                    Filters: {describeFilters(filters, documents)}
                  </summary>
                  <div className="flex flex-wrap items-end gap-2 pt-2">
                    <RetrievalFilters value={filters} onChange={setFilters} />
                  </div>
                </details>
              )}
            </div>
          )}

          <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="border-t border-slate-200 p-3">
            <div className="flex items-end gap-2">
              <textarea
                className="input resize-none"
                rows={2}
                value={text}
                maxLength={max}
                aria-label="Message"
                placeholder={mode === 'documents' ? 'Ask a question about your documents…' : 'Type a message…'}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              {isPending ? (
                <Button variant="secondary" icon={Square} onClick={stop}>Stop</Button>
              ) : (
                <Button type="submit" icon={Send} disabled={!text.trim()}>Send</Button>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Enter to send, Shift + Enter for a new line · {text.length}/{max}
              {mode === 'general' && ` · Streaming ${settings.streaming ? 'on' : 'off'}`}
            </p>
          </form>
        </section>
      </div>

      <ConfirmDialog
        open={confirming}
        title="Clear this conversation?"
        message="It will be removed from this browser and from the server's memory."
        confirmLabel="Clear"
        onConfirm={() => clear(active.id)}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
