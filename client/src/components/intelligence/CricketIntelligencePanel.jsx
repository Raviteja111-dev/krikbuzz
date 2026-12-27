import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrainCircuit, MessageSquarePlus, Send, Sparkles } from 'lucide-react';
import { useOptionalAuth } from '../../context/AuthContext.jsx';
import {
  askIntelligence,
  getIntelligenceConversation,
  getIntelligenceConversations,
} from '../../services/api.js';

const GENERAL_SUGGESTIONS = [
  "What's live right now?",
  'Explain the LBW rule',
  'Show the points tables',
  'How is a strike rate calculated?',
];

const MATCH_SUGGESTIONS = [
  'What is the current score?',
  'Who is batting right now?',
  "What's the win probability?",
  'Who is the top scorer in this match?',
];

function optionLabel(option) {
  if (typeof option === 'string') return option;
  return option?.label ?? option?.name ?? option?.id ?? 'Choose';
}

function optionQuestion(option) {
  if (typeof option === 'string') return option;
  return option?.name ?? option?.label ?? option?.id ?? String(option);
}

export function IntelligenceAnswerBody({ response }) {
  if (!response) return null;
  const sources = Array.isArray(response.sources) ? response.sources : [];
  const freshness = response.freshness ?? null;
  const model = response.model ?? null;
  const grounded = response.grounded === true;
  const dataAvailable = response.data_available !== false;

  return (
    <div className="space-y-2">
      <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
        {response.content ?? response.answer}
      </p>

      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span
          className={`rounded-full px-2 py-0.5 font-semibold ${
            grounded
              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200'
              : dataAvailable
                ? 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200'
                : 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200'
          }`}
        >
          {grounded
            ? 'Grounded in stored cricket data'
            : dataAvailable
              ? 'General cricket knowledge'
              : 'Limited or unavailable data'}
        </span>
        {response.intent ? (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-500">
            {String(response.intent).replace(/_/g, ' ')}
          </span>
        ) : null}
        {model?.used ? (
          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-700">
            Phrased by {model.name || 'Gemini'}
          </span>
        ) : null}
      </div>

      {response.needs_clarification && response.clarification ? (
        <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
          {response.clarification}
        </p>
      ) : null}

      {freshness?.data_as_of ? (
        <p className="text-[11px] text-slate-400">
          Data as of {new Date(freshness.data_as_of).toLocaleString()}
        </p>
      ) : null}

      {sources.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Answer sources">
          {sources.map((source, index) => (
            <li
              key={`${source.type ?? 'source'}-${index}`}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600"
            >
              {source.label || source.type || 'Stored cricket data'}
              {source.official === false ? ' (unofficial)' : ''}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export default function CricketIntelligencePanel({ matchId = null, compact = false }) {
  const auth = useOptionalAuth();
  const token = auth?.token ?? null;
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const endRef = useRef(null);

  const loadConversations = useCallback(async () => {
    if (!token) return;
    try {
      const data = await getIntelligenceConversations(token);
      setConversations(Array.isArray(data?.conversations) ? data.conversations : []);
    } catch {
      // Conversation history is optional; questions still work without it.
    }
  }, [token]);

  useEffect(() => {
    if (token) loadConversations();
  }, [token, loadConversations]);

  useEffect(() => {
    if (endRef.current && typeof endRef.current.scrollIntoView === 'function') {
      endRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [messages.length, loading]);

  async function ask(rawQuestion) {
    const trimmed = String(rawQuestion ?? '').trim();
    if (!token || !trimmed || loading) return;
    setLoading(true);
    setError(null);
    setMessages((previous) => [
      ...previous,
      { id: `user-${Date.now()}`, role: 'user', content: trimmed },
    ]);
    setQuestion('');
    try {
      const response = await askIntelligence(
        {
          question: trimmed,
          conversationId: conversationId || undefined,
          matchId: matchId || undefined,
        },
        token,
      );
      setMessages((previous) => [
        ...previous,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: response?.answer ?? '',
          response,
        },
      ]);
      if (response?.conversation_id) setConversationId(response.conversation_id);
      loadConversations();
    } catch (askError) {
      setError(askError?.message || 'Cricket Intelligence is unavailable right now.');
    } finally {
      setLoading(false);
    }
  }

  async function openConversation(id) {
    if (!token || loading) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getIntelligenceConversation(id, token);
      const turns = Array.isArray(data?.conversation?.turns) ? data.conversation.turns : [];
      setConversationId(id);
      setMessages(
        turns.map((turn, index) => ({
          id: `${id}-${index}`,
          role: turn.role === 'assistant' ? 'assistant' : 'user',
          content: turn.content ?? '',
          response:
            turn.role === 'assistant'
              ? {
                  content: turn.content ?? '',
                  intent: turn.intent,
                  sources: turn.sources ?? [],
                  needs_clarification: turn.needs_clarification,
                  grounded: (turn.sources ?? []).length > 0,
                  data_available: true,
                }
              : null,
        })),
      );
    } catch (openError) {
      setError(openError?.message || 'Unable to load that conversation.');
    } finally {
      setLoading(false);
    }
  }

  function startNewConversation() {
    setConversationId(null);
    setMessages([]);
    setError(null);
    setQuestion('');
  }

  function handleSubmit(event) {
    event.preventDefault();
    ask(question);
  }

  const suggestions = matchId ? MATCH_SUGGESTIONS : GENERAL_SUGGESTIONS;

  if (!token) {
    return (
      <div className="card mt-4 p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-100">
            <BrainCircuit className="h-4 w-4" aria-hidden="true" />
          </span>
          <h3 className="font-display text-xl font-extrabold uppercase leading-none tracking-wide text-india-navy">
            Cricket Intelligence
          </h3>
        </div>
        <p className="mt-3 text-sm text-slate-500">
          <Link to="/login" className="font-semibold text-india-blue hover:underline">
            Log in as a fan
          </Link>{' '}
          to ask Krikbuzz Cricket Intelligence about live, historical, player and general cricket questions.
        </p>
      </div>
    );
  }

  return (
    <section
      aria-labelledby={matchId ? `cricket-ai-heading-${matchId}` : 'cricket-ai-heading'}
      className="card mt-4 p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-100">
            <BrainCircuit className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3
              id={matchId ? `cricket-ai-heading-${matchId}` : 'cricket-ai-heading'}
              className="font-display text-xl font-extrabold uppercase leading-none tracking-wide text-india-navy"
            >
              Cricket Intelligence
            </h3>
            <p className="mt-1.5 text-xs text-slate-500">
              Grounded in stored live, historical, player and tournament data.
            </p>
          </div>
        </div>
        {conversations.length > 0 || messages.length > 0 ? (
          <button type="button" onClick={startNewConversation} className="btn-secondary px-3 py-1.5 text-xs">
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
            New chat
          </button>
        ) : null}
      </div>

      {!compact && conversations.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Recent conversations">
          {conversations.slice(0, 6).map((conversation) => {
            const firstUser = (conversation.turns ?? []).find((turn) => turn.role === 'user');
            const active = conversation.id === conversationId;
            return (
              <button
                key={conversation.id}
                type="button"
                onClick={() => openConversation(conversation.id)}
                className={`max-w-[15rem] truncate rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-200 hover:text-indigo-700'
                }`}
              >
                {firstUser?.content || 'Cricket conversation'}
              </button>
            );
          })}
        </div>
      ) : null}

      {messages.length > 0 ? (
        <ol className="mt-4 space-y-3" aria-label="Cricket Intelligence conversation">
          {messages.map((message) =>
            message.role === 'user' ? (
              <li key={message.id} className="flex justify-end">
                <p className="max-w-[85%] rounded-xl rounded-br-sm bg-india-blue px-3.5 py-2.5 text-sm text-white">
                  {message.content}
                </p>
              </li>
            ) : (
              <li key={message.id} className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
                <IntelligenceAnswerBody response={message.response} />
              </li>
            ),
          )}
          <li ref={endRef} aria-hidden="true" />
        </ol>
      ) : null}

      {loading ? (
        <p className="mt-3 text-sm text-slate-500" role="status">
          Checking Krikbuzz cricket data...
        </p>
      ) : null}

      {error ? (
        <p className="mt-3 text-sm text-rose-600" role="alert">
          {error}
        </p>
      ) : null}

      <form className="mt-4 space-y-3" onSubmit={handleSubmit}>
        <label htmlFor={matchId ? `cricket-ai-input-${matchId}` : 'cricket-ai-input'} className="sr-only">
          Ask Cricket Intelligence a question
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id={matchId ? `cricket-ai-input-${matchId}` : 'cricket-ai-input'}
            type="text"
            value={question}
            maxLength={500}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask about live matches, results, players, points tables or cricket rules..."
            className="input-light min-w-0 flex-1"
          />
          <button
            type="submit"
            disabled={loading || question.trim().length === 0}
            className="btn-primary px-4 py-2"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {loading ? 'Asking...' : 'Ask AI'}
          </button>
        </div>
      </form>

      <div className="mt-3 flex flex-wrap gap-2">
        {suggestions.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            disabled={loading}
            onClick={() => ask(suggestion)}
            className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Sparkles className="mr-1 inline h-3 w-3" aria-hidden="true" />
            {suggestion}
          </button>
        ))}
      </div>

      {messages.length > 0 && !loading
        ? messages
            .filter((message) => message.role === 'assistant' && message.response?.options?.length)
            .slice(-1)
            .map((message) => (
              <div key={`options-${message.id}`} className="mt-3 flex flex-wrap gap-2">
                {message.response.options.map((option, index) => (
                  <button
                    key={`${optionLabel(option)}-${index}`}
                    type="button"
                    onClick={() => ask(optionQuestion(option))}
                    className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 transition hover:bg-sky-100"
                  >
                    {optionLabel(option)}
                  </button>
                ))}
              </div>
            ))
        : null}

      <p className="mt-3 text-xs text-slate-400">
        Answers use stored Krikbuzz data and verified cricket references only. When data is unavailable,
        Cricket Intelligence says so instead of guessing.
      </p>
    </section>
  );
}
