import {
  MatchNotFoundError,
  NoActiveInningsError,
} from './commitDelivery.js';
import { createDeliveryInput, pickWeightedDelivery } from './rules.js';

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

  const wickets = Math.max(0, innings.wickets ?? 0);
  const legalBalls = Math.max(0, innings.legal_balls ?? 0);
  const strikerIndex = Math.min(wickets, battingSquad.length - 1);
  const partnerIndex = Math.min(wickets + 1, battingSquad.length - 1);
  const batter = (legalBalls % 2 === 0 ? battingSquad[strikerIndex] : battingSquad[partnerIndex]).name;

  const bowlingCandidates = bowlingSquad.filter(
    (player) => player.role === 'bowler' || player.role === 'all-rounder',
  );
  const bowlers = bowlingCandidates.length > 0 ? bowlingCandidates : bowlingSquad;
  const bowler = bowlers[Math.floor(legalBalls / 6) % bowlers.length].name;

  return { batter, bowler };
}

export function generateDeliveryInput({ state, rng = Math.random } = {}) {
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
