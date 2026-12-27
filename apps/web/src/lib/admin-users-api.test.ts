import { describe, expect, it } from 'vitest';
import type { AdminUser } from '@ctbs/shared';
import { ApiClientError } from '@/lib/api-client';
import {
  buildAdminUsersQueryString,
  buildCreateAdminUserPayload,
  buildUpdateAdminUserPayload,
  describePrivilegedUserChanges,
  isUuidString,
  mapAdminUserError,
  MISSING_CINEMA_ERROR_MESSAGE,
  normalizePhoneInput,
  parseAdminUserSearchParams,
  requiresCinemaScope,
  validateCreateAdminUserForm,
  validateEditAdminUserForm,
} from './admin-users-api';

const CINEMA_A = '11111111-1111-4111-8111-111111111111';
const CINEMA_B = '22222222-2222-4222-8222-222222222222';
const CINEMA_MAP = new Map<string, string>([
  [CINEMA_A, 'AURA Làng Đại Học'],
  [CINEMA_B, 'AURA Tân Phú'],
]);

function makeAdminUser(overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    id: '99999999-9999-4999-8999-999999999999',
    email: 'staff@auracinema.vn',
    fullName: 'Trần Nhân Viên',
    phone: '0901234567',
    role: 'staff',
    cinemaId: CINEMA_A,
    cinemaName: 'AURA Làng Đại Học',
    isEmailVerified: true,
    isActive: true,
    lockedAt: null,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    ...overrides,
  };
}

