import { ReportQuerySchema, type ReportQuery } from '@ctbs/shared';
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

  const validateReportQuery: RequestHandler = (req, res, next) => {
    res.locals.reportQuery = parseWithSchema(
      ReportQuerySchema,
      req.query,
      'Invalid report query parameters',
    );
    next();
  };

  router.get(
    '/revenue',
    requireAuth,
    authorize('manager', 'admin'),
    validateReportQuery,
    scopeToCinema({
      resolveCinemaId: (req) =>
        typeof req.query.cinemaId === 'string' ? req.query.cinemaId : null,
    }),
    async (req, res) => {
      const query = res.locals.reportQuery as ReportQuery;
      const scopedCinemaId = req.scopedCinemaId ?? undefined;
      const { cinemaId: _ignoredCinemaId, ...rest } = query;
      const effectiveQuery: ReportQuery = {
        ...rest,
        ...(scopedCinemaId !== undefined ? { cinemaId: scopedCinemaId } : {}),
      };

      const report = await repo.getRevenueReport(effectiveQuery);
      res.status(200).json(report);
    },
  );

  return router;
}
