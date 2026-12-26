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
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-india-blue/[0.08] text-india-blue ring-1 ring-inset ring-india-blue/15">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h3 className="font-display text-xl font-extrabold uppercase leading-none tracking-wide text-india-navy">
            Ask the Match
          </h3>
          <p className="mt-1.5 text-xs text-slate-500">Grounded in live match data</p>
        </div>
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
                className="input-light min-w-0 flex-1"
              />
              <button type="submit" disabled={loading || question.trim().length === 0} className="btn-primary px-4 py-2">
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
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 transition hover:border-india-blue/40 hover:bg-india-blue/[0.06] hover:text-india-blue disabled:cursor-not-allowed disabled:opacity-60"
              >
                {suggestion}
              </button>
            ))}
          </div>

          {loading ? (
            <p className="mt-3 text-sm text-slate-500" role="status">
              Checking the match data…
            </p>
          ) : null}

          {answer ? (
            <p
              className="mt-3 rounded-xl border border-india-blue/20 bg-india-blue/[0.06] px-3.5 py-3 text-sm text-slate-800"
              role="status"
            >
              {answer}
            </p>
          ) : null}

          {error ? (
            <p className="mt-3 text-sm text-rose-600" role="alert">
              {error}
            </p>
          ) : null}

          <p className="mt-3 text-xs text-slate-400">
            Answers use live match data only. Unsupported questions get an honest refusal.
          </p>
        </>
      ) : (
        <p className="mt-3 text-sm text-slate-500">
          Log in as a fan to ask the match a question.
        </p>
      )}
    </div>
  );
}
