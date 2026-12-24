import {
  AdminUserListQuerySchema,
  CreateAdminUserRequestSchema,
  UpdateAdminUserRequestSchema,
  UuidSchema,
  z,
} from '@ctbs/shared';
import { Router } from 'express';
import { createAdminUsersService } from '../auth/admin-users.js';
import type { AuthConfig } from '../auth/config.js';
import type { AuthRepository } from '../auth/repository.js';
import { parseWithSchema } from '../lib/validation.js';
import { createAuthenticateMiddleware } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';

export interface CreateAdminUsersRouterOptions {
  authConfig: AuthConfig;
  repository: AuthRepository;
  bcryptRounds?: number;
  now?: () => Date;
}

const UserIdParamsSchema = z.object({
  userId: UuidSchema,
});

/**
 * Create the Express 5 router for /api/v1/users admin account and RBAC management endpoints.
 * All routes enforce Cache-Control: no-store, Bearer JWT authentication, and admin role.
 */
export function createAdminUsersRouter(options: CreateAdminUsersRouterOptions): Router {
  const router = Router();
  const service = createAdminUsersService({
    repository: options.repository,
    ...(options.bcryptRounds !== undefined ? { bcryptRounds: options.bcryptRounds } : {}),
    ...(options.now !== undefined ? { now: options.now } : {}),
  });
  const adminGuard = [createAuthenticateMiddleware(options.authConfig), authorize('admin')];

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get('/', ...adminGuard, async (req, res) => {
    const query = parseWithSchema(
      AdminUserListQuerySchema,
      req.query,
      'Invalid user list query parameters',
    );
    const result = await service.listUsers(query);
    res.status(200).json(result);
  });

  router.post('/', ...adminGuard, async (req, res) => {
    const payload = parseWithSchema(CreateAdminUserRequestSchema, req.body, 'Invalid user payload');
    const created = await service.createUser(payload);
    res.status(201).json(created);
  });

  router.get('/:userId', ...adminGuard, async (req, res) => {
    const { userId } = parseWithSchema(UserIdParamsSchema, req.params, 'Invalid userId');
    const user = await service.getUserById(userId);
    res.status(200).json(user);
  });

  router.patch('/:userId', ...adminGuard, async (req, res) => {
    const { userId } = parseWithSchema(UserIdParamsSchema, req.params, 'Invalid userId');
    const payload = parseWithSchema(
      UpdateAdminUserRequestSchema,
      req.body,
      'Invalid user update payload',
    );
    const updated = await service.updateUser(req.auth!.userId, userId, payload);
    res.status(200).json(updated);
  });

  return router;
}
