import { CircleDot, RefreshCw } from 'lucide-react';
import { useExternalMatchDetail } from '../../hooks/useExternalMatchDetail.js';
import { formatMatchStatus } from '../../utils/format.js';
import { formatExternalDateTime } from '../../utils/externalFormat.js';
import {
  CricketDataSourceBadge,
  ExternalProviderNotice,
} from './ExternalProviderNotice.jsx';

function formatNumber(value, digits = 2) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : (0).toFixed(digits);
}

function StatTable({ title, rows, emptyLabel, columns, renderRow }) {
  return (
    <div className="min-w-0">
      <h4 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">{title}</h4>
      <div className="mt-2 overflow-x-auto rounded-xl border border-white/10 bg-white/[0.015]">
        <table aria-label={title} className="w-full min-w-[24rem] text-left text-sm">
          <thead className="bg-white/[0.03] text-xs uppercase tracking-wide text-slate-500">
            <tr>
              {columns.map((column) => (
                <th
                  key={column.label}
                  scope="col"
                  className={`px-3 py-2 font-medium ${column.align ?? ''}`}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-3 text-sm text-slate-500">
                  {emptyLabel}
                </td>
              </tr>
            ) : (
              rows.map((row, index) => (
                <tr key={`${row.name}-${index}`} className="text-slate-200">
                  {renderRow(row)}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ScorecardInnings({ innings }) {
  const title = innings?.inning || 'Innings';
  const batting = Array.isArray(innings?.batting) ? innings.batting : [];
  const bowling = Array.isArray(innings?.bowling) ? innings.bowling : [];
  return (
    <section aria-label={`${title} scorecard`} className="mt-6">
      <h4 className="font-display text-xl font-bold uppercase tracking-wide text-white">{title}</h4>
      <div className="mt-3 grid gap-5 lg:grid-cols-2">
        <StatTable
          title={`${title} batting`}
          rows={batting}
          emptyLabel="No batting statistics available."
          columns={[
            { label: 'Batter' },
            { label: 'R', align: 'text-right' },
            { label: 'B', align: 'text-right' },
            { label: '4s', align: 'text-right' },
            { label: '6s', align: 'text-right' },
            { label: 'SR', align: 'text-right' },
          ]}
          renderRow={(batter) => (
            <>
              <td className="px-3 py-2 font-medium text-white">{batter.name}</td>
              <td className="px-3 py-2 text-right font-semibold">{batter.runs}</td>
              <td className="px-3 py-2 text-right">{batter.balls}</td>
              <td className="px-3 py-2 text-right">{batter.fours}</td>
              <td className="px-3 py-2 text-right">{batter.sixes}</td>
              <td className="px-3 py-2 text-right font-mono">
                {formatNumber(batter.strike_rate)}
              </td>
            </>
          )}
        />
        <StatTable
          title={`${title} bowling`}
          rows={bowling}
          emptyLabel="No bowling statistics available."
          columns={[
            { label: 'Bowler' },
            { label: 'O', align: 'text-right' },
            { label: 'R', align: 'text-right' },
            { label: 'W', align: 'text-right' },
            { label: 'Econ', align: 'text-right' },
          ]}
          renderRow={(bowler) => (
            <>
              <td className="px-3 py-2 font-medium text-white">{bowler.name}</td>
              <td className="px-3 py-2 text-right font-mono">{bowler.overs}</td>
              <td className="px-3 py-2 text-right">{bowler.runs}</td>
              <td className="px-3 py-2 text-right font-semibold">{bowler.wickets}</td>
              <td className="px-3 py-2 text-right font-mono">{formatNumber(bowler.economy)}</td>
            </>
          )}
        />
      </div>
    </section>
  );
}

function CommentaryList({ commentaryResult, match }) {
  const deliveries = Array.isArray(commentaryResult?.commentary)
    ? commentaryResult.commentary
    : Array.isArray(match?.commentary)
      ? match.commentary
      : [];

  if (deliveries.length > 0) {
    return (
      <ol className="mt-3 space-y-2" aria-label="Ball-by-ball commentary">
        {deliveries.map((delivery, index) => (
          <li
            key={`${delivery.id ?? 'delivery'}-${index}`}
            className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.015] px-3 py-2.5 text-sm"
          >
            <span className="metric mt-0.5 shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-xs text-slate-200">
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="text-slate-200">{delivery.commentary || 'Delivery update'}</p>
              <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-500">
                {delivery.over ? <span>{delivery.over} ov</span> : null}
                {delivery.batter ? <span>{delivery.batter}</span> : null}
                {delivery.bowler ? <span>vs {delivery.bowler}</span> : null}
                <span>
                  {delivery.runs ?? 0} run{delivery.runs === 1 ? '' : 's'}
                  {delivery.wickets ? ` · ${delivery.wickets} wicket` : ''}
                </span>
              </p>
            </div>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <p className="mt-3 rounded-xl border border-white/10 bg-white/[0.015] px-4 py-3 text-sm text-slate-400">
      Ball-by-ball commentary is not available for this match from CricketData API.
    </p>
  );
}

export default function ExternalMatchDetail({ matchId }) {
  const { status, match, provider, scorecard, commentary, error, retry } =
    useExternalMatchDetail(matchId);

  return (
    <section
      id="external-match-detail"
      aria-labelledby="external-match-detail-heading"
      className="container-page scroll-mt-20 py-8 sm:py-12"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Real cricket data</p>
          <h2 id="external-match-detail-heading" className="section-title mt-2">
            Match scorecard
          </h2>
        </div>
        <CricketDataSourceBadge />
      </div>

      {status === 'loading' ? (
        <div className="card mt-6 p-6 sm:p-8" role="status" aria-busy="true">
          <div className="flex items-center gap-3">
            <CircleDot className="h-5 w-5 text-signal-cyan" aria-hidden="true" />
            <p className="text-sm text-slate-300">Loading real match details…</p>
          </div>
        </div>
      ) : null}

      {status === 'not-found' ? (
        <div className="card mt-6 p-6 sm:p-8">
          <h3 className="text-base font-semibold text-white">Real match not found</h3>
          <p className="mt-1.5 text-sm text-slate-400">
            This external match is not stored on the server any more.
          </p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="card mt-6 p-6 sm:p-8" role="alert">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-white">
                Unable to load real match details
              </h3>
              <p className="mt-1.5 text-sm text-slate-400">
                {error || 'The CricketData scorecard could not be loaded right now.'}
              </p>
            </div>
            <button type="button" onClick={retry} className="btn-secondary shrink-0">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry real match
            </button>
          </div>
        </div>
      ) : null}

      {status === 'ready' && match ? (
        <>
          <ExternalProviderNotice provider={provider} stale={match.stale} />
          <article
            className="card-elevated mt-6 overflow-hidden"
            data-testid={`external-match-detail-${match.id}`}
          >
            <div className="border-b border-white/10 bg-card-spot p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`badge ${
                    match.status === 'live'
                      ? 'border-pitch-400/30 bg-pitch-500/10 text-pitch-200'
                      : match.status === 'upcoming'
                        ? 'border-signal-cyan/25 bg-signal-100/10 text-signal-cyan'
                        : ''
                  }`}
                >
                  {formatMatchStatus(match.status)}
                </span>
                <CricketDataSourceBadge />
              </div>
              <h3 className="mt-3 font-display text-2xl font-bold uppercase leading-none tracking-wide text-white sm:text-3xl">
                {match.name}
              </h3>
              <p className="mt-2 text-sm text-slate-400">
                {match.team1}
                {match.team2 ? ` vs ${match.team2}` : ''}
                {match.match_type ? ` · ${String(match.match_type).toUpperCase()}` : ''}
              </p>
              {match.provider_status ? (
                <p className="mt-1 text-sm text-slate-300">{match.provider_status}</p>
              ) : null}
              {match.venue ? <p className="mt-1 text-xs text-slate-500">{match.venue}</p> : null}
              <p className="mt-3 text-xs text-slate-500">
                Last updated {formatExternalDateTime(match.last_provider_sync_at)}
              </p>

              {Array.isArray(match.score) && match.score.length > 0 ? (
                <dl className="mt-5 grid gap-2 sm:grid-cols-2">
                  {match.score.map((score, index) => (
                    <div
                      key={`${score.inning ?? score.team ?? index}-${index}`}
                      className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3"
                    >
                      <dt className="text-xs uppercase tracking-wide text-slate-400">
                        {score.team || score.inning || 'Innings'}
                      </dt>
                      <dd className="metric mt-1 text-xl font-semibold text-white">
                        {score.runs ?? 0}/{score.wickets ?? 0}{' '}
                        <span className="font-mono text-xs font-normal text-slate-400">
                          ({score.overs ?? '0'} ov)
                        </span>
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="mt-4 text-sm text-slate-400">Score not published yet.</p>
              )}
            </div>

            <div className="p-5 sm:p-6">
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
                Scorecard
              </h3>
              {Array.isArray(scorecard?.scorecard?.innings) &&
              scorecard.scorecard.innings.length > 0
                ? scorecard.scorecard.innings.map((innings, index) => (
                    <ScorecardInnings key={`${innings.inning}-${index}`} innings={innings} />
                  ))
                : Array.isArray(match.scorecard?.innings) && match.scorecard.innings.length > 0
                  ? match.scorecard.innings.map((innings, index) => (
                      <ScorecardInnings key={`${innings.inning}-${index}`} innings={innings} />
                    ))
                  : (
                      <p className="mt-3 rounded-xl border border-white/10 bg-white/[0.015] px-4 py-3 text-sm text-slate-400">
                        Detailed scorecard statistics are not available for this match.
                      </p>
                    )}

              <div className="mt-8">
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
                  Ball-by-ball commentary
                </h3>
                <CommentaryList commentaryResult={commentary} match={match} />
              </div>
            </div>
          </article>
        </>
      ) : null}
    </section>
  );
}
