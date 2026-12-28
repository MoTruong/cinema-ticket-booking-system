import { describe, expect, it } from 'vitest';
import {
  AdminUserListQuerySchema,
  AdminUserSchema,
  AuthTokenResponseSchema,
  AuthUserSchema,
  CreateAdminUserRequestSchema,
  EmailSchema,
  ErrorResponseSchema,
  HealthResponseSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  LoginRequestSchema,
  PaginationQuerySchema,
  PhoneSchema,
  RegisterRequestSchema,
  UpdateAdminUserRequestSchema,
  UpdateProfileRequestSchema,
  UrlSchema,
  UuidSchema,
  VndAmountSchema,
} from '../src/index.js';

const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';
const CINEMA_UUID = '660e8400-e29b-41d4-a716-446655440001';
const NOW_ISO = '2026-12-20T12:30:00Z';

describe('Common primitives and Auth schemas', () => {
  it('validates UUID v4 and rejects malformed UUIDs', () => {
    expect(UuidSchema.safeParse(VALID_UUID).success).toBe(true);
    expect(UuidSchema.safeParse('not-a-uuid').success).toBe(false);
    expect(UuidSchema.safeParse('12345').success).toBe(false);
  });

  it('validates email, phone, ISO date, and ISO datetime', () => {
    expect(EmailSchema.safeParse('customer@example.com').success).toBe(true);
    expect(EmailSchema.safeParse('invalid-email').success).toBe(false);

    expect(PhoneSchema.safeParse('0901234567').success).toBe(true);
    expect(PhoneSchema.safeParse('+84 90 123 4567').success).toBe(true);
    expect(PhoneSchema.safeParse('123').success).toBe(false);

    expect(IsoDateSchema.safeParse('2026-12-20').success).toBe(true);
    expect(IsoDateSchema.safeParse('20/12/2026').success).toBe(false);

    expect(IsoDateTimeSchema.safeParse(NOW_ISO).success).toBe(true);
    expect(IsoDateTimeSchema.safeParse('2026-12-20T19:30:00+07:00').success).toBe(true);
    expect(IsoDateTimeSchema.safeParse('not-a-timestamp').success).toBe(false);
  });

  it('enforces non-negative integer VND amounts', () => {
    expect(VndAmountSchema.safeParse(95000).success).toBe(true);
    expect(VndAmountSchema.safeParse(0).success).toBe(true);
    expect(VndAmountSchema.safeParse(-1000).success).toBe(false);
    expect(VndAmountSchema.safeParse(95000.5).success).toBe(false);
  });

  it('applies pagination defaults, coerces query strings, and caps pageSize at 100', () => {
    expect(PaginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(PaginationQuerySchema.parse({ page: '3', pageSize: '50' })).toEqual({
      page: 3,
      pageSize: 50,
    });
    expect(PaginationQuerySchema.safeParse({ page: 0, pageSize: 20 }).success).toBe(false);
    expect(PaginationQuerySchema.safeParse({ page: 1, pageSize: 101 }).success).toBe(false);
  });

  it('enforces role-cinema scope invariant on AuthUserSchema', () => {
    const validCustomer = AuthUserSchema.safeParse({
      id: VALID_UUID,
      email: 'customer@example.com',
      fullName: 'Nguyen Van A',
      phone: '0901234567',
      role: 'customer',
      cinemaId: null,
      isEmailVerified: true,
      isActive: true,
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
    });
    expect(validCustomer.success).toBe(true);

    const invalidCustomerWithCinema = AuthUserSchema.safeParse({
      id: VALID_UUID,
      email: 'customer@example.com',
      fullName: 'Nguyen Van A',
      phone: null,
      role: 'customer',
      cinemaId: CINEMA_UUID,
      isEmailVerified: true,
      isActive: true,
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
    });
    expect(invalidCustomerWithCinema.success).toBe(false);

    const invalidStaffWithoutCinema = AuthUserSchema.safeParse({
      id: VALID_UUID,
      email: 'staff@example.com',
      fullName: 'Staff User',
      phone: null,
      role: 'staff',
      cinemaId: null,
      isEmailVerified: true,
      isActive: true,
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
    });
    expect(invalidStaffWithoutCinema.success).toBe(false);
  });

  it('omits sensitive credential fields from AuthUserSchema output', () => {
    const parsed = AuthUserSchema.parse({
      id: VALID_UUID,
      email: 'admin@example.com',
      fullName: 'System Admin',
      phone: null,
      role: 'admin',
      cinemaId: null,
      isEmailVerified: true,
      isActive: true,
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
      passwordHash: '$2b$10$secret',
      tokenHash: 'secret_hash',
    });

    expect('passwordHash' in parsed).toBe(false);
    expect('tokenHash' in parsed).toBe(false);
  });

  it('validates registration and login requests and rejects short passwords', () => {
    expect(
      RegisterRequestSchema.safeParse({
        email: 'user@example.com',
        password: 'StrongPassword1!',
        fullName: 'Tran Thi B',
        phone: '0912345678',
      }).success,
    ).toBe(true);

    expect(
      RegisterRequestSchema.safeParse({
        email: 'user@example.com',
        password: 'short',
        fullName: 'Tran Thi B',
      }).success,
    ).toBe(false);

    expect(
      LoginRequestSchema.safeParse({
        email: 'user@example.com',
        password: 'StrongPassword1!',
      }).success,
    ).toBe(true);
  });

  it('caps AuthTokenResponseSchema expiresInSeconds at 900 seconds (15 minutes)', () => {
    const validResponse = AuthTokenResponseSchema.safeParse({
      accessToken: 'jwt-token',
      tokenType: 'Bearer',
      expiresInSeconds: 900,
      user: {
        id: VALID_UUID,
        email: 'manager@example.com',
        fullName: 'Manager One',
        phone: null,
        role: 'manager',
        cinemaId: CINEMA_UUID,
        isEmailVerified: true,
        isActive: true,
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      },
    });
    expect(validResponse.success).toBe(true);

    const exceededTtl = AuthTokenResponseSchema.safeParse({
      accessToken: 'jwt-token',
      tokenType: 'Bearer',
      expiresInSeconds: 3600,
      user: {
        id: VALID_UUID,
        email: 'manager@example.com',
        fullName: 'Manager One',
        phone: null,
        role: 'manager',
        cinemaId: CINEMA_UUID,
        isEmailVerified: true,
        isActive: true,
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      },
    });
    expect(exceededTtl.success).toBe(false);
  });

  it('requires at least one field in UpdateProfileRequestSchema', () => {
    expect(UpdateProfileRequestSchema.safeParse({}).success).toBe(false);
    expect(UpdateProfileRequestSchema.safeParse({ fullName: 'Updated Name' }).success).toBe(true);
    expect(UpdateProfileRequestSchema.safeParse({ phone: null }).success).toBe(true);
  });

  it('validates HealthResponseSchema and ErrorResponseSchema contracts', () => {
    expect(
      HealthResponseSchema.safeParse({
        status: 'ok',
        service: '@ctbs/api',
        version: '0.1.0',
        uptimeSeconds: 45,
        timestamp: NOW_ISO,
        checks: { database: 'ok' },
      }).success,
    ).toBe(true);

    expect(
      ErrorResponseSchema.safeParse({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request body',
          details: [{ path: 'email', message: 'Invalid email' }],
        },
        requestId: 'req-123',
      }).success,
    ).toBe(true);
  });

  it('validates AdminUserSchema, omits credential hashes, and enforces role-cinema scope', () => {
    const validStaff = AdminUserSchema.parse({
      id: VALID_UUID,
      email: 'staff@example.com',
      fullName: 'Staff One',
      phone: '0901234567',
      role: 'staff',
      cinemaId: CINEMA_UUID,
      cinemaName: 'AURA Làng Đại Học',
      isEmailVerified: true,
      isActive: true,
      lockedAt: null,
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
      passwordHash: '$2b$10$secret',
      tokenHash: 'secret_hash',
    });
    expect('passwordHash' in validStaff).toBe(false);
    expect('tokenHash' in validStaff).toBe(false);

    expect(
      AdminUserSchema.safeParse({
        ...validStaff,
        role: 'manager',
        cinemaId: null,
      }).success,
    ).toBe(false);

    expect(
      AdminUserSchema.safeParse({
        ...validStaff,
        role: 'customer',
        cinemaId: CINEMA_UUID,
      }).success,
    ).toBe(false);
  });

  it('validates AdminUserListQuerySchema filters, pagination bounds, and whitelisted sort fields', () => {
    expect(AdminUserListQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });

    expect(
      AdminUserListQuerySchema.parse({
        page: '2',
        pageSize: '50',
        role: 'staff',
        cinemaId: CINEMA_UUID,
        isActive: 'false',
        q: '  nguyen  ',
        sortBy: 'fullName',
        sortOrder: 'asc',
      }),
    ).toEqual({
      page: 2,
      pageSize: 50,
      role: 'staff',
      cinemaId: CINEMA_UUID,
      isActive: false,
      q: 'nguyen',
      sortBy: 'fullName',
      sortOrder: 'asc',
    });

    expect(AdminUserListQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
    expect(AdminUserListQuerySchema.safeParse({ sortBy: 'passwordHash' }).success).toBe(false);
  });

  it('validates CreateAdminUserRequestSchema and UpdateAdminUserRequestSchema role-cinema rules', () => {
    expect(
      CreateAdminUserRequestSchema.parse({
        email: 'staff@example.com',
        password: 'StrongPassword1!',
        fullName: 'Staff User',
        role: 'staff',
        cinemaId: CINEMA_UUID,
      }),
    ).toMatchObject({
      role: 'staff',
      cinemaId: CINEMA_UUID,
      isActive: true,
      isEmailVerified: true,
    });

    expect(
      CreateAdminUserRequestSchema.safeParse({
        email: 'staff@example.com',
        password: 'StrongPassword1!',
        fullName: 'Staff User',
        role: 'staff',
      }).success,
    ).toBe(false);

    expect(
      CreateAdminUserRequestSchema.safeParse({
        email: 'admin@example.com',
        password: 'StrongPassword1!',
        fullName: 'Admin User',
        role: 'admin',
        cinemaId: CINEMA_UUID,
      }).success,
    ).toBe(false);

    expect(UpdateAdminUserRequestSchema.safeParse({}).success).toBe(false);
    expect(
      UpdateAdminUserRequestSchema.safeParse({ role: 'manager', cinemaId: null }).success,
    ).toBe(false);
    expect(
      UpdateAdminUserRequestSchema.safeParse({ role: 'customer', cinemaId: CINEMA_UUID }).success,
    ).toBe(false);
    expect(UpdateAdminUserRequestSchema.safeParse({ isActive: false }).success).toBe(true);
    expect(UpdateAdminUserRequestSchema.safeParse({ cinemaId: CINEMA_UUID }).success).toBe(true);
    expect(UpdateAdminUserRequestSchema.safeParse({ isEmailVerified: true }).success).toBe(true);
    expect(UpdateAdminUserRequestSchema.safeParse({ isEmailVerified: false }).success).toBe(true);
  });

  it('validates UrlSchema for HTTP/HTTPS only and rejects unsafe protocols', () => {
    expect(UrlSchema.safeParse('http://localhost:5173/posters/movie.jpg').success).toBe(true);
    expect(UrlSchema.safeParse('https://cdn.example.com/posters/movie.jpg').success).toBe(true);
    expect(UrlSchema.safeParse('javascript:alert(1)').success).toBe(false);
    expect(UrlSchema.safeParse('data:text/html,<script>alert(1)</script>').success).toBe(false);
    expect(UrlSchema.safeParse('ftp://example.com/poster.jpg').success).toBe(false);
    expect(UrlSchema.safeParse('not-a-valid-url').success).toBe(false);
    expect(UrlSchema.safeParse('/relative/path.jpg').success).toBe(false);
  });
});
