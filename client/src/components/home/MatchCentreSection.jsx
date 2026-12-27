import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleDot, Radio, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useMatches } from '../../hooks/useMatches.js';
import { useMatchSocket } from '../../hooks/useMatchSocket.js';
import MatchScoreboard, { MatchScoreboardPlaceholder } from './MatchScoreboard.jsx';
import LiveBallFeed from './LiveBallFeed.jsx';
import PredictionPanel from './PredictionPanel.jsx';
import LeaderboardPanel from './LeaderboardPanel.jsx';
import ChatPanel from './ChatPanel.jsx';
import AskPanel from './AskPanel.jsx';
import InningsSummaryPanel from './InningsSummaryPanel.jsx';
import Match3DView from '../match/Match3DView.jsx';
import MatchAnalyticsPanel from '../match/MatchAnalyticsPanel.jsx';
import CricketIntelligencePanel from '../intelligence/CricketIntelligencePanel.jsx';

const MAX_FEED_EVENTS = 60;

function mergeFeedEvent(previous, event) {
  const next = [...previous.filter((item) => item.seq !== event.seq), event];
  next.sort((left, right) => left.seq - right.seq);
  return next.slice(-MAX_FEED_EVENTS);
}

function initialFeedEvents(match) {
  if (!Array.isArray(match?.recent_balls)) return [];
  return match.recent_balls
    .map((ball) => ({
      type: 'ball',
      seq: ball.seq,
      matchId: match.id,
      game_no: ball.game_no,
      innings: ball.innings,
      over: ball.over,
      ball: ball.ball,
      batter: ball.batter,
      bowler: ball.bowler,
      runs: ball.runs ?? ball.total_runs ?? 0,
      batter_runs: ball.batter_runs ?? 0,
      extras: ball.extra_runs ?? 0,
      extra_type: ball.extra_type ?? null,
      total_runs: ball.total_runs ?? ball.runs ?? 0,
      wicket: Boolean(ball.is_wicket),
      wicket_type: ball.wicket_type ?? null,
      commentary: ball.commentary ?? '',
      created_at: ball.created_at,
    }))
    .slice(-MAX_FEED_EVENTS);
}