describe('admin-users-api helpers (S3-19)', () => {
  it('detects which roles require a cinema assignment', () => {
    expect(requiresCinemaScope('staff')).toBe(true);
    expect(requiresCinemaScope('manager')).toBe(true);
    expect(requiresCinemaScope('admin')).toBe(false);
    expect(requiresCinemaScope('customer')).toBe(false);
  });

  it('validates UUID format safely', () => {
    expect(isUuidString(CINEMA_A)).toBe(true);
    expect(isUuidString(`  ${CINEMA_B} `)).toBe(true);
    expect(isUuidString('not-a-uuid')).toBe(false);
  });

  it('parses URL search params and drops invalid filters', () => {
    const validParams = parseAdminUserSearchParams(
      new URLSearchParams(
        `q=%20an%20&role=manager&cinemaId=${CINEMA_A}&isActive=false&page=2&pageSize=10`,
      ),
    );
    expect(validParams).toEqual({
      q: 'an',
      role: 'manager',
      cinemaId: CINEMA_A,
      isActive: 'false',
      page: 2,
      pageSize: 10,
    });

    const sanitizedParams = parseAdminUserSearchParams(
      new URLSearchParams('role=superadmin&cinemaId=abc&isActive=maybe'),
    );
    expect(sanitizedParams).toEqual({
      page: 1,
      pageSize: 5,
    });
  });

  it('builds URL query strings omitting empty filters', () => {
    expect(buildAdminUsersQueryString({ page: 1, pageSize: 5 })).toBe('page=1&pageSize=5');
    expect(
      buildAdminUsersQueryString({
        page: 2,
        pageSize: 10,
        q: 'nguyen',
        role: 'staff',
        cinemaId: CINEMA_B,
        isActive: 'true',
        sortBy: 'fullName',
        sortOrder: 'asc',
      }),
    ).toBe(
      `page=2&pageSize=10&q=nguyen&role=staff&cinemaId=${CINEMA_B}&isActive=true&sortBy=fullName&sortOrder=asc`,
    );
  });

  it('normalizes blank phone numbers to null', () => {
    expect(normalizePhoneInput('')).toBeNull();
    expect(normalizePhoneInput('   ')).toBeNull();
    expect(normalizePhoneInput(' 0909 111 222 ')).toBe('0909 111 222');
  });

  it('requires cinemaId for staff and manager when validating create form', () => {
    expect(
      validateCreateAdminUserForm({
        fullName: 'Nhân viên Mới',
        email: 'nv@aura.vn',
        password: 'Password123!',
        phone: '',
        role: 'staff',
        cinemaId: '',
        isEmailVerified: true,
      }),
    ).toEqual({ cinemaId: MISSING_CINEMA_ERROR_MESSAGE });

    expect(
      validateCreateAdminUserForm({
        fullName: 'Quản lý Mới',
        email: 'ql@aura.vn',
        password: 'Password123!',
        phone: '0901234567',
        role: 'manager',
        cinemaId: '   ',
        isEmailVerified: true,
      }),
    ).toEqual({ cinemaId: MISSING_CINEMA_ERROR_MESSAGE });

    expect(
      validateCreateAdminUserForm({
        fullName: 'Admin Chuỗi',
        email: 'admin@aura.vn',
        password: 'Password123!',
        phone: '',
        role: 'admin',
        cinemaId: '',
        isEmailVerified: true,
      }),
    ).toEqual({});
  });

  it('validates create fields (fullName, email, password, phone)', () => {
    const errors = validateCreateAdminUserForm({
      fullName: '   ',
      email: 'invalid-email',
      password: '123',
      phone: 'abc',
      role: 'customer',
      cinemaId: '',
      isEmailVerified: false,
    });
    expect(errors.fullName).toBeTruthy();
    expect(errors.email).toBeTruthy();
    expect(errors.password).toBeTruthy();
    expect(errors.phone).toBeTruthy();
    expect(errors.cinemaId).toBeUndefined();
  });

  it('validates edit form including missing cinema on role promotion', () => {
    expect(
      validateEditAdminUserForm({
        fullName: 'Khách nâng quyền',
        phone: '',
        role: 'manager',
        cinemaId: '',
        isEmailVerified: true,
      }),
    ).toEqual({ cinemaId: MISSING_CINEMA_ERROR_MESSAGE });

    expect(
      validateEditAdminUserForm({
        fullName: 'Khách hàng',
        phone: '+84 912 345 678',
        role: 'customer',
        cinemaId: '',
        isEmailVerified: true,
      }),
    ).toEqual({});
  });

  it('builds create payloads forcing lowercase email and null cinemaId for chain/customer roles', () => {
    expect(
      buildCreateAdminUserPayload({
        fullName: '  Trần Quản Trị  ',
        email: '  ADMIN@AuraCinema.VN  ',
        password: 'Password123!',
        phone: '   ',
        role: 'admin',
        cinemaId: CINEMA_A,
        isEmailVerified: true,
      }),
    ).toEqual({
      fullName: 'Trần Quản Trị',
      email: 'admin@auracinema.vn',
      password: 'Password123!',
      phone: null,
      role: 'admin',
      cinemaId: null,
      isActive: true,
      isEmailVerified: true,
    });

    expect(
      buildCreateAdminUserPayload({
        fullName: 'Lê Nhân Viên',
        email: 'staff@auracinema.vn',
        password: 'Password123!',
        phone: '0901234567',
        role: 'staff',
        cinemaId: CINEMA_B,
        isEmailVerified: false,
      }),
    ).toEqual({
      fullName: 'Lê Nhân Viên',
      email: 'staff@auracinema.vn',
      password: 'Password123!',
      phone: '0901234567',
      role: 'staff',
      cinemaId: CINEMA_B,
      isActive: true,
      isEmailVerified: false,
    });
  });

  it('builds minimal update diff and handles cinema clearing or promotion', () => {
    const existing = makeAdminUser();

    expect(
      buildUpdateAdminUserPayload(existing, {
        fullName: existing.fullName,
        phone: existing.phone ?? '',
        role: existing.role,
        cinemaId: existing.cinemaId ?? '',
        isEmailVerified: existing.isEmailVerified,
      }),
    ).toBeNull();

    // Demoting staff -> customer automatically sends cinemaId: null
    expect(
      buildUpdateAdminUserPayload(existing, {
        fullName: existing.fullName,
        phone: existing.phone ?? '',
        role: 'customer',
        cinemaId: CINEMA_A,
        isEmailVerified: existing.isEmailVerified,
      }),
    ).toEqual({
      role: 'customer',
      cinemaId: null,
    });

    // Promoting customer -> manager sends both role and cinemaId
    const customer = makeAdminUser({ role: 'customer', cinemaId: null, cinemaName: null });
    expect(
      buildUpdateAdminUserPayload(customer, {
        fullName: customer.fullName,
        phone: customer.phone ?? '',
        role: 'manager',
        cinemaId: CINEMA_B,
        isEmailVerified: customer.isEmailVerified,
      }),
    ).toEqual({
      role: 'manager',
      cinemaId: CINEMA_B,
    });
  });

  it('summarizes privileged role and cinema reassignments accurately', () => {
    const staff = makeAdminUser({
      role: 'staff',
      cinemaId: CINEMA_A,
      cinemaName: 'AURA Làng Đại Học',
    });

    // Non-privileged edit returns empty summary
    expect(describePrivilegedUserChanges(staff, { fullName: 'Tên Mới' }, CINEMA_MAP)).toEqual([]);

    // Cinema reassignment only
    expect(describePrivilegedUserChanges(staff, { cinemaId: CINEMA_B }, CINEMA_MAP)).toEqual([
      'Cụm rạp: AURA Làng Đại Học → AURA Tân Phú',
    ]);

    // Role change only (staff -> manager in same cinema)
    expect(
      describePrivilegedUserChanges(staff, { role: 'manager', cinemaId: CINEMA_A }, CINEMA_MAP),
    ).toEqual(['Vai trò: Nhân viên rạp → Quản lý rạp']);

    // Customer promoted to manager in Cinema B
    const customer = makeAdminUser({ role: 'customer', cinemaId: null, cinemaName: null });
    expect(
      describePrivilegedUserChanges(customer, { role: 'manager', cinemaId: CINEMA_B }, CINEMA_MAP),
    ).toEqual(['Vai trò: Khách hàng → Quản lý rạp', 'Cụm rạp: Không gắn cụm rạp → AURA Tân Phú']);
  });

  it('maps backend error codes and validation details to Vietnamese messages', () => {
    expect(
      mapAdminUserError(new ApiClientError(409, 'EMAIL_ALREADY_EXISTS', 'Email exists')),
    ).toEqual({
      formError: 'Email này đã được đăng ký trong hệ thống.',
      fieldErrors: { email: 'Email này đã được đăng ký trong hệ thống.' },
    });

    expect(
      mapAdminUserError(new ApiClientError(409, 'ADMIN_SELF_LOCK_FORBIDDEN', 'Cannot lock self')),
    ).toEqual({
      formError: 'Bạn không thể tự khóa tài khoản quản trị đang đăng nhập.',
      fieldErrors: {},
    });

    expect(
      mapAdminUserError(
        new ApiClientError(409, 'ADMIN_SELF_DEMOTE_FORBIDDEN', 'Cannot demote self'),
      ),
    ).toEqual({
      formError: 'Bạn không thể tự đổi vai trò tài khoản quản trị đang đăng nhập.',
      fieldErrors: { role: 'Bạn không thể tự đổi vai trò tài khoản quản trị đang đăng nhập.' },
    });

    expect(
      mapAdminUserError(
        new ApiClientError(400, 'VALIDATION_ERROR', 'Invalid payload', [
          { path: 'cinemaId', message: 'cinemaId is required for staff/manager' },
        ]),
      ),
    ).toEqual({
      formError: MISSING_CINEMA_ERROR_MESSAGE,
      fieldErrors: { cinemaId: MISSING_CINEMA_ERROR_MESSAGE },
    });

    expect(mapAdminUserError(new Error('Network down'))).toEqual({
      formError: 'Network down',
      fieldErrors: {},
    });
  });
});
