import { randomBytes, randomUUID } from 'node:crypto';
import type {
  AuthTokenResponse,
  AuthUser,
  ChangePasswordRequest,
  ForgotPasswordRequest,
  LoginRequest,
  MessageResponse,
  RefreshTokenResponse,
  RegisterRequest,
  ResetPasswordRequest,
  UpdateProfileRequest,
  VerifyEmailRequest,
} from '@ctbs/shared';
import bcrypt from 'bcrypt';
import type { Logger } from 'pino';
import { AppError } from '../lib/errors.js';
import type { NotificationClient } from '../lib/notification-client.js';
import type { AuthConfig } from './config.js';
import { signAccessToken } from './jwt.js';
import { generateRefreshToken, hashRefreshToken, rotateRefreshToken } from './refresh-token.js';
import type { AuthRepository, UserEntity } from './repository.js';
import { AuthError } from './types.js';

export const DEFAULT_BCRYPT_ROUNDS = 10;
export const DEFAULT_VERIFICATION_TOKEN_TTL_HOURS = 24;
export const DEFAULT_PASSWORD_RESET_TOKEN_TTL_MINUTES = 60;

export interface AuthServiceOptions {
  authConfig: AuthConfig;
  repository: AuthRepository;
  notificationClient?: NotificationClient;
  logger: Logger;
  spaBaseUrl: string;
  bcryptRounds?: number;
  verificationTokenTtlHours?: number;
  passwordResetTokenTtlMinutes?: number;
  now?: () => Date;
}

export interface RequestMeta {
  requestId?: string;
  userAgent: string | null;
  ipAddress: string | null;
}

export interface AuthSessionResult {
  response: AuthTokenResponse;
  refreshToken: string;
}

export interface RefreshSessionResult {
  response: RefreshTokenResponse;
  refreshToken: string;
}

export interface AuthService {
  register(input: RegisterRequest, meta: { requestId?: string }): Promise<MessageResponse>;
  verifyEmail(input: VerifyEmailRequest): Promise<MessageResponse>;
  login(
    input: LoginRequest,
    meta: Pick<RequestMeta, 'userAgent' | 'ipAddress'>,
  ): Promise<AuthSessionResult>;
  refresh(
    rawRefreshToken: string | undefined,
    meta: Pick<RequestMeta, 'userAgent' | 'ipAddress'>,
  ): Promise<RefreshSessionResult>;
  logout(rawRefreshToken: string | undefined): Promise<MessageResponse>;
  forgotPassword(
    input: ForgotPasswordRequest,
    meta: { requestId?: string },
  ): Promise<MessageResponse>;
  resetPassword(input: ResetPasswordRequest): Promise<MessageResponse>;
  getProfile(userId: string): Promise<AuthUser>;
  updateProfile(userId: string, input: UpdateProfileRequest): Promise<AuthUser>;
  changePassword(userId: string, input: ChangePasswordRequest): Promise<MessageResponse>;
  lockUserAccount(userId: string): Promise<AuthUser | null>;
}

/**
 * Project a UserEntity onto the public AuthUser DTO, omitting passwordHash and lockedAt.
 */
export function toAuthUserDto(user: UserEntity): AuthUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    cinemaId: user.cinemaId,
    isEmailVerified: user.isEmailVerified,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

function buildSpaActionUrl(baseUrl: string, pathSegment: string, rawToken: string): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  return `${normalizedBase}${pathSegment}?token=${encodeURIComponent(rawToken)}`;
}

/**
 * Create the core authentication domain service orchestrating bcrypt hashing,
 * 15m JWT issuance, refresh token rotation, and Ed25519 notification dispatch.
 */
