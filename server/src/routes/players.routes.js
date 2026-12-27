import { Router } from 'express';
import { PlayersError } from '../services/players.service.js';

function unavailable(message) {
  const error = new Error(message);
  error.status = 503;
  error.expose = true;
  return error;
}

export const unavailablePlayersService = {
  async listPlayers() {
    throw unavailable('Player service is unavailable');
  },
  async getPlayerProfile() {
    throw unavailable('Player service is unavailable');
  },
  async comparePlayers() {
    throw unavailable('Player service is unavailable');
  },
};

export function createPlayersRouter({ playersService = unavailablePlayersService } = {}) {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const query = typeof req.query.q === 'string' ? req.query.q : '';
      const limit = Number(req.query.limit);
      const players = await playersService.listPlayers({
        query,
        limit: Number.isFinite(limit) && limit > 0 ? limit : 50,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        players,
        source_note:
          'Player list is built only from scorecards and deliveries stored by Krikbuzz.',
      });
    } catch (error) {
      if (error instanceof PlayersError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  });

  router.get('/compare', async (req, res, next) => {
    try {
      const playerA = typeof req.query.a === 'string' ? req.query.a : req.query.playerA;
      const playerB = typeof req.query.b === 'string' ? req.query.b : req.query.playerB;
      const result = await playersService.comparePlayers(playerA, playerB);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof PlayersError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  });

  router.post('/compare', async (req, res, next) => {
    try {
      const result = await playersService.comparePlayers(
        req.body?.player_a ?? req.body?.playerA ?? req.body?.a,
        req.body?.player_b ?? req.body?.playerB ?? req.body?.b,
      );
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof PlayersError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  });

  router.get('/:name', async (req, res, next) => {
    try {
      const profile = await playersService.getPlayerProfile(req.params.name);
      if (!profile) {
        res.status(404).json({
          error: 'No stored scorecard data was found for this player.',
          available: false,
        });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(profile);
    } catch (error) {
      if (error instanceof PlayersError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  });

  return router;
}
