import { Router } from 'express';
import { PAYMENT_SERVICE_NAME } from '../logger.js';

export interface HealthDatabase {
  raw(query: string): PromiseLike<unknown>;
}

export function createHealthRouter(database: HealthDatabase): Router {
  const router = Router();
  router.get('/', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      await database.raw('select 1');
      res.status(200).json({ status: 'ok', service: PAYMENT_SERVICE_NAME });
    } catch {
      res.status(503).json({ status: 'unavailable', service: PAYMENT_SERVICE_NAME });
    }
  });
  return router;
}