export function createAuthService(options: AuthServiceOptions): AuthService {
  const { authConfig, repository, notificationClient, logger, spaBaseUrl } = options;
  const bcryptRounds = options.bcryptRounds ?? DEFAULT_BCRYPT_ROUNDS;
  const verificationTokenTtlHours =
    options.verificationTokenTtlHours ?? DEFAULT_VERIFICATION_TOKEN_TTL_HOURS;
  const passwordResetTokenTtlMinutes =
    options.passwordResetTokenTtlMinutes ?? DEFAULT_PASSWORD_RESET_TOKEN_TTL_MINUTES;
  const getNow = options.now ?? (() => new Date());

  let dummyHashPromise: Promise<string> | null = null;
  const getDummyHash = (): Promise<string> => {
    if (!dummyHashPromise) {
      dummyHashPromise = bcrypt.hash(randomBytes(24).toString('hex'), bcryptRounds);
    }
    return dummyHashPromise;
  };

  return {
    async register(input: RegisterRequest, meta: { requestId?: string }): Promise<MessageResponse> {
      const now = getNow();
      const normalizedEmail = input.email.trim().toLowerCase();
      const passwordHash = await bcrypt.hash(input.password, bcryptRounds);
      const verificationToken = generateRefreshToken();
      const verificationExpiresAt = new Date(
        now.getTime() + verificationTokenTtlHours * 60 * 60 * 1000,
      );

      const created = await repository.createUserWithVerificationToken({
        email: normalizedEmail,
        passwordHash,
        fullName: input.fullName.trim(),
        phone: input.phone ?? null,
        verificationTokenHash: verificationToken.tokenHash,
        verificationExpiresAt,
      });

      if (created.status === 'email_conflict') {
        throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email is already registered');
      }

      const verificationUrl = buildSpaActionUrl(
        spaBaseUrl,
        '/verify-email',
        verificationToken.rawToken,
      );

      if (notificationClient) {
        try {
          await notificationClient.sendNotification(
            {
              type: 'email_verification',
              recipientEmail: created.user.email,
              recipientName: created.user.fullName,
              payload: {
                verificationUrl,
                expiresInHours: verificationTokenTtlHours,
              },
            },
            meta.requestId ? { requestId: meta.requestId } : undefined,
          );
        } catch (err) {
          logger.error(
            {
              requestId: meta.requestId,
              userId: created.user.id,
              errMessage: err instanceof Error ? err.message : 'Notification dispatch failed',
            },
            'Failed to dispatch verification email',
          );
        }
      } else {
        logger.warn(
          { requestId: meta.requestId, userId: created.user.id },
          'Notification client not configured; verification email was not dispatched',
        );
      }

      return {
        message: 'Registration successful. Please check your email to verify your account.',
      };
    },

    async verifyEmail(input: VerifyEmailRequest): Promise<MessageResponse> {
      const tokenHash = hashRefreshToken(input.token);
      const result = await repository.consumeEmailVerificationToken(tokenHash, getNow());
      if (result.status === 'invalid') {
        throw new AppError(
          400,
          'AUTH_INVALID_VERIFICATION_TOKEN',
          'Invalid or expired verification token',
        );
      }

      return { message: 'Email verified successfully' };
    },

    async login(
      input: LoginRequest,
      meta: Pick<RequestMeta, 'userAgent' | 'ipAddress'>,
    ): Promise<AuthSessionResult> {
      const now = getNow();
      const user = await repository.findUserByEmail(input.email);

      if (!user) {
        await bcrypt.compare(input.password, await getDummyHash());
        throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Invalid email or password');
      }

      const passwordMatched = await bcrypt.compare(input.password, user.passwordHash);
      if (!passwordMatched) {
        throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Invalid email or password');
      }

      if (!user.isActive || user.lockedAt !== null) {
        throw new AppError(401, 'AUTH_ACCOUNT_LOCKED', 'Account is locked or inactive');
      }

      if (!user.isEmailVerified) {
        throw new AppError(
          401,
          'AUTH_EMAIL_NOT_VERIFIED',
          'Please verify your email address before signing in',
        );
      }

      const signed = await signAccessToken(
        {
          userId: user.id,
          role: user.role,
          cinemaId: user.cinemaId,
        },
        authConfig,
        { now },
      );

      const refreshToken = generateRefreshToken();
      const refreshExpiresAt = new Date(
        now.getTime() + authConfig.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
      );

      await repository.createRefreshToken({
        userId: user.id,
        familyId: randomUUID(),
        tokenHash: refreshToken.tokenHash,
        expiresAt: refreshExpiresAt,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
      });

      return {
        response: {
          accessToken: signed.token,
          tokenType: 'Bearer',
          expiresInSeconds: authConfig.accessTokenTtlSeconds,
          user: toAuthUserDto(user),
        },
        refreshToken: refreshToken.rawToken,
      };
    },

    async refresh(
      rawRefreshToken: string | undefined,
      meta: Pick<RequestMeta, 'userAgent' | 'ipAddress'>,
    ): Promise<RefreshSessionResult> {
      if (typeof rawRefreshToken !== 'string' || rawRefreshToken.trim().length === 0) {
        throw new AuthError(401, 'AUTH_INVALID_TOKEN', 'Invalid or expired refresh token');
      }

      const now = getNow();
      const existingRecord = await repository.refreshTokenStore.findByTokenHash(
        hashRefreshToken(rawRefreshToken),
      );
      if (existingRecord) {
        const existingUser = await repository.findUserById(existingRecord.userId);
        if (!existingUser || !existingUser.isActive || existingUser.lockedAt !== null) {
          await repository.refreshTokenStore.revokeAllForUser(
            existingRecord.userId,
            'account_locked',
          );
          throw new AppError(401, 'AUTH_ACCOUNT_LOCKED', 'Account is locked or inactive');
        }
      }

      const rotated = await rotateRefreshToken(rawRefreshToken, repository.refreshTokenStore, {
        ttlDays: authConfig.refreshTokenTtlDays,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        now,
      });

      const user = await repository.findUserById(rotated.userId);
      if (!user || !user.isActive || user.lockedAt !== null || !user.isEmailVerified) {
        await repository.refreshTokenStore.revokeAllForUser(rotated.userId, 'account_locked');
        throw new AppError(401, 'AUTH_ACCOUNT_LOCKED', 'Account is locked or inactive');
      }

      const signed = await signAccessToken(
        {
          userId: user.id,
          role: user.role,
          cinemaId: user.cinemaId,
        },
        authConfig,
        { now },
      );

      return {
        response: {
          accessToken: signed.token,
          tokenType: 'Bearer',
          expiresInSeconds: authConfig.accessTokenTtlSeconds,
        },
        refreshToken: rotated.rawToken,
      };
    },

    async logout(rawRefreshToken: string | undefined): Promise<MessageResponse> {
      if (typeof rawRefreshToken === 'string' && rawRefreshToken.trim().length > 0) {
        const tokenHash = hashRefreshToken(rawRefreshToken);
        await repository.revokeRefreshTokenByHash(tokenHash, 'logout', getNow());
      }

      return { message: 'Logged out successfully' };
    },

    async forgotPassword(
      input: ForgotPasswordRequest,
      meta: { requestId?: string },
    ): Promise<MessageResponse> {
      const now = getNow();
      const user = await repository.findUserByEmail(input.email);

      if (user && user.isActive && user.lockedAt === null) {
        const resetToken = generateRefreshToken();
        const expiresAt = new Date(now.getTime() + passwordResetTokenTtlMinutes * 60 * 1000);

        await repository.createPasswordResetToken({
          userId: user.id,
          tokenHash: resetToken.tokenHash,
          expiresAt,
          now,
        });

        const resetUrl = buildSpaActionUrl(spaBaseUrl, '/reset-password', resetToken.rawToken);

        if (notificationClient) {
          try {
            await notificationClient.sendNotification(
              {
                type: 'password_reset',
                recipientEmail: user.email,
                recipientName: user.fullName,
                payload: {
                  resetUrl,
                  expiresInMinutes: passwordResetTokenTtlMinutes,
                },
              },
              meta.requestId ? { requestId: meta.requestId } : undefined,
            );
          } catch (err) {
            logger.error(
              {
                requestId: meta.requestId,
                userId: user.id,
                errMessage: err instanceof Error ? err.message : 'Notification dispatch failed',
              },
              'Failed to dispatch password reset email',
            );
          }
        } else {
          logger.warn(
            { requestId: meta.requestId, userId: user.id },
            'Notification client not configured; password reset email was not dispatched',
          );
        }
      }

      return {
        message: 'If an account with that email exists, a password reset link has been sent',
      };
    },

    async resetPassword(input: ResetPasswordRequest): Promise<MessageResponse> {
      const now = getNow();
      const tokenHash = hashRefreshToken(input.token);
      const newPasswordHash = await bcrypt.hash(input.newPassword, bcryptRounds);

      const result = await repository.consumePasswordResetTokenAndUpdatePassword({
        tokenHash,
        newPasswordHash,
        now,
      });

      if (result.status === 'invalid') {
        throw new AppError(
          400,
          'AUTH_INVALID_RESET_TOKEN',
          'Invalid or expired password reset token',
        );
      }

      return { message: 'Password reset successfully' };
    },

    async getProfile(userId: string): Promise<AuthUser> {
      const user = await repository.findUserById(userId);
      if (!user) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      if (!user.isActive || user.lockedAt !== null) {
        throw new AppError(401, 'AUTH_ACCOUNT_LOCKED', 'Account is locked or inactive');
      }
      return toAuthUserDto(user);
    },

    async updateProfile(userId: string, input: UpdateProfileRequest): Promise<AuthUser> {
      const now = getNow();
      const existing = await repository.findUserById(userId);
      if (!existing) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      if (!existing.isActive || existing.lockedAt !== null) {
        throw new AppError(401, 'AUTH_ACCOUNT_LOCKED', 'Account is locked or inactive');
      }

      const patch: { fullName?: string; phone?: string | null } = {};
      if (input.fullName !== undefined) {
        patch.fullName = input.fullName.trim();
      }
      if (input.phone !== undefined) {
        patch.phone = input.phone === null ? null : input.phone.trim();
      }

      const updated = await repository.updateUserProfile(userId, patch, now);
      if (!updated) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }

      return toAuthUserDto(updated);
    },

    async changePassword(userId: string, input: ChangePasswordRequest): Promise<MessageResponse> {
      const now = getNow();
      const user = await repository.findUserById(userId);
      if (!user) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      if (!user.isActive || user.lockedAt !== null) {
        throw new AppError(401, 'AUTH_ACCOUNT_LOCKED', 'Account is locked or inactive');
      }

      const currentMatched = await bcrypt.compare(input.currentPassword, user.passwordHash);
      if (!currentMatched) {
        throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Current password is incorrect');
      }

      if (input.newPassword === input.currentPassword) {
        throw new AppError(
          400,
          'AUTH_PASSWORD_UNCHANGED',
          'New password must be different from current password',
        );
      }

      const newPasswordHash = await bcrypt.hash(input.newPassword, bcryptRounds);
      const updated = await repository.updatePasswordAndRevokeSessions(
        userId,
        newPasswordHash,
        now,
      );
      if (!updated) {
        throw new AppError(401, 'AUTH_ACCOUNT_LOCKED', 'Account is locked or inactive');
      }

      return { message: 'Password changed successfully' };
    },

    async lockUserAccount(userId: string): Promise<AuthUser | null> {
      const locked = await repository.lockUserAccountAndRevokeSessions(userId, getNow());
      return locked ? toAuthUserDto(locked) : null;
    },
  };
}
