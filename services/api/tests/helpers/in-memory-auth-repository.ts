import { randomUUID } from 'node:crypto';
import type { AdminUserListQuery, UpdateAdminUserRequest } from '@ctbs/shared';
import { resolveAdminUserUpdate } from '../../src/auth/admin-users.js';
import type {
  RefreshTokenStore,
  RotateTokenInput,
  RotateTokenResult,
} from '../../src/auth/refresh-token.js';
import type {
  AdminUserEntity,
  AuthRepository,
  ConsumeEmailVerificationTokenResult,
  ConsumePasswordResetTokenInput,
  ConsumePasswordResetTokenResult,
  CreateAdminUserRecordInput,
  CreateAdminUserRecordResult,
  CreatePasswordResetTokenInput,
  CreateRefreshTokenInput,
  CreateUserWithVerificationTokenInput,
  CreateUserWithVerificationTokenResult,
  UpdateAdminUserRecordResult,
  UpdateUserProfilePatch,
  UserEntity,
} from '../../src/auth/repository.js';
import {
  AuthError,
  type RefreshRevokedReason,
  type RefreshTokenRecord,
} from '../../src/auth/types.js';

export interface StoredRefreshToken extends RefreshTokenRecord {
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: Date;
}

export interface StoredVerificationToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface StoredPasswordResetToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface InMemoryAuthRepositoryOptions {
  cinemas?: Array<{ id: string; name: string }>;
}

export interface InMemoryAuthRepository extends AuthRepository {
  seedCinema(id: string, name: string): void;
  seedUser(user: UserEntity): void;
  getRefreshTokensForUser(userId: string): StoredRefreshToken[];
  getVerificationTokensForUser(userId: string): StoredVerificationToken[];
  getPasswordResetTokensForUser(userId: string): StoredPasswordResetToken[];
}

interface StateSnapshot {
  cinemas: Map<string, string>;
  users: Map<string, UserEntity>;
  refreshTokens: Map<string, StoredRefreshToken>;
  verificationTokens: Map<string, StoredVerificationToken>;
  passwordResetTokens: Map<string, StoredPasswordResetToken>;
}

function cloneState(state: StateSnapshot): StateSnapshot {
  return {
    cinemas: new Map(state.cinemas),
    users: new Map(
      Array.from(state.users.entries(), ([id, user]) => [
        id,
        {
          ...user,
          lockedAt: user.lockedAt ? new Date(user.lockedAt) : null,
          createdAt: new Date(user.createdAt),
          updatedAt: new Date(user.updatedAt),
        },
      ]),
    ),
    refreshTokens: new Map(
      Array.from(state.refreshTokens.entries(), ([id, token]) => [
        id,
        {
          ...token,
          expiresAt: new Date(token.expiresAt),
          revokedAt: token.revokedAt ? new Date(token.revokedAt) : null,
          createdAt: new Date(token.createdAt),
        },
      ]),
    ),
    verificationTokens: new Map(
      Array.from(state.verificationTokens.entries(), ([id, token]) => [
        id,
        {
          ...token,
          expiresAt: new Date(token.expiresAt),
          usedAt: token.usedAt ? new Date(token.usedAt) : null,
        },
      ]),
    ),
    passwordResetTokens: new Map(
      Array.from(state.passwordResetTokens.entries(), ([id, token]) => [
        id,
        {
          ...token,
          expiresAt: new Date(token.expiresAt),
          usedAt: token.usedAt ? new Date(token.usedAt) : null,
        },
      ]),
    ),
  };
}

/**
 * In-memory AuthRepository faithful to PostgreSQL constraints, SHA-256 token hashes,
 * single-use verification/reset tokens, and transactional refresh token rotation.
 */
