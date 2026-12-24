import { isIP } from 'node:net';
import type { AdminUserListQuery, AdminUserSortField } from '@ctbs/shared';
import type { Knex } from 'knex';
import { escapeLikePattern } from '../lib/sql.js';
import type { RefreshTokenStore, RotateTokenInput, RotateTokenResult } from './refresh-token.js';
import {
  AuthError,
  isAuthenticatedRole,
  type AuthenticatedRole,
  type RefreshRevokedReason,
  type RefreshTokenRecord,
} from './types.js';

export interface UserEntity {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  phone: string | null;
  role: AuthenticatedRole;
  cinemaId: string | null;
  isEmailVerified: boolean;
  isActive: boolean;
  lockedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminUserEntity extends UserEntity {
  cinemaName: string | null;
}

export interface CreateAdminUserRecordInput {
  email: string;
  passwordHash: string;
  fullName: string;
  phone: string | null;
  role: AuthenticatedRole;
  cinemaId: string | null;
  isActive: boolean;
  isEmailVerified: boolean;
  lockedAt: Date | null;
  now: Date;
}

export type CreateAdminUserRecordResult =
  | { status: 'created'; user: AdminUserEntity }
  | { status: 'email_conflict' }
  | { status: 'cinema_not_found' };

export const ADMIN_USER_SORT_COLUMN_MAP: Record<AdminUserSortField, string> = {
  createdAt: 'users.created_at',
  fullName: 'users.full_name',
  email: 'users.email',
  role: 'users.role',
};

export interface ResolvedAdminUserUpdate {
  fullName?: string;
  phone?: string | null;
  role: AuthenticatedRole;
  cinemaId: string | null;
  isEmailVerified: boolean;
  isActive: boolean;
  lockedAt: Date | null;
  shouldRevokeSessions: boolean;
}

export type UpdateAdminUserRecordResult =
  | { status: 'updated'; user: AdminUserEntity }
  | { status: 'not_found' }
  | { status: 'cinema_not_found' };

export interface CreateUserWithVerificationTokenInput {
  email: string;
  passwordHash: string;
  fullName: string;
  phone: string | null;
  verificationTokenHash: string;
  verificationExpiresAt: Date;
}

export type CreateUserWithVerificationTokenResult =
  { status: 'created'; user: UserEntity } | { status: 'email_conflict' };

export type ConsumeEmailVerificationTokenResult =
  { status: 'verified'; userId: string } | { status: 'invalid' };

export interface CreatePasswordResetTokenInput {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  now: Date;
}

export interface ConsumePasswordResetTokenInput {
  tokenHash: string;
  newPasswordHash: string;
  now: Date;
}

export type ConsumePasswordResetTokenResult =
  { status: 'reset'; userId: string } | { status: 'invalid' };

export interface UpdateUserProfilePatch {
  fullName?: string;
  phone?: string | null;
}

export interface CreateRefreshTokenInput {
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  userAgent: string | null;
  ipAddress: string | null;
}

export interface AuthRepository {
  findUserByEmail(email: string): Promise<UserEntity | null>;
  findUserById(userId: string): Promise<UserEntity | null>;
  createUserWithVerificationToken(
    input: CreateUserWithVerificationTokenInput,
  ): Promise<CreateUserWithVerificationTokenResult>;
  consumeEmailVerificationToken(
    tokenHash: string,
    now: Date,
  ): Promise<ConsumeEmailVerificationTokenResult>;
  createPasswordResetToken(input: CreatePasswordResetTokenInput): Promise<void>;
  consumePasswordResetTokenAndUpdatePassword(
    input: ConsumePasswordResetTokenInput,
  ): Promise<ConsumePasswordResetTokenResult>;
  updateUserProfile(
    userId: string,
    patch: UpdateUserProfilePatch,
    now: Date,
  ): Promise<UserEntity | null>;
  updatePasswordAndRevokeSessions(
    userId: string,
    newPasswordHash: string,
    now: Date,
  ): Promise<boolean>;
  lockUserAccountAndRevokeSessions(userId: string, now: Date): Promise<UserEntity | null>;
  listAdminUsers(
    query: AdminUserListQuery,
  ): Promise<{ items: AdminUserEntity[]; totalItems: number }>;
  findAdminUserById(userId: string): Promise<AdminUserEntity | null>;
  createAdminUser(input: CreateAdminUserRecordInput): Promise<CreateAdminUserRecordResult>;
  updateAdminUser(
    userId: string,
    resolveUpdate: (existing: UserEntity) => ResolvedAdminUserUpdate,
    now: Date,
  ): Promise<UpdateAdminUserRecordResult>;
  createRefreshToken(input: CreateRefreshTokenInput): Promise<{ id: string }>;
  revokeRefreshTokenByHash(
    tokenHash: string,
    reason: RefreshRevokedReason,
    now: Date,
  ): Promise<void>;
  refreshTokenStore: RefreshTokenStore;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  phone: string | null;
  role: string;
  cinema_id: string | null;
  is_email_verified: boolean;
  is_active: boolean;
  locked_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface AdminUserRow extends UserRow {
  cinema_name: string | null;
}

interface RefreshTokenRow {
  id: string;
  user_id: string;
  family_id: string;
  token_hash: string;
  replaced_by_token_id: string | null;
  expires_at: Date | string;
  revoked_at: Date | string | null;
  revoked_reason: string | null;
}

interface VerificationTokenRow {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: Date | string;
  used_at: Date | string | null;
}

interface PasswordResetTokenRow {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: Date | string;
  used_at: Date | string | null;
}

const USER_COLUMNS = [
  'id',
  'email',
  'password_hash',
  'full_name',
  'phone',
  'role',
  'cinema_id',
  'is_email_verified',
  'is_active',
  'locked_at',
  'created_at',
  'updated_at',
] satisfies readonly (keyof UserRow)[];

const ADMIN_USER_SELECT_COLUMNS = [
  ...USER_COLUMNS.map((col) => `users.${col}`),
  'cinemas.name as cinema_name',
] as const;

const REFRESH_TOKEN_COLUMNS = [
  'id',
  'user_id',
  'family_id',
  'token_hash',
  'replaced_by_token_id',
  'expires_at',
  'revoked_at',
  'revoked_reason',
] satisfies readonly (keyof RefreshTokenRow)[];

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function toNullableDate(value: Date | string | null): Date | null {
  return value === null ? null : toDate(value);
}

function mapUserRow(row: UserRow): UserEntity {
  if (!isAuthenticatedRole(row.role)) {
    throw new Error(`Unsupported user role in database: ${row.role}`);
  }

  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    fullName: row.full_name,
    phone: row.phone,
    role: row.role,
    cinemaId: row.cinema_id,
    isEmailVerified: row.is_email_verified,
    isActive: row.is_active,
    lockedAt: toNullableDate(row.locked_at),
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at),
  };
}

