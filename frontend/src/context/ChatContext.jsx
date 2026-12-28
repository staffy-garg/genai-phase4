// Chat sessions. The server keeps the model's memory (general mode); this keeps a
// copy of what was shown, in this browser, so it can be listed and reopened.
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import * as chatService from '../services/chatService.js';
import { load, newId, save } from '../utils/storage.js';
import { useSettings } from './SettingsContext.jsx';

const ChatContext = createContext(null);
export const useChat = () => useContext(ChatContext);

const MAX_SESSIONS = 30;

// The last few finished messages, so a follow-up can be rewritten. The server
// accepts at most 6 messages of 2000 characters.
const recentHistory = (messages) =>
  messages
    .filter((m) => m.content?.trim() && (m.role === 'user' || m.status === 'done'))
    .slice(-6)
    .map(({ role, content }) => ({ role, content: content.slice(0, 2000) }));

function restore() {
  // A reply that was still arriving when the page closed will never finish.
  return load('gka.chats', []).map((session) => ({
    ...session,
    messages: session.messages.map((m) => (m.status === 'streaming' ? { ...m, status: 'stopped' } : m)),
  }));
}

export function ChatProvider({ children }) {
  const { settings } = useSettings();
  const [sessions, setSessions] = useState(restore);
  const [activeId, setActiveId] = useState(null);
  const [mode, setMode] = useState('general');
  const [pending, setPending] = useState([]);
  // Retrieval filters for "Ask documents".
  const [filters, setFilters] = useState({ categories: [], documentId: '' });
  const [retrievalMode, setRetrievalMode] = useState('automatic');
  const controllers = useRef(new Map());

  // Saved on every change: a delayed save would be lost if the page were reloaded.
  useEffect(() => save('gka.chats', sessions.slice(0, MAX_SESSIONS)), [sessions]);

  const updateSession = (id, change) =>
    setSessions((list) => list.map((s) => (s.id === id ? { ...s, ...change(s) } : s)));

  const updateMessage = (sessionId, messageId, change) =>
    updateSession(sessionId, (s) => ({
      messages: s.messages.map((m) => (m.id === messageId ? { ...m, ...change(m) } : m)),
    }));

  const parameters = () =>
    Object.fromEntries(
      ['temperature', 'maxCompletionTokens', 'topP']
        .filter((key) => settings[key] !== '')
        .map((key) => [key, Number(settings[key])])
    );

  async function run(session, text, replyId, retrieval, history) {
    const controller = new AbortController();
    controllers.current.set(session.id, controller);
    setPending((list) => [...list, session.id]);
    const reply = (change) => updateMessage(session.id, replyId, change);

    try {
      if (session.mode === 'documents') {
        const result = await chatService.askDocuments(
          { question: text, ...retrieval, history, multiQuery: settings.multiQuery, strategy: settings.strategy, rerank: settings.rerank, limit: settings.resultLimit },
          controller.signal
        );
        reply(() => ({
          status: 'done',
          content: result.answer,
          sources: result.sources,
          metadata: result.metadata,
          chunks: result.retrieval?.finalChunks ?? result.retrieval?.fusedResults ?? result.retrieval?.rankedResults?.map(({ matchedQueries, ...chunk }) => chunk),
          warning: result.retrieval?.warning ?? (result.retrieval?.reranking?.status === 'applied' ? undefined : result.retrieval?.reranking?.reason),
          queries: {
            original: result.question,
            rewritten: result.rewrittenQuery,
            generated: result.retrieval?.generatedQueries ?? [],
          },
          appliedFilters: result.appliedFilters,
          classification: result.classification,
        }));
      } else {
        const body = { conversationId: session.conversationId, message: text, ...parameters() };
        const result = settings.streaming
          ? await chatService.streamMessage(body, {
              signal: controller.signal,
              onText: (piece) => reply((m) => ({ content: m.content + piece })),
            })
          : await chatService.sendMessage(body, controller.signal);

        // A reply cut off by the token limit is not saved by the server.
        const saved = result.saved !== false;
        reply((m) => ({
          status: 'done',
          content: result.reply ?? m.content,
          note: saved ? undefined : 'This reply was cut off and is not part of the conversation memory.',
        }));
        if (saved) updateSession(session.id, () => ({ conversationId: result.conversationId }));
      }
    } catch (error) {
      if (controller.signal.aborted) {
        reply(() => ({ status: 'stopped' }));
      } else if (error.status === 404 && session.conversationId) {
        updateSession(session.id, () => ({ conversationId: null }));
        reply(() => ({ status: 'error', error: 'The server no longer remembers this conversation (it may have restarted). Retry to continue in a new one.' }));
      } else {
        reply(() => ({ status: 'error', error: error.message }));
      }
    } finally {
      controllers.current.delete(session.id);
      setPending((list) => list.filter((id) => id !== session.id));
    }
  }

  // Adds the question and an empty reply, then fetches the reply.
  function send(text, baseMessages, retrieval = { mode: retrievalMode, filters }) {
    const current = sessions.find((s) => s.id === activeId);
    const session = current ?? {
      id: newId(), mode, title: text.slice(0, 60), conversationId: null, messages: [],
    };
    if (pending.includes(session.id)) return;

    const replyId = newId();
    const messages = [
      ...(baseMessages ?? session.messages),
      { id: newId(), role: 'user', content: text },
      {
        id: replyId, role: 'assistant', content: '', status: 'streaming',
        // Remembered so the reply shows what it was limited to, and Retry repeats it.
        ...(session.mode === 'documents' && { retrieval }),
      },
    ];
    const next = { ...session, messages, updatedAt: new Date().toISOString() };
    setSessions((list) => [next, ...list.filter((s) => s.id !== next.id)]);
    setActiveId(next.id);
    run(next, text, replyId, retrieval, recentHistory(baseMessages ?? session.messages));
  }

  // Replaces the last question and its failed reply with a new attempt.
  function retry() {
    const session = sessions.find((s) => s.id === activeId);
    const question = session?.messages.at(-2);
    if (question?.role === 'user') send(question.content, session.messages.slice(0, -2), session.messages.at(-1).retrieval);
  }

  async function clear(id) {
    const session = sessions.find((s) => s.id === id);
    controllers.current.get(id)?.abort();
    if (session?.conversationId) {
      try {
        await chatService.deleteConversation(session.conversationId);
      } catch (error) {
        if (error.status !== 404) throw error; // already gone is fine
      }
    }
    setSessions((list) => list.filter((s) => s.id !== id));
    setActiveId((current) => (current === id ? null : current));
  }

  // Asks the server whether it still remembers a reopened conversation.
  async function open(id) {
    const session = sessions.find((s) => s.id === id);
    if (!session) return;
    setActiveId(id);
    setMode(session.mode);
    if (!session.conversationId || pending.includes(id)) return;
    try {
      await chatService.getConversation(session.conversationId);
    } catch (error) {
      if (error.status === 404) updateSession(id, () => ({ conversationId: null, expired: true }));
    }
  }

  const active = sessions.find((s) => s.id === activeId) ?? null;

  return (
    <ChatContext
      value={{
        sessions,
        active,
        mode: active?.mode ?? mode,
        isPending: active ? pending.includes(active.id) : false,
        filters,
        setFilters,
        retrievalMode,
        setRetrievalMode,
        send,
        retry,
        stop: () => controllers.current.get(activeId)?.abort(),
        clear,
        open,
        newChat: (nextMode) => {
          setMode(nextMode ?? active?.mode ?? mode);
          setActiveId(null);
        },
      }}
    >
      {children}
    </ChatContext>
  );
}
