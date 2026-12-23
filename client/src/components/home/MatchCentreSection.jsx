import { useCallback, useMemo, useState } from 'react';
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

const MAX_FEED_EVENTS = 60;

function mergeFeedEvent(previous, event) {
  const next = [...previous.filter((item) => item.seq !== event.seq), event];
  next.sort((left, right) => left.seq - right.seq);
  return next.slice(-MAX_FEED_EVENTS);
}

function MatchCentreMatch({
  match,
  refresh,
  createSocket,
  reconnectBaseMs,
  reconnectMaxMs,
}) {
  const [feedEvents, setFeedEvents] = useState([]);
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

  return (
    <div data-testid={`match-centre-${match.id}`}>
      {connectionLabel ? (
        <div className="mt-4 flex justify-end">
          <span
            role="status"
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${
              connectionState === 'live'
                ? 'border-pitch-500/30 bg-pitch-500/10 text-pitch-200'
                : 'border-amber-400/30 bg-amber-400/10 text-amber-200'
            }`}
          >
            {connectionState === 'live' ? (
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {connectionLabel}
          </span>
        </div>
      ) : null}
      <MatchScoreboard match={match} />
      <LiveBallFeed {...liveFeedProps} />
      <InningsSummaryPanel
        matchId={match.id}
        lastSeq={match.last_seq ?? 0}
        liveSummaries={inningsSummaries}
      />
      <div className="grid gap-0 lg:grid-cols-2 lg:gap-4">
        <PredictionPanel matchId={match.id} lastSeq={match.last_seq ?? 0} />
        <LeaderboardPanel
          matchId={match.id}
          lastSeq={match.last_seq ?? 0}
          liveLeaderboard={leaderboard}
        />
      </div>
      <div className="grid gap-0 lg:grid-cols-2 lg:gap-4">
        <ChatPanel
          matchId={match.id}
          lastSeq={match.last_seq ?? 0}
          liveMessages={chatMessages}
        />
        <AskPanel matchId={match.id} />
      </div>
    </div>
  );
}

export default function MatchCentreSection({
  createSocket,
  reconnectBaseMs,
  reconnectMaxMs,
} = {}) {
  const { status, matches, error, stale, offline, retry, refresh } = useMatches();

  return (
    <section
      id="match-centre"
      aria-labelledby="match-centre-heading"
      className="container-page scroll-mt-20 py-12 sm:py-16"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-pitch-400">
            Match centre
          </p>
          <h2
            id="match-centre-heading"
            className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl"
          >
            Live matches
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300">
            <Radio className="h-3.5 w-3.5 text-pitch-400" aria-hidden="true" />
            Simulated demo data
          </span>
        </div>
      </div>

      {status === 'loading' ? <MatchScoreboardPlaceholder /> : null}

      {status === 'error' ? (
        <div className="card mt-6 p-6 sm:p-8" role="alert">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-white">Unable to load the match centre</h3>
              <p className="mt-1.5 text-sm text-slate-400">
                {error || 'The live scorecard could not be loaded right now.'}
              </p>
            </div>
            <button
              type="button"
              onClick={retry}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-slate-100 transition hover:border-pitch-500/40 hover:bg-white/10"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry
            </button>
          </div>
        </div>
      ) : null}

      {status === 'ready' && matches.length === 0 ? (
        <div className="card mt-6 p-6 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-pitch-500/10 text-pitch-400 ring-1 ring-inset ring-pitch-500/20">
              <CircleDot className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-white">No live match on the air yet</h3>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">
                The demo match will appear here as soon as the ball-by-ball simulator is online.
                Nothing on this page is mocked or pre-filled — this space stays empty until real
                deliveries are being committed.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {status === 'ready' && matches.length > 0
        ? matches.map((match) => (
            <MatchCentreMatch
              key={match.id}
              match={match}
              refresh={refresh}
              createSocket={createSocket}
              reconnectBaseMs={reconnectBaseMs}
              reconnectMaxMs={reconnectMaxMs}
            />
          ))
        : null}

      {status === 'ready' && stale ? (
        <p className="mt-3 text-xs text-amber-200/80" role="status">
          {offline
            ? 'You are offline — showing the last saved scorecard from this device.'
            : 'Live updates are temporarily delayed — showing the last scorecard received.'}
        </p>
      ) : null}
    </section>
  );
}
