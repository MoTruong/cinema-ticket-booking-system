import {
  isValidRoleCinemaScope,
  type AdminUser,
  type AdminUserListQuery,
  type AdminUserSortField,
  type AuthenticatedRole,
  type CreateAdminUserRequest,
  type PaginatedAdminUsersResponse,
  type UpdateAdminUserRequest,
} from '@ctbs/shared';
import bcrypt from 'bcrypt';
import { AppError } from '../lib/errors.js';
import { buildPaginationMeta } from '../lib/sql.js';
import type { AdminUserEntity, AuthRepository, UserEntity } from './repository.js';
import { DEFAULT_BCRYPT_ROUNDS } from './service.js';

export const ADMIN_USER_SORT_COLUMN_MAP: Record<AdminUserSortField, string> = {
  createdAt: 'users.created_at',
  fullName: 'users.full_name',
  email: 'users.email',
  role: 'users.role',
};

const ROLE_CINEMA_SCOPE_MESSAGE =
  'cinemaId is required for staff/manager and must be null for customer/admin';

export interface ResolvedAdminUserUpdate {
  fullName?: string;
  phone?: string | null;
  role: AuthenticatedRole;
  cinemaId: string | null;
  isActive: boolean;
  lockedAt: Date | null;
  shouldRevokeSessions: boolean;
}

export interface AdminUsersServiceOptions {
  repository: AuthRepository;
  bcryptRounds?: number;
  now?: () => Date;
}

export interface AdminUsersService {
  listUsers(query: AdminUserListQuery): Promise<PaginatedAdminUsersResponse>;
  getUserById(userId: string): Promise<AdminUser>;
  createUser(input: CreateAdminUserRequest): Promise<AdminUser>;
  updateUser(
    actorUserId: string,
    userId: string,
    input: UpdateAdminUserRequest,
  ): Promise<AdminUser>;
}

/**
 * Project an AdminUserEntity onto the public AdminUser DTO, omitting passwordHash.
 */
export function toAdminUserDto(user: AdminUserEntity): AdminUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    cinemaId: user.cinemaId,
    cinemaName: user.cinemaName,
    isEmailVerified: user.isEmailVerified,
    isActive: user.isActive,
    lockedAt: user.lockedAt ? user.lockedAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

function assertRoleCinemaScope(role: AuthenticatedRole, cinemaId: string | null): void {
  if (!isValidRoleCinemaScope(role, cinemaId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid user role and cinema assignment', [
      {
        path: 'cinemaId',
        message: ROLE_CINEMA_SCOPE_MESSAGE,
      },
    ]);
  }
}

/**
 * Pure domain resolver for admin user updates enforcing role-cinema invariants,
 * self-modification guards, and session-revocation flags on account lock.
 */
export function resolveAdminUserUpdate(
  existing: UserEntity,
  input: UpdateAdminUserRequest,
  actorUserId: string,
  now: Date,
): ResolvedAdminUserUpdate {
  if (existing.id === actorUserId && input.isActive === false) {
    throw new AppError(
      409,
      'ADMIN_SELF_LOCK_FORBIDDEN',
      'Administrators cannot lock their own account',
    );
  }

  if (existing.id === actorUserId && input.role !== undefined && input.role !== 'admin') {
    throw new AppError(
      409,
      'ADMIN_SELF_DEMOTE_FORBIDDEN',
      'Administrators cannot change their own role',
    );
  }

  const nextRole = input.role ?? existing.role;
  const nextCinemaId =
    input.cinemaId !== undefined
      ? input.cinemaId
      : nextRole === 'customer' || nextRole === 'admin'
        ? null
        : existing.cinemaId;

  assertRoleCinemaScope(nextRole, nextCinemaId);

  const nextIsActive = input.isActive ?? existing.isActive;
  let nextLockedAt: Date | null;
  let shouldRevokeSessions: boolean;

  if (input.isActive === false) {
    nextLockedAt = existing.lockedAt ?? now;
    shouldRevokeSessions = true;
  } else if (input.isActive === true) {
    nextLockedAt = null;
    shouldRevokeSessions = false;
  } else {
    nextLockedAt = existing.lockedAt;
    shouldRevokeSessions = false;
  }

  return {
    ...(input.fullName !== undefined ? { fullName: input.fullName.trim() } : {}),
    ...(input.phone !== undefined
      ? { phone: input.phone === null ? null : input.phone.trim() }
      : {}),
    role: nextRole,
    cinemaId: nextCinemaId,
    isActive: nextIsActive,
    lockedAt: nextLockedAt,
    shouldRevokeSessions,
  };
}

/**
 * Create the admin user management service handling listing, creation,
 * role/cinema assignment, and lock/unlock with refresh token revocation.
 */
export function createAdminUsersService(options: AdminUsersServiceOptions): AdminUsersService {
  const { repository } = options;
  const bcryptRounds = options.bcryptRounds ?? DEFAULT_BCRYPT_ROUNDS;
  const getNow = options.now ?? (() => new Date());

  return {
    async listUsers(query: AdminUserListQuery): Promise<PaginatedAdminUsersResponse> {
      const { items, totalItems } = await repository.listAdminUsers(query);
      return {
        data: items.map(toAdminUserDto),
        pagination: buildPaginationMeta(query.page, query.pageSize, totalItems),
      };
    },

    async getUserById(userId: string): Promise<AdminUser> {
      const user = await repository.findAdminUserById(userId);
      if (!user) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
      }
      return toAdminUserDto(user);
    },

    async createUser(input: CreateAdminUserRequest): Promise<AdminUser> {
      assertRoleCinemaScope(input.role, input.cinemaId);

      const now = getNow();
      const passwordHash = await bcrypt.hash(input.password, bcryptRounds);
      const result = await repository.createAdminUser({
        email: input.email.trim().toLowerCase(),
        passwordHash,
        fullName: input.fullName.trim(),
        phone: input.phone === undefined || input.phone === null ? null : input.phone.trim(),
        role: input.role,
        cinemaId: input.cinemaId,
        isActive: input.isActive,
        isEmailVerified: input.isEmailVerified,
        lockedAt: input.isActive ? null : now,
        now,
      });

      if (result.status === 'email_conflict') {
        throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email is already registered');
      }
      if (result.status === 'cinema_not_found') {
        throw new AppError(404, 'CINEMA_NOT_FOUND', 'Cinema not found');
      }

      return toAdminUserDto(result.user);
    },

    async updateUser(
      actorUserId: string,
      userId: string,
      input: UpdateAdminUserRequest,
    ): Promise<AdminUser> {
      const result = await repository.updateAdminUser(userId, input, actorUserId, getNow());
      if (result.status === 'not_found') {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
      }
      if (result.status === 'cinema_not_found') {
        throw new AppError(404, 'CINEMA_NOT_FOUND', 'Cinema not found');
      }

      return toAdminUserDto(result.user);
    },
  };
}
