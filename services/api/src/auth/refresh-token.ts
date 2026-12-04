import { createHash, randomBytes } from 'node:crypto';
import { AuthError, type RefreshRevokedReason, type RefreshTokenRecord } from './types.js';

export interface GeneratedRefreshToken {
  rawToken: string;
  tokenHash: string;
}

export type RefreshTokenEvaluation =
  | { status: 'invalid' }
  | { status: 'expired'; tokenId: string }
  | { status: 'reuse_detected'; familyId: string; userId: string }
  | { status: 'valid'; record: RefreshTokenRecord };

export interface RotateTokenInput {
  previousTokenId: string;
  userId: string;
  familyId: string;
  newTokenHash: string;
  expiresAt: Date;
  userAgent: string | null;
  ipAddress: string | null;
}

export type RotateTokenResult =
  { status: 'rotated'; newTokenId: string } | { status: 'already_revoked' };

export interface RefreshTokenStore {
  withTransaction?<T>(fn: (txStore: RefreshTokenStore) => Promise<T>): Promise<T>;
  findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  rotateToken(input: RotateTokenInput): Promise<RotateTokenResult>;
  revokeFamily(familyId: string, reason: RefreshRevokedReason): Promise<void>;
  revokeAllForUser(userId: string, reason: RefreshRevokedReason): Promise<void>;
}

export interface RotateRefreshTokenOptions {
  ttlDays: number;
  userAgent?: string | null;
  ipAddress?: string | null;
  now?: Date;
}

export interface RotatedRefreshToken {
  rawToken: string;
  tokenHash: string;
  tokenId: string;
  familyId: string;
  userId: string;
  expiresAt: Date;
}

/**
 * Compute the 64-character SHA-256 hex digest persisted in refresh_tokens.token_hash.
 */
export function hashRefreshToken(rawToken: string): string {
  if (typeof rawToken !== 'string' || rawToken.trim().length === 0) {
    throw new Error('Refresh token must be a non-empty string');
  }
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

/**
 * Generate a 256-bit random opaque refresh token and its SHA-256 database hash.
 */
export function generateRefreshToken(): GeneratedRefreshToken {
  const rawToken = randomBytes(32).toString('base64url');
  return {
    rawToken,
    tokenHash: hashRefreshToken(rawToken),
  };
}

/**
 * Evaluate a stored refresh token record for validity, expiry, or reuse.
 */
export function evaluateRefreshTokenState(
  record: RefreshTokenRecord | null,
  now: Date = new Date(),
): RefreshTokenEvaluation {
  if (!record) {
    return { status: 'invalid' };
  }
  if (record.revokedAt !== null) {
    return {
      status: 'reuse_detected',
      familyId: record.familyId,
      userId: record.userId,
    };
  }
  if (record.expiresAt.getTime() <= now.getTime()) {
    return { status: 'expired', tokenId: record.id };
  }
  return { status: 'valid', record };
}

/**
 * Perform single-use refresh token rotation inside a transaction (when supported by store)
 * with atomic revocation checks and automatic token-family revocation on reuse detection.
 */
export async function rotateRefreshToken(
  rawToken: string,
  store: RefreshTokenStore,
  options: RotateRefreshTokenOptions,
): Promise<RotatedRefreshToken> {
  if (typeof rawToken !== 'string' || rawToken.trim().length === 0) {
    throw new AuthError(401, 'AUTH_INVALID_TOKEN', 'Invalid or expired refresh token');
  }

  const now = options.now ?? new Date();
  const tokenHash = hashRefreshToken(rawToken);

  const executeRotation = async (txStore: RefreshTokenStore): Promise<RotatedRefreshToken> => {
    const record = await txStore.findByTokenHash(tokenHash);
    const evaluation = evaluateRefreshTokenState(record, now);

    if (evaluation.status === 'reuse_detected') {
      await txStore.revokeFamily(evaluation.familyId, 'reuse_detected');
      throw new AuthError(401, 'AUTH_REFRESH_REUSE_DETECTED', 'Refresh token reuse detected');
    }

    if (evaluation.status !== 'valid') {
      throw new AuthError(401, 'AUTH_INVALID_TOKEN', 'Invalid or expired refresh token');
    }

    const next = generateRefreshToken();
    const expiresAt = new Date(now.getTime() + options.ttlDays * 24 * 60 * 60 * 1000);
    const result = await txStore.rotateToken({
      previousTokenId: evaluation.record.id,
      userId: evaluation.record.userId,
      familyId: evaluation.record.familyId,
      newTokenHash: next.tokenHash,
      expiresAt,
      userAgent: options.userAgent ?? null,
      ipAddress: options.ipAddress ?? null,
    });

    if (result.status === 'already_revoked') {
      await txStore.revokeFamily(evaluation.record.familyId, 'reuse_detected');
      throw new AuthError(401, 'AUTH_REFRESH_REUSE_DETECTED', 'Refresh token reuse detected');
    }

    return {
      rawToken: next.rawToken,
      tokenHash: next.tokenHash,
      tokenId: result.newTokenId,
      familyId: evaluation.record.familyId,
      userId: evaluation.record.userId,
      expiresAt,
    };
  };

  return store.withTransaction ? store.withTransaction(executeRotation) : executeRotation(store);
}