function mapAdminUserRow(row: AdminUserRow): AdminUserEntity {
  return {
    ...mapUserRow(row),
    cinemaName: row.cinema_name ?? null,
  };
}

function mapRefreshTokenRow(row: RefreshTokenRow): RefreshTokenRecord {
  return {
    id: row.id,
    userId: row.user_id,
    familyId: row.family_id,
    tokenHash: row.token_hash,
    replacedByTokenId: row.replaced_by_token_id,
    expiresAt: toDate(row.expires_at),
    revokedAt: toNullableDate(row.revoked_at),
    revokedReason: row.revoked_reason as RefreshRevokedReason | null,
  };
}

function sanitizeUserAgent(userAgent: string | null): string | null {
  if (typeof userAgent !== 'string') {
    return null;
  }
  const trimmed = userAgent.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed.slice(0, 512);
}

function sanitizeIpAddress(ipAddress: string | null): string | null {
  if (typeof ipAddress !== 'string') {
    return null;
  }
  let candidate = ipAddress.trim();
  if (candidate.length === 0) {
    return null;
  }
  if (candidate.startsWith('::ffff:')) {
    const ipv4 = candidate.slice('::ffff:'.length);
    if (isIP(ipv4) === 4) {
      candidate = ipv4;
    }
  }
  return isIP(candidate) !== 0 ? candidate : null;
}

function isPgErrorCode(err: unknown, code: string): boolean {
  if (typeof err !== 'object' || err === null) {
    return false;
  }
  const pgCode = (err as { code?: unknown }).code;
  return pgCode === code;
}

function isUniqueViolation(err: unknown): boolean {
  return isPgErrorCode(err, '23505');
}

