import { Router } from 'express';
import { TournamentsError } from '../services/tournaments.service.js';

function unavailable(message) {
  const error = new Error(message);
  error.status = 503;
  error.expose = true;
  return error;
}

export const unavailableTournamentsService = {
  async listTournaments() {
    throw unavailable('Tournament service is unavailable');
  },
  async getTournament() {
    throw unavailable('Tournament service is unavailable');
  },
};

export function createTournamentsRouter({
  tournamentsService = unavailableTournamentsService,
} = {}) {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const tournaments = await tournamentsService.listTournaments();
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        tournaments,
        provider_standings: {
          available: false,
          reason:
            'Connected cricket providers do not expose official standings on the configured plans; tables are calculated from stored completed matches.',
        },
      });
    } catch (error) {
      if (error instanceof TournamentsError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const tournament = await tournamentsService.getTournament(req.params.id);
      if (!tournament) {
        res.status(404).json({ error: 'Tournament not found' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(tournament);
    } catch (error) {
      if (error instanceof TournamentsError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  });

  return router;
}
