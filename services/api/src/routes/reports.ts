import {
  OccupancyReportQuerySchema,
  ReportQuerySchema,
  type OccupancyReportQuery,
  type ReportQuery,
  type z,
} from '@ctbs/shared';
import { Router, type RequestHandler } from 'express';
import type { AuthConfig } from '../auth/config.js';
import { AppError } from '../lib/errors.js';
import { parseWithSchema } from '../lib/validation.js';
import { createAuthenticateMiddleware } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { scopeToCinema } from '../middlewares/scope-to-cinema.js';
import type { ReportsRepository } from '../repositories/reports.js';

export interface ReportsRouterOptions {
  authConfig?: AuthConfig;
}

function createRequireAuthMiddleware(authConfig?: AuthConfig): RequestHandler {
  if (authConfig) {
    return createAuthenticateMiddleware(authConfig);
  }
  return (_req, _res, next) => {
    next(new AppError(500, 'AUTH_NOT_CONFIGURED', 'Authentication configuration is missing'));
  };
}

function createReportQueryValidator(schema: z.ZodType): RequestHandler {
  return (req, res, next) => {
    res.locals.reportQuery = parseWithSchema(schema, req.query, 'Invalid report query parameters');
    next();
  };
}

function applyScopedCinema<TQuery extends { cinemaId?: string }>(
  query: TQuery,
  scopedCinemaId: string | null | undefined,
): TQuery {
  const { cinemaId: _ignoredCinemaId, ...rest } = query;
  return {
    ...rest,
    ...(scopedCinemaId !== null && scopedCinemaId !== undefined
      ? { cinemaId: scopedCinemaId }
      : {}),
  } as TQuery;
}

/**
 * Create the /api/v1/reports router enforcing manager/admin RBAC,
 * single-cinema scoping for managers, and Cache-Control: no-store.
 */
export function createReportsRouter(
  repo: ReportsRepository,
  options: ReportsRouterOptions = {},
): Router {
  const router = Router();
  const requireAuth = createRequireAuthMiddleware(options.authConfig);

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const validateRevenueQuery = createReportQueryValidator(ReportQuerySchema);
  const validateOccupancyQuery = createReportQueryValidator(OccupancyReportQuerySchema);
  const scopeReportCinema = scopeToCinema({
    resolveCinemaId: (req) => (typeof req.query.cinemaId === 'string' ? req.query.cinemaId : null),
  });

  router.get(
    '/revenue',
    requireAuth,
    authorize('manager', 'admin'),
    validateRevenueQuery,
    scopeReportCinema,
    async (req, res) => {
      const effectiveQuery = applyScopedCinema(
        res.locals.reportQuery as ReportQuery,
        req.scopedCinemaId,
      );
      const report = await repo.getRevenueReport(effectiveQuery);
      res.status(200).json(report);
    },
  );

  router.get(
    '/occupancy',
    requireAuth,
    authorize('manager', 'admin'),
    validateOccupancyQuery,
    scopeReportCinema,
    async (req, res) => {
      const effectiveQuery = applyScopedCinema(
        res.locals.reportQuery as OccupancyReportQuery,
        req.scopedCinemaId,
      );
      const report = await repo.getOccupancyReport(effectiveQuery);
      res.status(200).json(report);
    },
  );

  return router;
}