function isForeignKeyViolation(err: unknown): boolean {
  return isPgErrorCode(err, '23503');
}

function buildRefreshTokenStore(
  db: Knex | Knex.Transaction,
  inTransaction: boolean,
): RefreshTokenStore {
  const store: RefreshTokenStore = {
    async findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
      const query = db<RefreshTokenRow>('refresh_tokens')
        .select<RefreshTokenRow[]>([...REFRESH_TOKEN_COLUMNS])
        .where({ token_hash: tokenHash });
      if (inTransaction) {
        query.forUpdate();
      }
      const row = (await query.first()) as RefreshTokenRow | undefined;
      return row ? mapRefreshTokenRow(row) : null;
    },

    async rotateToken(input: RotateTokenInput): Promise<RotateTokenResult> {
      const [inserted] = await db('refresh_tokens')
        .insert({
          user_id: input.userId,
          family_id: input.familyId,
          token_hash: input.newTokenHash,
          expires_at: input.expiresAt,
          user_agent: sanitizeUserAgent(input.userAgent),
          ip_address: sanitizeIpAddress(input.ipAddress),
        })
        .returning<{ id: string }[]>('id');

      if (!inserted) {
        throw new Error('Failed to insert rotated refresh token');
      }

      const updatedCount = await db('refresh_tokens')
        .where({ id: input.previousTokenId })
        .whereNull('revoked_at')
        .update({
          revoked_at: db.fn.now(),
          revoked_reason: 'rotated',
          replaced_by_token_id: inserted.id,
        });

      if (updatedCount === 0) {
        await db('refresh_tokens').where({ id: inserted.id }).del();
        return { status: 'already_revoked' };
      }

      return { status: 'rotated', newTokenId: inserted.id };
    },

    async revokeFamily(familyId: string, reason: RefreshRevokedReason): Promise<void> {
      await db('refresh_tokens').where({ family_id: familyId }).whereNull('revoked_at').update({
        revoked_at: db.fn.now(),
        revoked_reason: reason,
      });
    },

    async revokeAllForUser(userId: string, reason: RefreshRevokedReason): Promise<void> {
      await db('refresh_tokens').where({ user_id: userId }).whereNull('revoked_at').update({
        revoked_at: db.fn.now(),
        revoked_reason: reason,
      });
    },
  };

  if (!inTransaction) {
    store.withTransaction = async <T>(
      fn: (txStore: RefreshTokenStore) => Promise<T>,
    ): Promise<T> => {
      const trx = await (db as Knex).transaction();
      try {
        const result = await fn(buildRefreshTokenStore(trx, true));
        await trx.commit();
        return result;
      } catch (err) {
        // Persist family revocation when refresh token reuse is detected before propagating 401.
        if (err instanceof AuthError && err.code === 'AUTH_REFRESH_REUSE_DETECTED') {
          await trx.commit();
        } else {
          await trx.rollback();
        }
        throw err;
      }
    };
  }

  return store;
}

/**
 * Create a Knex 3 repository managing users, verification/reset tokens, and refresh token families.
 */
