import { Router } from 'express';
import { API_SERVICE_NAME } from '../lib/logger.js';

export interface HealthDatabase {
  raw(query: string): PromiseLike<unknown>;
}

export interface HealthStatusResponse {
  status: 'ok' | 'unavailable';
  service: string;
  version: string;
  uptimeSeconds: number;
  timestamp: string;
  checks: {
    database: 'ok' | 'error' | 'skipped';
  };
}

export interface CreateHealthRouterOptions {
  database?: HealthDatabase;
  serviceName?: string;
  version?: string;
  startedAtMs?: number;
}

/**
 * Build the /health router reporting process status and optional PostgreSQL connectivity.
 */
export function createHealthRouter(options: CreateHealthRouterOptions = {}): Router {
  const router = Router();
  const service = options.serviceName ?? API_SERVICE_NAME;
  const version = options.version ?? '0.1.0';
  const startedAtMs = options.startedAtMs ?? Date.now();

  router.get('/', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    const uptimeSeconds = Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000));
    const timestamp = new Date().toISOString();

    if (!options.database) {
      const payload: HealthStatusResponse = {
        status: 'ok',
        service,
        version,
        uptimeSeconds,
        timestamp,
        checks: { database: 'skipped' },
      };
      res.status(200).json(payload);
      return;
    }

    try {
      await options.database.raw('SELECT 1');
      const payload: HealthStatusResponse = {
        status: 'ok',
        service,
        version,
        uptimeSeconds,
        timestamp,
        checks: { database: 'ok' },
      };
      res.status(200).json(payload);
    } catch (err) {
      req.log?.error({ err }, 'Database health check failed');
      const payload: HealthStatusResponse = {
        status: 'unavailable',
        service,
        version,
        uptimeSeconds,
        timestamp,
        checks: { database: 'error' },
      };
      res.status(503).json(payload);
    }
  });

  return router;
}
