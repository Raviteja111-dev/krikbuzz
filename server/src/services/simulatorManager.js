import { createSimulator, DEFAULT_SIMULATOR_INTERVAL_MS } from './simulator.js';
import { logger as defaultLogger } from '../utils/logger.js';

export function createSimulatorManager({
  matchesRepository,
  simulationService,
  acquireLock,
  createSimulatorInstance = createSimulator,
  intervalMs = DEFAULT_SIMULATOR_INTERVAL_MS,
  enabled = true,
  poolMax = 10,
  maxSimulators = null,
  logger = defaultLogger,
  simulatorOptions = {},
} = {}) {
  if (!matchesRepository || typeof matchesRepository.listMatches !== 'function') {
    throw new Error('createSimulatorManager requires a matches repository');
  }
  if (!simulationService || typeof simulationService.simulateOnce !== 'function') {
    throw new Error('createSimulatorManager requires a simulation service');
  }
  if (typeof acquireLock !== 'function') {
    throw new Error('createSimulatorManager requires an acquireLock function');
  }

  const numericPoolMax = Number.isFinite(Number(poolMax)) ? Number(poolMax) : 10;
  const limit =
    Number.isInteger(maxSimulators) && maxSimulators > 0
      ? maxSimulators
      : Math.max(1, numericPoolMax - 2);

  const simulators = new Map();
  let starting = null;

  async function start() {
    if (!enabled) return { started: 0, matchIds: [], skipped: 0 };
    if (starting) return starting;

    starting = (async () => {
      const matches = await matchesRepository.listMatches();
      const liveMatches = (Array.isArray(matches) ? matches : []).filter(
        (match) => (match.current_status ?? match.status) === 'live',
      );
      const selected = liveMatches.slice(0, limit);
      const startedIds = [];

      for (const match of selected) {
        if (simulators.has(match.id)) continue;
        const simulator = createSimulatorInstance({
          matchId: match.id,
          intervalMs,
          enabled,
          simulateOnce: simulationService.simulateOnce,
          acquireLock: () => acquireLock(match.id),
          logger,
          ...simulatorOptions,
        });
        if (simulator.start()) {
          simulators.set(match.id, simulator);
          startedIds.push(match.id);
        }
      }

      return {
        started: startedIds.length,
        matchIds: startedIds,
        skipped: Math.max(0, liveMatches.length - selected.length),
      };
    })();

    try {
      return await starting;
    } finally {
      starting = null;
    }
  }

  async function stop() {
    const entries = [...simulators.values()];
    simulators.clear();
    await Promise.all(
      entries.map((simulator) =>
        Promise.resolve(simulator.stop()).catch((error) => {
          logger.warn('Simulator stop failed', { message: error?.message });
        }),
      ),
    );
    return entries.length;
  }

  function getState() {
    return {
      running: simulators.size > 0,
      limit,
      simulators: [...simulators.entries()].map(([matchId, simulator]) => ({
        matchId,
        ...simulator.getState(),
      })),
    };
  }

  return { start, stop, getState };
}