export function createInMemoryAuthRepository(
  options: InMemoryAuthRepositoryOptions = {},
): InMemoryAuthRepository {
  let state: StateSnapshot = {
    cinemas: new Map(options.cinemas?.map((c) => [c.id, c.name]) ?? []),
    users: new Map(),
    refreshTokens: new Map(),
    verificationTokens: new Map(),
    passwordResetTokens: new Map(),
  };

  function toAdminUserEntity(user: UserEntity): AdminUserEntity {
    return {
      ...user,
      lockedAt: user.lockedAt ? new Date(user.lockedAt) : null,
      createdAt: new Date(user.createdAt),
      updatedAt: new Date(user.updatedAt),
      cinemaName: user.cinemaId ? (state.cinemas.get(user.cinemaId) ?? null) : null,
    };
  }

  function buildStore(getState: () => StateSnapshot, allowTxWrapper: boolean): RefreshTokenStore {
    const store: RefreshTokenStore = {
      async findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
        for (const token of getState().refreshTokens.values()) {
          if (token.tokenHash === tokenHash) {
            return { ...token };
          }
        }
        return null;
      },

      async rotateToken(input: RotateTokenInput): Promise<RotateTokenResult> {
        const targetState = getState();
        const prev = targetState.refreshTokens.get(input.previousTokenId);
        if (!prev || prev.revokedAt !== null) {
          return { status: 'already_revoked' };
        }

        const newTokenId = randomUUID();
        const nextToken: StoredRefreshToken = {
          id: newTokenId,
          userId: input.userId,
          familyId: input.familyId,
          tokenHash: input.newTokenHash,
          replacedByTokenId: null,
          expiresAt: input.expiresAt,
          revokedAt: null,
          revokedReason: null,
          userAgent: input.userAgent,
          ipAddress: input.ipAddress,
          createdAt: new Date(),
        };

        targetState.refreshTokens.set(newTokenId, nextToken);
        prev.revokedAt = new Date();
        prev.revokedReason = 'rotated';
        prev.replacedByTokenId = newTokenId;

        return { status: 'rotated', newTokenId };
      },

      async revokeFamily(familyId: string, reason: RefreshRevokedReason): Promise<void> {
        const now = new Date();
        for (const token of getState().refreshTokens.values()) {
          if (token.familyId === familyId && token.revokedAt === null) {
            token.revokedAt = now;
            token.revokedReason = reason;
          }
        }
      },

      async revokeAllForUser(userId: string, reason: RefreshRevokedReason): Promise<void> {
        const now = new Date();
        for (const token of getState().refreshTokens.values()) {
          if (token.userId === userId && token.revokedAt === null) {
            token.revokedAt = now;
            token.revokedReason = reason;
          }
        }
      },
    };

    if (allowTxWrapper) {
      store.withTransaction = async <T>(
        fn: (txStore: RefreshTokenStore) => Promise<T>,
      ): Promise<T> => {
        const staged = cloneState(state);
        try {
          const result = await fn(buildStore(() => staged, false));
          state = staged;
          return result;
        } catch (err) {
          if (err instanceof AuthError && err.code === 'AUTH_REFRESH_REUSE_DETECTED') {
            state = staged;
          }
          throw err;
        }
      };
    }

    return store;
  }

  return {
    refreshTokenStore: buildStore(() => state, true),

    async findUserByEmail(email: string): Promise<UserEntity | null> {
      const normalized = email.trim().toLowerCase();
      for (const user of state.users.values()) {
        if (user.email.toLowerCase() === normalized) {
          return { ...user };
        }
      }
      return null;
    },

    async findUserById(userId: string): Promise<UserEntity | null> {
      const user = state.users.get(userId);
      return user ? { ...user } : null;
    },

    async createUserWithVerificationToken(
      input: CreateUserWithVerificationTokenInput,
    ): Promise<CreateUserWithVerificationTokenResult> {
      const normalizedEmail = input.email.trim().toLowerCase();
      for (const existing of state.users.values()) {
        if (existing.email.toLowerCase() === normalizedEmail) {
          return { status: 'email_conflict' };
        }
      }

      const now = new Date();
      const user: UserEntity = {
        id: randomUUID(),
        email: normalizedEmail,
        passwordHash: input.passwordHash,
        fullName: input.fullName,
        phone: input.phone,
        role: 'customer',
        cinemaId: null,
        isEmailVerified: false,
        isActive: true,
        lockedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      state.users.set(user.id, user);

      const verification: StoredVerificationToken = {
        id: randomUUID(),
        userId: user.id,
        tokenHash: input.verificationTokenHash,
        expiresAt: input.verificationExpiresAt,
        usedAt: null,
      };
      state.verificationTokens.set(verification.id, verification);

      return { status: 'created', user: { ...user } };
    },

    async consumeEmailVerificationToken(
      tokenHash: string,
      now: Date,
    ): Promise<ConsumeEmailVerificationTokenResult> {
      let matched: StoredVerificationToken | null = null;
      for (const record of state.verificationTokens.values()) {
        if (record.tokenHash === tokenHash) {
          matched = record;
          break;
        }
      }

      if (!matched || matched.usedAt !== null || matched.expiresAt.getTime() <= now.getTime()) {
        return { status: 'invalid' };
      }

      const user = state.users.get(matched.userId);
      if (!user || !user.isActive || user.lockedAt !== null) {
        return { status: 'invalid' };
      }

      for (const record of state.verificationTokens.values()) {
        if (record.userId === user.id && record.usedAt === null) {
          record.usedAt = now;
        }
      }
      user.isEmailVerified = true;
      user.updatedAt = now;

      return { status: 'verified', userId: user.id };
    },

    async createPasswordResetToken(input: CreatePasswordResetTokenInput): Promise<void> {
      for (const record of state.passwordResetTokens.values()) {
        if (record.userId === input.userId && record.usedAt === null) {
          record.usedAt = input.now;
        }
      }

      const token: StoredPasswordResetToken = {
        id: randomUUID(),
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
        usedAt: null,
      };
      state.passwordResetTokens.set(token.id, token);
    },

    async consumePasswordResetTokenAndUpdatePassword(
      input: ConsumePasswordResetTokenInput,
    ): Promise<ConsumePasswordResetTokenResult> {
      let matched: StoredPasswordResetToken | null = null;
      for (const record of state.passwordResetTokens.values()) {
        if (record.tokenHash === input.tokenHash) {
          matched = record;
          break;
        }
      }

      if (
        !matched ||
        matched.usedAt !== null ||
        matched.expiresAt.getTime() <= input.now.getTime()
      ) {
        return { status: 'invalid' };
      }

      const user = state.users.get(matched.userId);
      if (!user || !user.isActive || user.lockedAt !== null) {
        return { status: 'invalid' };
      }

      for (const record of state.passwordResetTokens.values()) {
        if (record.userId === user.id && record.usedAt === null) {
          record.usedAt = input.now;
        }
      }

      user.passwordHash = input.newPasswordHash;
      user.updatedAt = input.now;

      for (const token of state.refreshTokens.values()) {
        if (token.userId === user.id && token.revokedAt === null) {
          token.revokedAt = input.now;
          token.revokedReason = 'password_changed';
        }
      }

      return { status: 'reset', userId: user.id };
    },

    async updateUserProfile(
      userId: string,
      patch: UpdateUserProfilePatch,
      now: Date,
    ): Promise<UserEntity | null> {
      const user = state.users.get(userId);
      if (!user) {
        return null;
      }

      if (patch.fullName !== undefined) {
        user.fullName = patch.fullName;
      }
      if (patch.phone !== undefined) {
        user.phone = patch.phone;
      }
      user.updatedAt = now;
      return { ...user };
    },

    async updatePasswordAndRevokeSessions(
      userId: string,
      newPasswordHash: string,
      now: Date,
    ): Promise<boolean> {
      const user = state.users.get(userId);
      if (!user || !user.isActive || user.lockedAt !== null) {
        return false;
      }

      user.passwordHash = newPasswordHash;
      user.updatedAt = now;

      for (const record of state.passwordResetTokens.values()) {
        if (record.userId === userId && record.usedAt === null) {
          record.usedAt = now;
        }
      }

      for (const token of state.refreshTokens.values()) {
        if (token.userId === userId && token.revokedAt === null) {
          token.revokedAt = now;
          token.revokedReason = 'password_changed';
        }
      }
      return true;
    },

    async lockUserAccountAndRevokeSessions(userId: string, now: Date): Promise<UserEntity | null> {
      const user = state.users.get(userId);
      if (!user) {
        return null;
      }

      user.isActive = false;
      user.lockedAt = now;
      user.updatedAt = now;

      for (const token of state.refreshTokens.values()) {
        if (token.userId === userId && token.revokedAt === null) {
          token.revokedAt = now;
          token.revokedReason = 'account_locked';
        }
      }
      return { ...user };
    },

    async listAdminUsers(
      query: AdminUserListQuery,
    ): Promise<{ items: AdminUserEntity[]; totalItems: number }> {
      let filtered = Array.from(state.users.values());

      if (query.role !== undefined) {
        filtered = filtered.filter((u) => u.role === query.role);
      }
      if (query.cinemaId !== undefined) {
        filtered = filtered.filter((u) => u.cinemaId === query.cinemaId);
      }
      if (query.isActive !== undefined) {
        filtered = filtered.filter((u) => u.isActive === query.isActive);
      }
      if (query.q !== undefined) {
        const needle = query.q.toLowerCase();
        filtered = filtered.filter(
          (u) =>
            u.fullName.toLowerCase().includes(needle) ||
            u.email.toLowerCase().includes(needle) ||
            (u.phone?.toLowerCase().includes(needle) ?? false),
        );
      }

      const direction = query.sortOrder === 'asc' ? 1 : -1;
      filtered.sort((a, b) => {
        let cmp = 0;
        switch (query.sortBy) {
          case 'createdAt':
            cmp = a.createdAt.getTime() - b.createdAt.getTime();
            break;
          case 'fullName':
            cmp = a.fullName < b.fullName ? -1 : a.fullName > b.fullName ? 1 : 0;
            break;
          case 'email':
            cmp = a.email < b.email ? -1 : a.email > b.email ? 1 : 0;
            break;
          case 'role':
            cmp = a.role < b.role ? -1 : a.role > b.role ? 1 : 0;
            break;
        }
        if (cmp !== 0) {
          return cmp * direction;
        }
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });

      const totalItems = filtered.length;
      const offset = (query.page - 1) * query.pageSize;
      const pageItems = filtered.slice(offset, offset + query.pageSize).map(toAdminUserEntity);

      return { items: pageItems, totalItems };
    },

    async findAdminUserById(userId: string): Promise<AdminUserEntity | null> {
      const user = state.users.get(userId);
      return user ? toAdminUserEntity(user) : null;
    },

    async createAdminUser(input: CreateAdminUserRecordInput): Promise<CreateAdminUserRecordResult> {
      const normalizedEmail = input.email.trim().toLowerCase();
      for (const existing of state.users.values()) {
        if (existing.email.toLowerCase() === normalizedEmail) {
          return { status: 'email_conflict' };
        }
      }

      if (input.cinemaId !== null && !state.cinemas.has(input.cinemaId)) {
        return { status: 'cinema_not_found' };
      }

      const user: UserEntity = {
        id: randomUUID(),
        email: normalizedEmail,
        passwordHash: input.passwordHash,
        fullName: input.fullName,
        phone: input.phone,
        role: input.role,
        cinemaId: input.cinemaId,
        isEmailVerified: input.isEmailVerified,
        isActive: input.isActive,
        lockedAt: input.lockedAt,
        createdAt: input.now,
        updatedAt: input.now,
      };
      state.users.set(user.id, user);

      return { status: 'created', user: toAdminUserEntity(user) };
    },

    async updateAdminUser(
      userId: string,
      input: UpdateAdminUserRequest,
      actorUserId: string,
      now: Date,
    ): Promise<UpdateAdminUserRecordResult> {
      const existing = state.users.get(userId);
      if (!existing) {
        return { status: 'not_found' };
      }

      const resolved = resolveAdminUserUpdate({ ...existing }, input, actorUserId, now);

      if (resolved.cinemaId !== null && !state.cinemas.has(resolved.cinemaId)) {
        return { status: 'cinema_not_found' };
      }

      if (resolved.fullName !== undefined) {
        existing.fullName = resolved.fullName;
      }
      if (resolved.phone !== undefined) {
        existing.phone = resolved.phone;
      }
      existing.role = resolved.role;
      existing.cinemaId = resolved.cinemaId;
      existing.isActive = resolved.isActive;
      existing.lockedAt = resolved.lockedAt;
      existing.updatedAt = now;

      if (resolved.shouldRevokeSessions) {
        for (const token of state.refreshTokens.values()) {
          if (token.userId === userId && token.revokedAt === null) {
            token.revokedAt = now;
            token.revokedReason = 'account_locked';
          }
        }
      }

      return { status: 'updated', user: toAdminUserEntity(existing) };
    },

    seedCinema(id: string, name: string): void {
      state.cinemas.set(id, name);
    },

    seedUser(user: UserEntity): void {
      state.users.set(user.id, {
        ...user,
        lockedAt: user.lockedAt ? new Date(user.lockedAt) : null,
        createdAt: new Date(user.createdAt),
        updatedAt: new Date(user.updatedAt),
      });
    },

    async createRefreshToken(input: CreateRefreshTokenInput): Promise<{ id: string }> {
      const id = randomUUID();
      state.refreshTokens.set(id, {
        id,
        userId: input.userId,
        familyId: input.familyId,
        tokenHash: input.tokenHash,
        replacedByTokenId: null,
        expiresAt: input.expiresAt,
        revokedAt: null,
        revokedReason: null,
        userAgent: input.userAgent,
        ipAddress: input.ipAddress,
        createdAt: new Date(),
      });
      return { id };
    },

    async revokeRefreshTokenByHash(
      tokenHash: string,
      reason: RefreshRevokedReason,
      now: Date,
    ): Promise<void> {
      for (const token of state.refreshTokens.values()) {
        if (token.tokenHash === tokenHash && token.revokedAt === null) {
          token.revokedAt = now;
          token.revokedReason = reason;
        }
      }
    },

    getRefreshTokensForUser(userId: string): StoredRefreshToken[] {
      return Array.from(state.refreshTokens.values())
        .filter((t) => t.userId === userId)
        .map((t) => ({ ...t }));
    },

    getVerificationTokensForUser(userId: string): StoredVerificationToken[] {
      return Array.from(state.verificationTokens.values())
        .filter((t) => t.userId === userId)
        .map((t) => ({ ...t }));
    },

    getPasswordResetTokensForUser(userId: string): StoredPasswordResetToken[] {
      return Array.from(state.passwordResetTokens.values())
        .filter((t) => t.userId === userId)
        .map((t) => ({ ...t }));
    },
  };
}
