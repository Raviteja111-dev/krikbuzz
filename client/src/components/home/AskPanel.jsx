import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useOptionalAuth } from '../../context/AuthContext.jsx';
import { askMatchQuestion } from '../../services/api.js';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'What is the current score?',
  'What is the current run rate?',
  'How many wickets have fallen?',
  'How many boundaries have been hit?',
];

export default function AskPanel({ matchId }) {
  const auth = useOptionalAuth();
  const token = auth?.token ?? null;
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function ask(rawQuestion) {
    const trimmed = rawQuestion.trim();
    if (!token || !trimmed || loading) return;
    setLoading(true);
    setAnswer(null);
    setError(null);
    try {
      const data = await askMatchQuestion(matchId, trimmed, token);
      setAnswer(data?.answer ?? null);
    } catch (askError) {
      setError(askError?.message || 'Ask the Match is unavailable right now.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    ask(question);
  }

  return (
    <div className="card mt-4 p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-violet-300" aria-hidden="true" />
        <h3 className="text-base font-semibold text-white">Ask the Match</h3>
      </div>

      {token ? (
        <>
          <form className="mt-3 space-y-3" onSubmit={handleSubmit}>
            <label htmlFor={`ask-input-${matchId}`} className="sr-only">
              Ask the match a question
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id={`ask-input-${matchId}`}
                type="text"
                value={question}
                maxLength={300}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="Ask about the score, run rate, top scorer…"
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-pitch-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || question.trim().length === 0}
                className="inline-flex items-center justify-center rounded-xl bg-pitch-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-pitch-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? 'Asking…' : 'Ask'}
              </button>
            </div>
          </form>

          <div className="mt-3 flex flex-wrap gap-2">
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                disabled={loading}
                onClick={() => {
                  setQuestion(suggestion);
                  ask(suggestion);
                }}
                className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300 transition hover:border-violet-400/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {suggestion}
              </button>
            ))}
          </div>

          {loading ? (
            <p className="mt-3 text-sm text-slate-400" role="status">
              Checking the match data…
            </p>
          ) : null}

          {answer ? (
            <p
              className="mt-3 rounded-xl border border-violet-400/20 bg-violet-500/10 px-3 py-2 text-sm text-slate-100"
              role="status"
            >
              {answer}
            </p>
          ) : null}

          {error ? (
            <p className="mt-3 text-sm text-rose-300" role="alert">
              {error}
            </p>
          ) : null}

          <p className="mt-3 text-xs text-slate-500">
            Answers use live match data only. Unsupported questions get an honest refusal.
          </p>
        </>
      ) : (
        <p className="mt-3 text-sm text-slate-400">
          Log in as a fan to ask the match a question.
        </p>
      )}
    </div>
  );
}
