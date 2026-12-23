import { useEffect, useMemo, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { useOptionalAuth } from '../../context/AuthContext.jsx';
import { getChatMessages, sendChatMessage } from '../../services/api.js';

const MAX_MESSAGES = 100;

function mergeMessages(history, liveMessages) {
  const byId = new Map();
  for (const message of history) {
    if (message?.id) byId.set(message.id, message);
  }
  for (const message of liveMessages) {
    if (message?.id) byId.set(message.id, message);
  }
  return [...byId.values()]
    .sort((left, right) => {
      const leftTime = Date.parse(left.created_at) || 0;
      const rightTime = Date.parse(right.created_at) || 0;
      if (leftTime !== rightTime) return leftTime - rightTime;
      return String(left.id).localeCompare(String(right.id));
    })
    .slice(-MAX_MESSAGES);
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function ChatPanel({ matchId, lastSeq = 0, liveMessages = [] }) {
  const auth = useOptionalAuth();
  const token = auth?.token ?? null;
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  useEffect(() => {
    if (!matchId) return undefined;
    const controller = new AbortController();
    setLoading(true);
    getChatMessages(matchId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setHistory(Array.isArray(data?.messages) ? data.messages : []);
        setError(null);
        setLoading(false);
      })
      .catch((fetchError) => {
        if (controller.signal.aborted || fetchError?.name === 'AbortError') return;
        setError(fetchError?.message || 'Chat is unavailable right now.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [matchId, lastSeq]);

  const messages = useMemo(
    () => mergeMessages(history, liveMessages),
    [history, liveMessages],
  );

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!token || !trimmed || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const data = await sendChatMessage(matchId, trimmed, token);
      if (data?.message) {
        setHistory((previous) => mergeMessages(previous, [data.message]));
      }
      setText('');
    } catch (sendError) {
      setSubmitError(sendError?.message || 'Unable to send your message.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card mt-4 p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <MessageSquare className="h-4 w-4 text-sky-300" aria-hidden="true" />
        <h3 className="text-base font-semibold text-white">Fan chat</h3>
      </div>

      {loading && messages.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400">Loading fan chat…</p>
      ) : null}

      {error ? (
        <p className="mt-3 text-sm text-amber-200" role="alert">
          {error}
        </p>
      ) : null}

      {!loading && !error && messages.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">
          No messages yet. Be the first to react to the match.
        </p>
      ) : null}

      {messages.length > 0 ? (
        <ul className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1" aria-label="Chat messages">
          {messages.map((message) => (
            <li
              key={message.id}
              className="rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2 text-sm"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold text-slate-200">{message.user}</span>
                <time
                  dateTime={message.created_at}
                  className="text-[11px] text-slate-500"
                >
                  {formatTime(message.created_at)}
                </time>
              </div>
              <p className="mt-1 break-words text-slate-300">{message.text}</p>
            </li>
          ))}
        </ul>
      ) : null}

      {token ? (
        <form className="mt-4 space-y-2" onSubmit={handleSubmit}>
          <label htmlFor={`chat-input-${matchId}`} className="sr-only">
            Chat message
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id={`chat-input-${matchId}`}
              type="text"
              value={text}
              maxLength={500}
              onChange={(changeEvent) => setText(changeEvent.target.value)}
              placeholder="Share your reaction…"
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-pitch-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting || text.trim().length === 0}
              className="inline-flex items-center justify-center rounded-xl bg-pitch-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-pitch-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Sending…' : 'Send'}
            </button>
          </div>
          <p className="text-xs text-slate-500">
            Messages are moderated before appearing. 5 messages per 10 seconds.
          </p>
          {submitError ? (
            <p className="text-sm text-rose-300" role="alert">
              {submitError}
            </p>
          ) : null}
        </form>
      ) : (
        <p className="mt-4 text-sm text-slate-400">
          Log in as a fan to join the chat.
        </p>
      )}
    </div>
  );
}