export function createKnexAuthRepository(db: Knex): AuthRepository {
  const refreshTokenStore = buildRefreshTokenStore(db, false);

  return {
    refreshTokenStore,

    async findUserByEmail(email: string): Promise<UserEntity | null> {
      const row = (await db<UserRow>('users')
        .select<UserRow[]>([...USER_COLUMNS])
        .whereRaw('LOWER(email) = LOWER(?)', [email.trim()])
        .first()) as UserRow | undefined;
      return row ? mapUserRow(row) : null;
    },

    async findUserById(userId: string): Promise<UserEntity | null> {
      const row = (await db<UserRow>('users')
        .select<UserRow[]>([...USER_COLUMNS])
        .where({ id: userId })
        .first()) as UserRow | undefined;
      return row ? mapUserRow(row) : null;
    },

    async createUserWithVerificationToken(
      input: CreateUserWithVerificationTokenInput,
    ): Promise<CreateUserWithVerificationTokenResult> {
      try {
        const user = await db.transaction(async (trx) => {
          const [createdRow] = await trx<UserRow>('users')
            .insert({
              email: input.email.trim().toLowerCase(),
              password_hash: input.passwordHash,
              full_name: input.fullName,
              phone: input.phone,
              role: 'customer',
              cinema_id: null,
              is_email_verified: false,
              is_active: true,
            })
            .returning(USER_COLUMNS);

          if (!createdRow) {
            throw new Error('Failed to create user record');
          }

          await trx('email_verification_tokens').insert({
            user_id: createdRow.id,
            token_hash: input.verificationTokenHash,
            expires_at: input.verificationExpiresAt,
          });

          return mapUserRow(createdRow);
        });

        return { status: 'created', user };
      } catch (err) {
        if (isUniqueViolation(err)) {
          return { status: 'email_conflict' };
        }
        throw err;
      }
    },

    async consumeEmailVerificationToken(
      tokenHash: string,
      now: Date,
    ): Promise<ConsumeEmailVerificationTokenResult> {
      return db.transaction(async (trx) => {
        const tokenRow = (await trx<VerificationTokenRow>('email_verification_tokens')
          .select('id', 'user_id', 'expires_at', 'used_at')
          .where({ token_hash: tokenHash })
          .forUpdate()
          .first()) as
          Pick<VerificationTokenRow, 'id' | 'user_id' | 'expires_at' | 'used_at'> | undefined;

        if (
          !tokenRow ||
          tokenRow.used_at !== null ||
          toDate(tokenRow.expires_at).getTime() <= now.getTime()
        ) {
          return { status: 'invalid' };
        }

        const userRow = (await trx<UserRow>('users')
          .select<UserRow[]>([...USER_COLUMNS])
          .where({ id: tokenRow.user_id })
          .forUpdate()
          .first()) as UserRow | undefined;

        if (!userRow || !userRow.is_active || userRow.locked_at !== null) {
          return { status: 'invalid' };
        }

        await trx('email_verification_tokens')
          .where({ user_id: tokenRow.user_id })
          .whereNull('used_at')
          .update({ used_at: now });

        await trx('users').where({ id: tokenRow.user_id }).update({
          is_email_verified: true,
          updated_at: now,
        });

        return { status: 'verified', userId: tokenRow.user_id };
      });
    },

    async createPasswordResetToken(input: CreatePasswordResetTokenInput): Promise<void> {
      await db.transaction(async (trx) => {
        await trx('password_reset_tokens')
          .where({ user_id: input.userId })
          .whereNull('used_at')
          .update({ used_at: input.now });

        await trx('password_reset_tokens').insert({
          user_id: input.userId,
          token_hash: input.tokenHash,
          expires_at: input.expiresAt,
        });
      });
    },

    async consumePasswordResetTokenAndUpdatePassword(
      input: ConsumePasswordResetTokenInput,
    ): Promise<ConsumePasswordResetTokenResult> {
      return db.transaction(async (trx) => {
        const tokenRow = (await trx<PasswordResetTokenRow>('password_reset_tokens')
          .select('id', 'user_id', 'expires_at', 'used_at')
          .where({ token_hash: input.tokenHash })
          .forUpdate()
          .first()) as
          Pick<PasswordResetTokenRow, 'id' | 'user_id' | 'expires_at' | 'used_at'> | undefined;

        if (
          !tokenRow ||
          tokenRow.used_at !== null ||
          toDate(tokenRow.expires_at).getTime() <= input.now.getTime()
        ) {
          return { status: 'invalid' };
        }

        const userRow = (await trx<UserRow>('users')
          .select<UserRow[]>([...USER_COLUMNS])
          .where({ id: tokenRow.user_id })
          .forUpdate()
          .first()) as UserRow | undefined;

        if (!userRow || !userRow.is_active || userRow.locked_at !== null) {
          return { status: 'invalid' };
        }

        await trx('password_reset_tokens')
          .where({ user_id: tokenRow.user_id })
          .whereNull('used_at')
          .update({ used_at: input.now });

        await trx('users').where({ id: tokenRow.user_id }).update({
          password_hash: input.newPasswordHash,
          updated_at: input.now,
        });

        await trx('refresh_tokens')
          .where({ user_id: tokenRow.user_id })
          .whereNull('revoked_at')
          .update({
            revoked_at: input.now,
            revoked_reason: 'password_changed',
          });

        return { status: 'reset', userId: tokenRow.user_id };
      });
    },

    async updateUserProfile(
      userId: string,
      patch: UpdateUserProfilePatch,
      now: Date,
    ): Promise<UserEntity | null> {
      const updateFields: Record<string, unknown> = {
        updated_at: now,
      };
      if (patch.fullName !== undefined) {
        updateFields.full_name = patch.fullName;
      }
      if (patch.phone !== undefined) {
        updateFields.phone = patch.phone;
      }

      const [updated] = await db<UserRow>('users')
        .where({ id: userId })
        .update(updateFields)
        .returning(USER_COLUMNS);

      return updated ? mapUserRow(updated) : null;
    },

    async updatePasswordAndRevokeSessions(
      userId: string,
      newPasswordHash: string,
      now: Date,
    ): Promise<boolean> {
      return db.transaction(async (trx) => {
        const updatedCount = await trx('users')
          .where({ id: userId, is_active: true })
          .whereNull('locked_at')
          .update({
            password_hash: newPasswordHash,
            updated_at: now,
          });

        if (updatedCount === 0) {
          return false;
        }

        await trx('password_reset_tokens')
          .where({ user_id: userId })
          .whereNull('used_at')
          .update({ used_at: now });

        await trx('refresh_tokens').where({ user_id: userId }).whereNull('revoked_at').update({
          revoked_at: now,
          revoked_reason: 'password_changed',
        });

        return true;
      });
    },

    async lockUserAccountAndRevokeSessions(userId: string, now: Date): Promise<UserEntity | null> {
      return db.transaction(async (trx) => {
        const [updated] = await trx<UserRow>('users')
          .where({ id: userId })
          .update({
            is_active: false,
            locked_at: now,
            updated_at: now,
          })
          .returning(USER_COLUMNS);

        if (!updated) {
          return null;
        }

        await trx('refresh_tokens').where({ user_id: userId }).whereNull('revoked_at').update({
          revoked_at: now,
          revoked_reason: 'account_locked',
        });

        return mapUserRow(updated);
      });
    },

    async listAdminUsers(
      query: AdminUserListQuery,
    ): Promise<{ items: AdminUserEntity[]; totalItems: number }> {
      const baseQuery = db<AdminUserRow>('users');

      if (query.role !== undefined) {
        baseQuery.where('users.role', query.role);
      }
      if (query.cinemaId !== undefined) {
        baseQuery.where('users.cinema_id', query.cinemaId);
      }
      if (query.isActive !== undefined) {
        baseQuery.where('users.is_active', query.isActive);
      }
      if (query.q !== undefined) {
        const pattern = `%${escapeLikePattern(query.q)}%`;
        baseQuery.where((qb) => {
          qb.whereRaw("users.full_name ILIKE ? ESCAPE '\\'", [pattern])
            .orWhereRaw("users.email ILIKE ? ESCAPE '\\'", [pattern])
            .orWhereRaw("users.phone ILIKE ? ESCAPE '\\'", [pattern]);
        });
      }

      const countRow = await baseQuery
        .clone()
        .count<{ count: string | number }>('users.id as count')
        .first();
      const totalItems = Number(countRow?.count ?? 0);

      const sortColumn = ADMIN_USER_SORT_COLUMN_MAP[query.sortBy];
      const offset = (query.page - 1) * query.pageSize;
      const rows = (await baseQuery
        .clone()
        .leftJoin('cinemas', 'cinemas.id', 'users.cinema_id')
        .select<AdminUserRow[]>([...ADMIN_USER_SELECT_COLUMNS])
        .orderBy(sortColumn, query.sortOrder)
        .orderBy('users.id', 'asc')
        .limit(query.pageSize)
        .offset(offset)) as AdminUserRow[];

      return {
        items: rows.map(mapAdminUserRow),
        totalItems,
      };
    },

    async findAdminUserById(userId: string): Promise<AdminUserEntity | null> {
      const row = (await db<AdminUserRow>('users')
        .leftJoin('cinemas', 'cinemas.id', 'users.cinema_id')
        .select<AdminUserRow[]>([...ADMIN_USER_SELECT_COLUMNS])
        .where('users.id', userId)
        .first()) as AdminUserRow | undefined;

      return row ? mapAdminUserRow(row) : null;
    },

    async createAdminUser(input: CreateAdminUserRecordInput): Promise<CreateAdminUserRecordResult> {
      try {
        return await db.transaction(async (trx) => {
          let cinemaName: string | null = null;
          if (input.cinemaId !== null) {
            const cinema = await trx<{ id: string; name: string }>('cinemas')
              .select('id', 'name')
              .where({ id: input.cinemaId })
              .first();
            if (!cinema) {
              return { status: 'cinema_not_found' } as const;
            }
            cinemaName = cinema.name;
          }

          const [createdRow] = await trx<UserRow>('users')
            .insert({
              email: input.email.trim().toLowerCase(),
              password_hash: input.passwordHash,
              full_name: input.fullName,
              phone: input.phone,
              role: input.role,
              cinema_id: input.cinemaId,
              is_email_verified: input.isEmailVerified,
              is_active: input.isActive,
              locked_at: input.lockedAt,
              created_at: input.now,
              updated_at: input.now,
            })
            .returning(USER_COLUMNS);

          if (!createdRow) {
            throw new Error('Failed to create user record');
          }

          return {
            status: 'created',
            user: {
              ...mapUserRow(createdRow),
              cinemaName,
            },
          } as const;
        });
      } catch (err) {
        if (isUniqueViolation(err)) {
          return { status: 'email_conflict' };
        }
        if (isForeignKeyViolation(err)) {
          return { status: 'cinema_not_found' };
        }
        throw err;
      }
    },

    async updateAdminUser(
      userId: string,
      resolveUpdate: (existing: UserEntity) => ResolvedAdminUserUpdate,
      now: Date,
    ): Promise<UpdateAdminUserRecordResult> {
      try {
        return await db.transaction(async (trx) => {
          const existingRow = (await trx<UserRow>('users')
            .select<UserRow[]>([...USER_COLUMNS])
            .where({ id: userId })
            .forUpdate()
            .first()) as UserRow | undefined;

          if (!existingRow) {
            return { status: 'not_found' } as const;
          }

          const resolved = resolveUpdate(mapUserRow(existingRow));

          let cinemaName: string | null = null;
          if (resolved.cinemaId !== null) {
            const cinema = await trx<{ id: string; name: string }>('cinemas')
              .select('id', 'name')
              .where({ id: resolved.cinemaId })
              .first();
            if (!cinema) {
              return { status: 'cinema_not_found' } as const;
            }
            cinemaName = cinema.name;
          }

          const updateFields: Record<string, unknown> = {
            role: resolved.role,
            cinema_id: resolved.cinemaId,
            is_email_verified: resolved.isEmailVerified,
            is_active: resolved.isActive,
            locked_at: resolved.lockedAt,
            updated_at: now,
          };
          if (resolved.fullName !== undefined) {
            updateFields.full_name = resolved.fullName;
          }
          if (resolved.phone !== undefined) {
            updateFields.phone = resolved.phone;
          }

          const [updatedRow] = await trx<UserRow>('users')
            .where({ id: userId })
            .update(updateFields)
            .returning(USER_COLUMNS);

          if (!updatedRow) {
            return { status: 'not_found' } as const;
          }

          if (resolved.shouldRevokeSessions) {
            await trx('refresh_tokens').where({ user_id: userId }).whereNull('revoked_at').update({
              revoked_at: now,
              revoked_reason: 'account_locked',
            });
          }

          return {
            status: 'updated',
            user: {
              ...mapUserRow(updatedRow),
              cinemaName,
            },
          } as const;
        });
      } catch (err) {
        if (isForeignKeyViolation(err)) {
          return { status: 'cinema_not_found' };
        }
        throw err;
      }
    },

    async createRefreshToken(input: CreateRefreshTokenInput): Promise<{ id: string }> {
      const [inserted] = await db('refresh_tokens')
        .insert({
          user_id: input.userId,
          family_id: input.familyId,
          token_hash: input.tokenHash,
          expires_at: input.expiresAt,
          user_agent: sanitizeUserAgent(input.userAgent),
          ip_address: sanitizeIpAddress(input.ipAddress),
        })
        .returning<{ id: string }[]>('id');

      if (!inserted) {
        throw new Error('Failed to insert refresh token');
      }

      return { id: inserted.id };
    },

    async revokeRefreshTokenByHash(
      tokenHash: string,
      reason: RefreshRevokedReason,
      now: Date,
    ): Promise<void> {
      await db('refresh_tokens').where({ token_hash: tokenHash }).whereNull('revoked_at').update({
        revoked_at: now,
        revoked_reason: reason,
      });
    },
  };
}
