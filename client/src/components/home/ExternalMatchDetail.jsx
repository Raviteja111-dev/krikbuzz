import { Link } from 'react-router-dom';
import { CircleDot, RefreshCw } from 'lucide-react';
import { useExternalMatchDetail } from '../../hooks/useExternalMatchDetail.js';
import { formatMatchStatus } from '../../utils/format.js';
import { formatExternalDateTime } from '../../utils/externalFormat.js';
import MatchAnalyticsPanel from '../match/MatchAnalyticsPanel.jsx';
import MatchShareButton from '../match/MatchShareButton.jsx';
import FollowMatchButton from '../match/FollowMatchButton.jsx';
import ScorecardExtras from '../match/ScorecardExtras.jsx';
import CricketIntelligencePanel from '../intelligence/CricketIntelligencePanel.jsx';
import {
  CricketDataSourceBadge,
  ExternalSourceBadge,
  ExternalProviderNotice,
} from './ExternalProviderNotice.jsx';

function formatNumber(value, digits = 2) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : (0).toFixed(digits);
}

function StatTable({ title, rows, emptyLabel, columns, renderRow }) {
  return (
    <div className="min-w-0">
      <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">{title}</h4>
      <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table aria-label={title} className="w-full min-w-[24rem] text-left text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              {columns.map((column) => (
                <th
                  key={column.label}
                  scope="col"
                  className={`border-b border-slate-200 px-3 py-2 font-semibold ${column.align ?? ''}`}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-3 text-sm text-slate-500">
                  {emptyLabel}
                </td>
              </tr>
            ) : (
              rows.map((row, index) => (
                <tr key={`${row.name}-${index}`} className="text-slate-700">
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
      <h4 className="font-display text-xl font-bold uppercase tracking-wide text-slate-900">{title}</h4>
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
              <td className="px-3 py-2 font-medium text-slate-900">
                <Link
                  to={`/players/${encodeURIComponent(batter.name)}`}
                  className="hover:text-india-blue hover:underline"
                >
                  {batter.name}
                </Link>
                {batter.dismissal ? (
                  <span className="mt-0.5 block text-[11px] font-normal text-slate-500">
                    {batter.dismissal}
                  </span>
                ) : null}
              </td>
              <td className="px-3 py-2 text-right font-semibold text-slate-900">{batter.runs}</td>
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
              <td className="px-3 py-2 font-medium text-slate-900">
                <Link
                  to={`/players/${encodeURIComponent(bowler.name)}`}
                  className="hover:text-india-blue hover:underline"
                >
                  {bowler.name}
                </Link>
                {bowler.maidens > 0 || bowler.wides > 0 || bowler.no_balls > 0 ? (
                  <span className="mt-0.5 block text-[11px] font-normal text-slate-500">
                    {bowler.maidens > 0 ? `${bowler.maidens} maidens` : ''}
                    {bowler.maidens > 0 && (bowler.wides > 0 || bowler.no_balls > 0) ? ' - ' : ''}
                    {bowler.wides > 0 ? `${bowler.wides} wd` : ''}
                    {bowler.wides > 0 && bowler.no_balls > 0 ? ' ' : ''}
                    {bowler.no_balls > 0 ? `${bowler.no_balls} nb` : ''}
                  </span>
                ) : null}
              </td>
              <td className="px-3 py-2 text-right font-mono">{bowler.overs}</td>
              <td className="px-3 py-2 text-right">{bowler.runs}</td>
              <td className="px-3 py-2 text-right font-semibold text-slate-900">{bowler.wickets}</td>
              <td className="px-3 py-2 text-right font-mono">{formatNumber(bowler.economy)}</td>
            </>
          )}
        />
      </div>
      <ScorecardExtras scorecard={innings} />
    </section>
  );
}

