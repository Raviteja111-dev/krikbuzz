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

export default function ChatPanel({ matchId, lastSeq = 0, liveMessages = [], wide = false }) {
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
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-india-blue/[0.08] text-india-blue ring-1 ring-inset ring-india-blue/15">
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h3 className="font-display text-xl font-extrabold uppercase leading-none tracking-wide text-india-navy">
            Fan chat
          </h3>
          <p className="mt-1.5 text-xs text-slate-500">Reactions from the stands</p>
        </div>
      </div>

      {loading && messages.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">Loading fan chat…</p>
      ) : null}

      {error ? (
        <p className="mt-3 text-sm text-amber-700" role="alert">
          {error}
        </p>
      ) : null}

      {!loading && !error && messages.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400">
          No messages yet. Be the first to react to the match.
        </p>
      ) : null}

      {messages.length > 0 ? (
        <ul
          className={`mt-3 max-h-72 overflow-y-auto pr-1 ${
            wide ? 'grid grid-cols-1 gap-2 lg:grid-cols-2' : 'space-y-2'
          }`}
          aria-label="Chat messages"
        >
          {messages.map((message) => (
            <li
              key={message.id}
              className="rounded-xl border border-india-line bg-white px-3 py-2.5 text-sm"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold text-slate-900">{message.user}</span>
                <time
                  dateTime={message.created_at}
                  className="text-[11px] text-slate-400"
                >
                  {formatTime(message.created_at)}
                </time>
              </div>
              <p className="mt-1 break-words text-slate-600">{message.text}</p>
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
              className="input-light min-w-0 flex-1"
            />
            <button
              type="submit"
              disabled={submitting || text.trim().length === 0}
              className="btn-primary px-4 py-2"
            >
              {submitting ? 'Sending…' : 'Send'}
            </button>
          </div>
          <p className="text-xs text-slate-400">
            Messages are moderated before appearing. 5 messages per 10 seconds.
          </p>
          {submitError ? (
            <p className="text-sm text-rose-600" role="alert">
              {submitError}
            </p>
          ) : null}
        </form>
      ) : (
        <p className="mt-4 text-sm text-slate-500">
          Log in as a fan to join the chat.
        </p>
      )}
    </div>
  );
}
