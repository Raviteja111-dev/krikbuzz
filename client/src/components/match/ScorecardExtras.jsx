function hasValue(value) {
  return value !== null && value !== undefined;
}

export default function ScorecardExtras({ scorecard }) {
  if (!scorecard || typeof scorecard !== 'object') return null;
  const extras = scorecard.extras ?? null;
  const powerplay = scorecard.powerplay ?? null;
  const fallOfWickets = Array.isArray(scorecard.fall_of_wickets)
    ? scorecard.fall_of_wickets
    : [];
  const partnerships = Array.isArray(scorecard.partnerships)
    ? scorecard.partnerships
    : [];
  const didNotBat = Array.isArray(scorecard.did_not_bat) ? scorecard.did_not_bat : [];

  const hasExtras = extras && Number(extras.total) > 0;
  const hasPowerplay = powerplay && hasValue(powerplay.runs);
  const hasFall = fallOfWickets.length > 0;
  const hasPartnerships = partnerships.length > 0;
  const hasDidNotBat = didNotBat.length > 0;

  if (!hasExtras && !hasPowerplay && !hasFall && !hasPartnerships && !hasDidNotBat) {
    return null;
  }

  return (
    <section aria-label="Scorecard details" className="mt-6 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {hasExtras ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-3 text-sm">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">
              Extras {extras.total}
            </p>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
              <span>Wides {extras.wides ?? 0}</span>
              <span>No balls {extras.no_balls ?? 0}</span>
              <span>Byes {extras.byes ?? 0}</span>
              <span>Leg byes {extras.leg_byes ?? 0}</span>
              <span>Penalties {extras.penalties ?? 0}</span>
            </p>
          </div>
        ) : null}

        {hasPowerplay ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-3 text-sm">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">
              Powerplay {powerplay.overs} overs
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {powerplay.runs}/{powerplay.wickets ?? 0} runs
              {Number.isFinite(Number(powerplay.run_rate))
                ? ` - run rate ${Number(powerplay.run_rate).toFixed(2)}`
                : ''}
              {powerplay.completed ? ' (complete)' : ' (in progress)'}
            </p>
          </div>
        ) : null}
      </div>

      {hasFall ? (
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
          <h5 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">
            Fall of wickets
          </h5>
          <ol className="mt-2 flex flex-wrap gap-2 text-xs text-slate-600">
            {fallOfWickets.map((entry, index) => (
              <li
                key={`${entry.wicket ?? index}-${entry.runs ?? 0}`}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5"
              >
                <span className="font-semibold text-slate-900">
                  {entry.wicket}-{entry.runs}
                </span>{' '}
                ({entry.batter}
                {entry.dismissal ? `, ${entry.dismissal}` : ''}, {entry.over} ov)
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {hasPartnerships ? (
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
          <h5 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">
            Partnerships
          </h5>
          <ul className="mt-2 space-y-1.5 text-xs text-slate-600">
            {partnerships.map((entry, index) => (
              <li key={`${entry.wicket ?? index}-${index}`} className="flex flex-wrap gap-x-2">
                <span className="font-semibold text-slate-900">
                  Wicket {entry.wicket}
                  {entry.unbroken ? ' (unbroken)' : ''}
                </span>
                <span>
                  {entry.runs} runs from {entry.balls} balls
                </span>
                {Array.isArray(entry.batters) && entry.batters.length > 0 ? (
                  <span>- {entry.batters.join(' & ')}</span>
                ) : null}
                {entry.batter_out ? (
                  <span>| out: {entry.batter_out}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {hasDidNotBat ? (
        <p className="text-xs text-slate-500">
          <span className="font-semibold text-slate-700">Did not bat:</span>{' '}
          {didNotBat.join(', ')}
        </p>
      ) : null}
    </section>
  );
}
