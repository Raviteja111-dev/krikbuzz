import { formatDeliveryPosition } from '../../utils/format.js';

function deliveryLabel(event, commentary) {
  if (event.wicket) return 'W';
  if (event.extra_type === 'wide') return 'wd';
  if (event.extra_type === 'no_ball') return 'nb';
  if (event.extra_type === 'bye') return `${event.extras ?? 0}b`;
  if (event.extra_type === 'leg_bye') return `${event.extras ?? 0}lb`;
  return String(event.runs ?? 0);
}

export default function LiveBallFeed({ events, commentaryBySeq }) {
  if (!Array.isArray(events) || events.length === 0) return null;
  const visible = events.slice(-8).reverse();

  return (
    <div className="card mt-4 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-pitch-300">
          Ball-by-ball
        </h3>
        <span className="text-xs text-slate-500">Newest first</span>
      </div>
      <ol aria-label="Live ball feed" className="mt-3 space-y-2">
        {visible.map((event) => {
          const commentary = commentaryBySeq?.[event.seq] ?? event.commentary ?? '';
          return (
            <li
              key={`${event.seq}-${event.innings ?? 1}`}
              className="flex items-start gap-3 rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2 text-sm"
            >
              <span className="mt-0.5 shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
                {formatDeliveryPosition(event.innings ?? 1, event.over, event.ball)}
              </span>
              <span
                className={`mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                  event.wicket
                    ? 'bg-rose-500/20 text-rose-200'
                    : 'bg-pitch-500/15 text-pitch-200'
                }`}
              >
                {deliveryLabel(event, commentary)}
              </span>
              <p className="min-w-0 text-slate-300">
                <span className="text-slate-500">#{event.seq}</span>{' '}
                {event.batter} — {commentary}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
