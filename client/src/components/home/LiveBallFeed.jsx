import { useState } from 'react';
import { Radio } from 'lucide-react';
import { formatDeliveryPosition } from '../../utils/format.js';

const FILTERS = [
  { value: 'all', label: 'All', matches: () => true },
  {
    value: 'highlights',
    label: 'Highlights',
    matches: (event) => Boolean(event.wicket) || (!event.extra_type && (event.runs ?? 0) >= 4),
  },
  { value: 'overs', label: 'Overs', matches: (event) => event.ball === 6 },
  { value: 'wickets', label: 'W', matches: (event) => Boolean(event.wicket) },
  {
    value: 'sixes',
    label: '6s',
    matches: (event) => !event.extra_type && (event.runs ?? 0) === 6,
  },
  {
    value: 'fours',
    label: '4s',
    matches: (event) => !event.extra_type && (event.runs ?? 0) === 4,
  },
];

function deliveryLabel(event, commentary) {
  if (event.wicket) return 'W';
  if (event.extra_type === 'wide') return 'wd';
  if (event.extra_type === 'no_ball') return 'nb';
  if (event.extra_type === 'bye') return `${event.extras ?? 0}b`;
  if (event.extra_type === 'leg_bye') return `${event.extras ?? 0}lb`;
  return String(event.runs ?? 0);
}

export default function LiveBallFeed({ events, commentaryBySeq }) {
  const [filter, setFilter] = useState('all');
  if (!Array.isArray(events) || events.length === 0) return null;

  const activeFilter = FILTERS.find((option) => option.value === filter) ?? FILTERS[0];
  const visible = events
    .filter((event) => activeFilter.matches(event))
    .slice(-8)
    .reverse();

  return (
    <div className="card mt-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-india-line px-5 py-4 sm:px-6">
        <div>
          <h3 className="font-display text-2xl font-extrabold uppercase leading-none tracking-wide text-india-navy">
            Commentary
          </h3>
          <p className="mt-1.5 text-xs text-slate-500">Ball by ball · newest first</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-india-line bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-500">
          <Radio className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
          Live feed
        </span>
      </div>

      <div
        className="no-scrollbar flex gap-2 overflow-x-auto border-b border-india-line px-5 py-3 sm:px-6"
        role="group"
        aria-label="Filter commentary"
      >
        {FILTERS.map((option) => {
          const selected = filter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => setFilter(option.value)}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                selected
                  ? 'border-india-blue bg-india-blue text-white'
                  : 'border-india-line bg-white text-slate-600 hover:border-india-blue/40 hover:text-india-blue'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <div className="px-5 py-1 sm:px-6">
        {visible.length === 0 ? (
          <p className="py-4 text-sm text-slate-500">No deliveries match this filter yet.</p>
        ) : (
          <ol aria-label="Live ball feed" className="divide-y divide-slate-100">
            {visible.map((event) => {
              const commentary = commentaryBySeq?.[event.seq] ?? event.commentary ?? '';
              const outcomeClass = event.wicket
                ? 'border-rose-200 bg-rose-100 text-rose-700'
                : (event.runs ?? 0) >= 4
                  ? 'border-india-green/25 bg-india-green/10 text-india-green'
                  : 'border-india-line bg-white text-slate-700';
              return (
                <li
                  key={`${event.seq}-${event.innings ?? 1}`}
                  className="flex flex-wrap items-start gap-x-3 gap-y-1.5 py-3.5 text-sm sm:flex-nowrap"
                >
                  <span className="mt-0.5 shrink-0 font-mono text-xs font-semibold text-india-blue sm:w-40">
                    {formatDeliveryPosition(event.innings ?? 1, event.over, event.ball)}
                  </span>
                  <span
                    className={`mt-0.5 shrink-0 rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${outcomeClass}`}
                  >
                    {deliveryLabel(event, commentary)}
                  </span>
                  <p className="min-w-0 flex-1 basis-full leading-relaxed text-slate-600 sm:basis-auto">
                    <span className="font-mono text-[11px] text-slate-400">#{event.seq}</span>{' '}
                    <span className="font-semibold text-slate-900">
                      {event.batter} — {commentary}
                    </span>
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
