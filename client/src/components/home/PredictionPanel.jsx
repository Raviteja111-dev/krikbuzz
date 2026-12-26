import { useCallback, useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import { useOptionalAuth } from '../../context/AuthContext.jsx';
import {
  getMyPredictions,
  getPredictionTarget,
  submitPrediction,
} from '../../services/api.js';

const BUCKETS = [
  { value: '0-5', label: '0–5 runs' },
  { value: '6-10', label: '6–10 runs' },
  { value: '11+', label: '11+ runs' },
];

function targetKey(target) {
  return `${target.innings}-${target.over}`;
}

function statusLabel(status) {
  if (status === 'scored') return 'Scored';
  if (status === 'void') return 'Void';
  return 'Pending';
}

export default function PredictionPanel({ matchId, lastSeq = 0 }) {
  const auth = useOptionalAuth();
  const token = auth?.token ?? null;
  const [targets, setTargets] = useState({ loading: true, error: null, data: null });
  const [selectedKey, setSelectedKey] = useState('');
  const [bucket, setBucket] = useState('6-10');
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [submitNotice, setSubmitNotice] = useState(null);

  useEffect(() => {
    if (!matchId) return undefined;
    const controller = new AbortController();
    setTargets((previous) => ({ ...previous, loading: true, error: null }));
    getPredictionTarget(matchId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setTargets({ loading: false, error: null, data });
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return;
        setTargets({
          loading: false,
          error: error?.message || 'Prediction targets are unavailable.',
          data: null,
        });
      });
    return () => controller.abort();
  }, [matchId, lastSeq]);

  useEffect(() => {
    const available = targets.data?.targets ?? [];
    if (available.length === 0) {
      setSelectedKey('');
      return;
    }
    if (!available.some((target) => targetKey(target) === selectedKey)) {
      setSelectedKey(targetKey(available[0]));
    }
  }, [targets.data, selectedKey]);

  const loadHistory = useCallback(
    async (signal) => {
      if (!matchId || !token) {
        setHistory([]);
        setHistoryError(null);
        return;
      }
      try {
        const data = await getMyPredictions(matchId, token, signal);
        if (signal?.aborted) return;
        setHistory(Array.isArray(data?.predictions) ? data.predictions : []);
        setHistoryError(null);
      } catch (error) {
        if (signal?.aborted || error?.name === 'AbortError') return;
        setHistoryError(error?.message || 'Unable to load your predictions.');
      }
    },
    [matchId, token],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadHistory(controller.signal);
    return () => controller.abort();
  }, [loadHistory, lastSeq]);

  const availableTargets = targets.data?.targets ?? [];
  const selectedTarget =
    availableTargets.find((target) => targetKey(target) === selectedKey) ??
    availableTargets[0] ??
    null;

  async function handleSubmit(event) {
    event.preventDefault();
    if (!token || !selectedTarget || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    setSubmitNotice(null);
    try {
      await submitPrediction(
        matchId,
        {
          innings: selectedTarget.innings,
          over: selectedTarget.over,
          bucket,
        },
        token,
      );
      setSubmitNotice(
        `Prediction saved for innings ${selectedTarget.innings}, over ${selectedTarget.over}.`,
      );
      const controller = new AbortController();
      await loadHistory(controller.signal);
      try {
        const data = await getPredictionTarget(matchId, controller.signal);
        setTargets({ loading: false, error: null, data });
      } catch {
        // A refresh failure should not discard the successful prediction notice.
      }
    } catch (error) {
      setSubmitError(error?.message || 'Unable to save your prediction.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card mt-4 p-5 sm:p-6">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-india-blue/[0.08] text-india-blue ring-1 ring-inset ring-india-blue/15">
          <Target className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h3 className="font-display text-xl font-extrabold uppercase leading-none tracking-wide text-india-navy">
            Predict the next over
          </h3>
          <p className="mt-1.5 text-xs text-slate-500">Call the runs · earn fan points</p>
        </div>
      </div>

      {targets.loading && !targets.data ? (
        <p className="mt-3 text-sm text-slate-500">Loading prediction targets…</p>
      ) : null}

      {targets.error ? (
        <p className="mt-3 text-sm text-amber-700" role="alert">
          {targets.error}
        </p>
      ) : null}

      {!targets.loading && targets.data && availableTargets.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">
          Predictions are closed until the next over is available.
        </p>
      ) : null}

      {availableTargets.length > 0 && !token ? (
        <p className="mt-3 text-sm text-slate-500">
          Log in as a fan to predict the next over and earn points.
        </p>
      ) : null}

      {token && availableTargets.length > 0 ? (
        <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
          <fieldset>
            <legend className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              Target over
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {availableTargets.map((target) => {
                const key = targetKey(target);
                const selected = selectedKey === key;
                return (
                  <label
                    key={key}
                    className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm transition ${
                      selected
                        ? 'border-india-blue bg-india-blue/[0.07] font-semibold text-india-blue'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-india-blue/40 hover:text-india-navy'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`prediction-target-${matchId}`}
                      className="sr-only"
                      value={key}
                      checked={selected}
                      onChange={() => setSelectedKey(key)}
                    />
                    Innings {target.innings} · Over {target.over}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              Runs in this over
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {BUCKETS.map((option) => {
                const selected = bucket === option.value;
                return (
                  <label
                    key={option.value}
                    className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm transition ${
                      selected
                        ? 'border-india-blue bg-india-blue/[0.07] font-semibold text-india-blue'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-india-blue/40 hover:text-india-navy'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`prediction-bucket-${matchId}`}
                      className="sr-only"
                      value={option.value}
                      checked={selected}
                      onChange={() => setBucket(option.value)}
                    />
                    {option.label}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={submitting || !selectedTarget}
              className="btn-primary px-4 py-2"
            >
              {submitting ? 'Saving…' : 'Lock prediction'}
            </button>
            <p className="text-xs text-slate-400">
              Exact bucket 10 pts · adjacent 3 pts · void if the over is not bowled
            </p>
          </div>

          {submitError ? (
            <p className="text-sm text-rose-600" role="alert">
              {submitError}
            </p>
          ) : null}
          {submitNotice ? (
            <p className="text-sm font-medium text-emerald-700" role="status">
              {submitNotice}
            </p>
          ) : null}
        </form>
      ) : null}

      {token ? (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            Your predictions
          </h4>
          {historyError ? (
            <p className="mt-2 text-sm text-amber-700" role="alert">
              {historyError}
            </p>
          ) : null}
          {history.length === 0 ? (
            <p className="mt-2 text-sm text-slate-400">No predictions yet.</p>
          ) : (
            <ul className="mt-2 space-y-2" aria-label="Your predictions">
              {history.slice(-8).reverse().map((prediction) => (
                <li
                  key={prediction.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2 text-sm"
                >
                  <span className="text-slate-700">
                    Inn {prediction.innings} · Over {prediction.over} · {prediction.bucket} runs
                  </span>
                  <span className="text-xs text-slate-500">
                    {statusLabel(prediction.status)}
                    {prediction.status === 'scored'
                      ? ` · ${prediction.actual_runs} runs · ${prediction.points} pts`
                      : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