function MatchCentreMatch({
  match,
  refresh,
  createSocket,
  reconnectBaseMs,
  reconnectMaxMs,
  show3D = false,
}) {
  const [feedEvents, setFeedEvents] = useState(() => initialFeedEvents(match));
  const [commentaryBySeq, setCommentaryBySeq] = useState({});
  const [chatMessages, setChatMessages] = useState([]);
  const [leaderboard, setLeaderboard] = useState(null);
  const [inningsSummaries, setInningsSummaries] = useState([]);

  const handleSocketEvent = useCallback(
    (event) => {
      if (!event || typeof event !== 'object') return;
      if (event.type === 'ball') {
        setFeedEvents((previous) => mergeFeedEvent(previous, event));
        refresh();
      } else if (event.type === 'commentary') {
        setCommentaryBySeq((previous) => ({ ...previous, [event.seq]: event.text }));
        setFeedEvents((previous) =>
          previous.map((item) =>
            item.seq === event.seq ? { ...item, commentary: event.text } : item,
          ),
        );
      } else if (event.type === 'chat' && event.message) {
        setChatMessages((previous) => {
          if (previous.some((message) => message.id === event.message.id)) return previous;
          return [...previous.slice(-99), event.message];
        });
      } else if (event.type === 'leaderboard') {
        setLeaderboard(Array.isArray(event.leaderboard) ? event.leaderboard : null);
      } else if (event.type === 'innings_summary') {
        setInningsSummaries((previous) => [
          ...previous.filter(
            (item) => item.game_no !== event.game_no || item.innings !== event.innings,
          ),
          event,
        ]);
      }
    },
    [refresh],
  );

  const { connectionState } = useMatchSocket({
    matchId: match.id,
    initialSeq: match.last_seq ?? 0,
    enabled: true,
    onEvent: handleSocketEvent,
    createSocket,
    reconnectBaseMs,
    reconnectMaxMs,
  });

  const liveFeedProps = useMemo(
    () => ({ events: feedEvents, commentaryBySeq }),
    [feedEvents, commentaryBySeq],
  );

  const connectionLabel =
    connectionState === 'live'
      ? 'Live updates connected'
      : connectionState === 'reconnecting'
        ? 'Reconnecting live updates…'
        : null;

  const isMatchPage = show3D;

  const connectionPill = connectionLabel ? (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
        isMatchPage
          ? connectionState === 'live'
            ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200'
            : 'border-amber-300/25 bg-amber-300/10 text-amber-100'
          : connectionState === 'live'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
            : 'border-amber-200 bg-amber-50 text-amber-700'
      }`}
    >
      {connectionState === 'live' ? (
        <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {connectionLabel}
    </span>
  ) : null;

  const liveFeed = (
    <div id="live-commentary" className="scroll-mt-24">
      <LiveBallFeed {...liveFeedProps} />
    </div>
  );
  const renderFanChat = (wide = false) => (
    <div id="fan-chat" className="scroll-mt-24">
      <ChatPanel
        matchId={match.id}
        lastSeq={match.last_seq ?? 0}
        liveMessages={chatMessages}
        wide={wide}
      />
    </div>
  );
  const predictions = (
    <div id="predictions" className="scroll-mt-24">
      <PredictionPanel matchId={match.id} lastSeq={match.last_seq ?? 0} />
    </div>
  );
  const leaderboardPanel = (
    <LeaderboardPanel
      matchId={match.id}
      lastSeq={match.last_seq ?? 0}
      liveLeaderboard={leaderboard}
    />
  );
  const ask = <AskPanel matchId={match.id} />;
  const summaries = (
    <div id="match-summaries" className="scroll-mt-24">
      <InningsSummaryPanel
        matchId={match.id}
        lastSeq={match.last_seq ?? 0}
        liveSummaries={inningsSummaries}
      />
    </div>
  );

  const homeBody = (
    <>
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-4">
          {liveFeed}
          {renderFanChat()}
        </div>
        <div className="min-w-0 space-y-4">
          {predictions}
          {leaderboardPanel}
          {ask}
        </div>
      </div>
      {summaries}
    </>
  );

  return (
    <div data-testid={`match-centre-${match.id}`}>
      {isMatchPage ? (
        <>
          <div className="match-hero relative overflow-hidden text-white">
            <div className="container-page relative">
              {connectionPill ? <div className="flex justify-end pt-3">{connectionPill}</div> : null}
              <MatchScoreboard match={match} fullBleed />
            </div>
          </div>
          <div className="container-page pb-12 pt-2 sm:pt-4">
            {match.status !== 'upcoming' ? (
              <div id="pitch-view" className="scroll-mt-24">
                <Match3DView match={match} events={feedEvents} />
              </div>
            ) : null}
            <div id="match-analytics" className="scroll-mt-24">
              <MatchAnalyticsPanel
                source="simulated"
                matchId={match.id}
                refreshKey={match.last_seq ?? 0}
              />
            </div>
            <div className="match-dashboard mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-start">
              <div className="min-w-0">{liveFeed}</div>
              <div className="min-w-0 space-y-5">
                {predictions}
                {leaderboardPanel}
                {ask}
              </div>
            </div>
            <div className="match-chat-wide mt-5">{renderFanChat(true)}</div>
            <CricketIntelligencePanel matchId={match.id} compact />
            {summaries}
          </div>
        </>
      ) : (
        <>
          {connectionPill ? <div className="mt-4 flex justify-end">{connectionPill}</div> : null}
          <MatchScoreboard match={match} />
          {homeBody}
        </>
      )}
    </div>
  );
}

export default function MatchCentreSection({
  matchId,
  createSocket,
  reconnectBaseMs,
  reconnectMaxMs,
  eyebrow = 'Match centre',
  title = 'Live matches',
} = {}) {
  const { status, matches, error, stale, offline, retry, refresh } = useMatches();
  const visibleMatches = matchId ? matches.filter((match) => match.id === matchId) : matches;
  const notFound = status === 'ready' && Boolean(matchId) && visibleMatches.length === 0;
  const sectionId = matchId ? 'match-detail' : 'match-centre';
  const headingId = `${sectionId}-heading`;

  return (
    <section
      id={sectionId}
      aria-labelledby={headingId}
      className={matchId ? 'scroll-mt-24' : 'container-page scroll-mt-24 py-8 sm:py-10'}
    >
      {matchId ? (
        <h2 id={headingId} className="sr-only">
          {title}
        </h2>
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-1 w-6 rounded-full bg-india-blue" aria-hidden="true" />
              <p className="eyebrow">{eyebrow}</p>
            </div>
            <h2 id={headingId} className="section-title mt-2">
              {title}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge-sim border-amber-200 bg-amber-50 text-amber-800">
              <Radio className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              Simulated demo data
            </span>
          </div>
        </div>
      )}

      {status === 'loading' ? (
        <div className={matchId ? 'container-page py-8' : ''}>
          <MatchScoreboardPlaceholder />
        </div>
      ) : null}

      {status === 'error' ? (
        <div className={matchId ? 'container-page py-8' : ''}>
          <div className="card mt-6 p-6 sm:p-8" role="alert">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Unable to load the match centre
                </h3>
                <p className="mt-1.5 text-sm text-slate-500">
                  {error || 'The live scorecard could not be loaded right now.'}
                </p>
              </div>
              <button type="button" onClick={retry} className="btn-secondary shrink-0">
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Retry
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {status === 'ready' && !matchId && matches.length === 0 ? (
        <div className="card mt-6 p-6 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-india-blue/[0.07] text-india-blue ring-1 ring-inset ring-india-blue/15">
              <CircleDot className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900">No live match on the air yet</h3>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-500">
                The demo match will appear here as soon as the ball-by-ball simulator is online.
                Nothing on this page is mocked or pre-filled — this space stays empty until real
                deliveries are being committed.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {notFound ? (
        <div className="container-page py-8">
          <div className="card mt-6 p-6 sm:p-8" role="alert">
            <h3 className="font-display text-2xl font-bold uppercase tracking-wide text-india-navy">
              Match not found
            </h3>
            <p className="mt-2 max-w-2xl text-sm text-slate-500">
              No match with id{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-800">{matchId}</code>{' '}
              is on the air right now.
            </p>
            <Link to="/#match-centre" className="btn-secondary mt-4">
              Browse all matches
            </Link>
          </div>
        </div>
      ) : null}

      {status === 'ready' && visibleMatches.length > 0
        ? visibleMatches.map((match) => (
            <MatchCentreMatch
              key={match.id}
              match={match}
              refresh={refresh}
              createSocket={createSocket}
              reconnectBaseMs={reconnectBaseMs}
              reconnectMaxMs={reconnectMaxMs}
              show3D={Boolean(matchId)}
            />
          ))
        : null}

      {status === 'ready' && stale ? (
        <div className={matchId ? 'container-page pb-6' : ''}>
          <p className="mt-3 text-xs text-amber-700" role="status">
            {offline
              ? 'You are offline — showing the last saved scorecard from this device.'
              : 'Live updates are temporarily delayed — showing the last scorecard received.'}
          </p>
        </div>
      ) : null}
    </section>
  );
}
