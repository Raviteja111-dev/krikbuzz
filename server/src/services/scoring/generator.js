import {
  MatchNotFoundError,
  NoActiveInningsError,
} from './commitDelivery.js';
import {
  createDeliveryInput,
  deriveBattingState,
  pickWeightedDelivery,
  selectBowler,
} from './rules.js';

const WICKET_TYPE_POOL = ['bowled', 'caught', 'lbw', 'stumped', 'caught_and_bowled', 'hit_wicket'];

function cleanSquad(players) {
  if (!Array.isArray(players)) return [];
  return players.filter((player) => player && typeof player.name === 'string' && player.name.trim());
}

function selectPlayers(state) {
  const innings = state.innings;
  if (!innings) return null;

  const battingSquad = cleanSquad(
    innings.batting_team === state.team1 ? state.team1_squad : state.team2_squad,
  );
  const bowlingSquad = cleanSquad(
    innings.bowling_team === state.team1 ? state.team1_squad : state.team2_squad,
  );
  if (battingSquad.length === 0 || bowlingSquad.length === 0) return null;

  const legalBalls = Math.max(0, innings.legal_balls ?? 0);
  const derived = deriveBattingState({
    squad: battingSquad,
    balls: Array.isArray(state.balls) ? state.balls : [],
  });

  let batter =
    derived.striker && !derived.dismissed.has(derived.striker) ? derived.striker : null;
  if (!batter) {
    batter =
      battingSquad
        .map((player) => player.name)
        .find((name) => !derived.dismissed.has(name)) ?? null;
  }
  if (!batter) return null;

  const bowler = selectBowler({ bowlingSquad, legalBalls });
  if (!bowler) return null;

  return { batter, bowler };
}

export function generateDeliveryInput({ state, rng = Math.random } = {}) {
  const innings = state?.innings;
  if (
    !innings ||
    (innings.wickets ?? 0) >= 10 ||
    (innings.legal_balls ?? 0) >= 120
  ) {
    throw new NoActiveInningsError(state?.id ?? 'unknown');
  }

  const players = selectPlayers(state);
  if (!players) throw new NoActiveInningsError(state?.id ?? 'unknown');

  const type = pickWeightedDelivery(rng);
  let wicketType;
  if (type === 'wicket') {
    const raw = Number(rng());
    const roll = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999) : 0;
    wicketType = WICKET_TYPE_POOL[Math.floor(roll * WICKET_TYPE_POOL.length)];
  }

  return createDeliveryInput(type, {
    batter: players.batter,
    bowler: players.bowler,
    wicketType,
  });
}

export function createSimulationService({
  matchesRepository,
  deliveryService,
  rng = Math.random,
} = {}) {
  if (!matchesRepository || typeof matchesRepository.getActiveState !== 'function') {
    throw new Error('createSimulationService requires a matches repository');
  }
  if (!deliveryService || typeof deliveryService.commitDelivery !== 'function') {
    throw new Error('createSimulationService requires a delivery service');
  }

  async function simulateOnce(matchId, { source = 'simulator' } = {}) {
    const state = await matchesRepository.getActiveState(matchId);
    if (!state) throw new MatchNotFoundError(matchId);
    if (!state.innings) throw new NoActiveInningsError(matchId);

    const input = generateDeliveryInput({ state, rng });
    return deliveryService.commitDelivery(matchId, input, { source });
  }

  return { simulateOnce };
}