function CommentaryList({ commentaryResult, match, provider }) {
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
            className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2.5 text-sm"
          >
            <span className="mt-0.5 shrink-0 rounded-md bg-sky-50 px-2 py-0.5 font-mono text-xs text-sky-700 ring-1 ring-inset ring-sky-100">
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="text-slate-800">{delivery.commentary || 'Delivery update'}</p>
              <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-400">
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
    <p className="mt-3 rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3 text-sm text-slate-500">
      {(provider?.active_provider_name ?? provider?.name ?? 'CricketData API') === 'OpenCricket API'
        ? 'Ball-by-ball commentary is not available from the OpenCricket API plan.'
        : 'Ball-by-ball commentary is not available for this match from CricketData API.'}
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
        <ExternalSourceBadge provider={provider} />
      </div>

      {status === 'loading' ? (
        <div className="card mt-6 p-6 sm:p-8" role="status" aria-busy="true">
          <div className="flex items-center gap-3">
            <CircleDot className="h-5 w-5 text-sky-500" aria-hidden="true" />
            <p className="text-sm text-slate-600">Loading real match details…</p>
          </div>
        </div>
      ) : null}

      {status === 'not-found' ? (
        <div className="card mt-6 p-6 sm:p-8">
          <h3 className="text-base font-bold text-slate-900">Real match not found</h3>
          <p className="mt-1.5 text-sm text-slate-500">
            This external match is not stored on the server any more.
          </p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="card mt-6 p-6 sm:p-8" role="alert">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Unable to load real match details
              </h3>
              <p className="mt-1.5 text-sm text-slate-500">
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
            <div className="relative overflow-hidden border-b border-night-800 bg-night-950 p-5 text-white sm:p-6">
              <div className="absolute inset-y-0 right-0 w-2/3 bg-stadium-light opacity-60" aria-hidden="true" />
              <div className="relative">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`badge ${
                      match.status === 'live'
                        ? 'border-pitch-400/30 bg-pitch-500/15 text-pitch-200'
                        : match.status === 'upcoming'
                          ? 'border-sky-400/25 bg-sky-500/15 text-sky-200'
                          : 'border-white/15 bg-white/5 text-slate-200'
                    }`}
                  >
                    {formatMatchStatus(match.status)}
                  </span>
                  <ExternalSourceBadge provider={provider} />
                </div>
                <h3 className="mt-3 font-display text-2xl font-bold uppercase leading-none tracking-wide text-white sm:text-3xl">
                  {match.name}
                </h3>
                <p className="mt-2 text-sm text-slate-300">
                  {match.team1}
                  {match.team2 ? ` vs ${match.team2}` : ''}
                  {match.match_type ? ` · ${String(match.match_type).toUpperCase()}` : ''}
                </p>
                {match.provider_status ? (
                  <p className="mt-1 text-sm font-medium text-emerald-200">{match.provider_status}</p>
                ) : null}
                {match.venue ? <p className="mt-1 text-xs text-slate-400">{match.venue}</p> : null}
                <p className="mt-3 text-xs text-slate-400">
                  Last updated {formatExternalDateTime(match.last_provider_sync_at)}
                </p>

                {Array.isArray(match.score) && match.score.length > 0 ? (
                  <dl className="mt-5 grid gap-2 sm:grid-cols-2">
                    {match.score.map((score, index) => (
                      <div
                        key={`${score.inning ?? score.team ?? index}-${index}`}
                        className="rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-3 backdrop-blur"
                      >
                        <dt className="text-[11px] uppercase tracking-wider text-slate-300">
                          {score.team || score.inning || 'Innings'}
                        </dt>
                        <dd className="mt-1 font-mono text-xl font-bold text-white">
                          {score.runs ?? 0}/{score.wickets ?? 0}{' '}
                          <span className="font-mono text-xs font-normal text-slate-300">
                            ({score.overs ?? '0'} ov)
                          </span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="mt-4 text-sm text-slate-300">Score not published yet.</p>
                )}

                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <FollowMatchButton source="external" matchId={match.id} />
                  <MatchShareButton source="external" matchId={match.id} />
                  <Link
                    to="/intelligence"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/10"
                  >
                    Ask Cricket AI
                  </Link>
                </div>
              </div>
            </div>

            <div className="p-5 sm:p-6">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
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
                      <p className="mt-3 rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3 text-sm text-slate-500">
                        Detailed scorecard statistics are not available for this match.
                      </p>
                    )}

              <div className="mt-8">
                <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  Ball-by-ball commentary
                </h3>
                <CommentaryList
                  commentaryResult={commentary}
                  match={match}
                  provider={provider}
                />
              </div>
            </div>
          </article>
          <MatchAnalyticsPanel
            source="external"
            matchId={match.id}
            refreshKey={match.last_provider_sync_at ?? null}
          />
          <CricketIntelligencePanel matchId={match.id} compact />
        </>
      ) : null}
    </section>
  );
}
