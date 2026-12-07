import { z } from '../zod.js';
import {
  AuthenticatedRoleSchema,
  type AuthenticatedRole,
  EmailSchema,
  IsoDateTimeSchema,
  PhoneSchema,
  UuidSchema,
} from './common.js';

export const PasswordSchema = z.string().min(8).max(128).openapi({
  description: 'User password (8-128 characters, never returned in responses)',
  example: 'CinemaPass123!',
});

/**
 * Enforce DB invariant chk_users_role_cinema_scope:
 * - staff / manager must belong to a non-null cinemaId
 * - customer / admin must have cinemaId === null
 */
export function isValidRoleCinemaScope(role: AuthenticatedRole, cinemaId: string | null): boolean {
  if (role === 'staff' || role === 'manager') {
    return typeof cinemaId === 'string' && cinemaId.length > 0;
  }
  return cinemaId === null;
}

export const AuthUserSchema = z
  .object({
    id: UuidSchema,
    email: EmailSchema,
    fullName: z.string().min(1).max(150).openapi({ example: 'Nguyen Van A' }),
    phone: PhoneSchema.nullable(),
    role: AuthenticatedRoleSchema,
    cinemaId: UuidSchema.nullable(),
    isEmailVerified: z.boolean().openapi({ example: true }),
    isActive: z.boolean().openapi({ example: true }),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .superRefine((user, ctx) => {
    if (!isValidRoleCinemaScope(user.role, user.cinemaId)) {
      ctx.addIssue({
        code: 'custom',
        path: ['cinemaId'],
        message: 'cinemaId is required for staff/manager and must be null for customer/admin',
      });
    }
  })
  .openapi('AuthUser');

export const RegisterRequestSchema = z
  .object({
    email: EmailSchema,
    password: PasswordSchema,
    fullName: z.string().trim().min(1).max(150).openapi({ example: 'Nguyen Van A' }),
    phone: PhoneSchema.optional(),
  })
  .openapi('RegisterRequest');

export const LoginRequestSchema = z
  .object({
    email: EmailSchema,
    password: z.string().min(1).max(128).openapi({ example: 'CinemaPass123!' }),
  })
  .openapi('LoginRequest');

export const VerifyEmailRequestSchema = z
  .object({
    token: z.string().trim().min(16).max(256).openapi({
      description: 'One-time email verification token',
      example: 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6',
    }),
  })
  .openapi('VerifyEmailRequest');

export const ForgotPasswordRequestSchema = z
  .object({
    email: EmailSchema,
  })
  .openapi('ForgotPasswordRequest');

export const ResetPasswordRequestSchema = z
  .object({
    token: z.string().trim().min(16).max(256).openapi({
      description: 'One-time password reset token',
      example: 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6',
    }),
    newPassword: PasswordSchema,
  })
  .openapi('ResetPasswordRequest');

export const ChangePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(1).max(128).openapi({ example: 'OldPass123!' }),
    newPassword: PasswordSchema,
  })
  .openapi('ChangePasswordRequest');

export const UpdateProfileRequestSchema = z
  .object({
    fullName: z.string().trim().min(1).max(150).optional().openapi({ example: 'Nguyen Van B' }),
    phone: PhoneSchema.nullable().optional(),
  })
  .refine((data) => data.fullName !== undefined || data.phone !== undefined, {
    message: 'At least one profile field must be provided',
  })
  .openapi('UpdateProfileRequest');

export const AuthTokenResponseSchema = z
  .object({
    accessToken: z.string().min(1).openapi({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' }),
    tokenType: z.literal('Bearer').openapi({ example: 'Bearer' }),
    expiresInSeconds: z.number().int().min(1).max(900).openapi({ example: 900 }),
    user: AuthUserSchema,
  })
  .openapi('AuthTokenResponse');

export const RefreshTokenResponseSchema = z
  .object({
    accessToken: z.string().min(1).openapi({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' }),
    tokenType: z.literal('Bearer').openapi({ example: 'Bearer' }),
    expiresInSeconds: z.number().int().min(1).max(900).openapi({ example: 900 }),
  })
  .openapi('RefreshTokenResponse');

export type AuthUser = z.infer<typeof AuthUserSchema>;
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;
export type LoginRequest = z.infer<typeof LoginRequestSchema>;
export type VerifyEmailRequest = z.infer<typeof VerifyEmailRequestSchema>;
export type ForgotPasswordRequest = z.infer<typeof ForgotPasswordRequestSchema>;
export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;
export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequestSchema>;
export type AuthTokenResponse = z.infer<typeof AuthTokenResponseSchema>;
export type RefreshTokenResponse = z.infer<typeof RefreshTokenResponseSchema>;
