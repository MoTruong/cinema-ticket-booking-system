import { describe, expect, it } from 'vitest';
import {
  ADMIN_USER_SORT_COLUMN_MAP,
  resolveAdminUserUpdate,
  toAdminUserDto,
} from '../src/auth/admin-users.js';
import type { AdminUserEntity, UserEntity } from '../src/auth/repository.js';
import { AppError } from '../src/lib/errors.js';

const NOW = new Date('2026-12-22T12:00:00.000Z');
const EARLIER = new Date('2026-12-21T10:00:00.000Z');
const ADMIN_ID = '10000000-0000-4000-8000-000000000001';
const USER_ID = '10000000-0000-4000-8000-000000000002';
const CINEMA_A = '20000000-0000-4000-8000-000000000001';
const CINEMA_B = '20000000-0000-4000-8000-000000000002';

function makeUser(overrides: Partial<UserEntity> = {}): UserEntity {
  return {
    id: USER_ID,
    email: 'staff@cinema.local',
    passwordHash: '$2b$10$secret-hash-must-never-leak',
    fullName: 'Tran Thi Staff',
    phone: '0901234567',
    role: 'staff',
    cinemaId: CINEMA_A,
    isEmailVerified: true,
    isActive: true,
    lockedAt: null,
    createdAt: EARLIER,
    updatedAt: EARLIER,
    ...overrides,
  };
}

describe('Admin user management pure helpers', () => {
  it('toAdminUserDto projects all public fields, formats dates, and omits passwordHash', () => {
    const entity: AdminUserEntity = {
      ...makeUser({ lockedAt: NOW }),
      cinemaName: 'AURA Làng Đại Học',
    };

    const dto = toAdminUserDto(entity);
    expect(dto).toEqual({
      id: USER_ID,
      email: 'staff@cinema.local',
      fullName: 'Tran Thi Staff',
      phone: '0901234567',
      role: 'staff',
      cinemaId: CINEMA_A,
      cinemaName: 'AURA Làng Đại Học',
      isEmailVerified: true,
      isActive: true,
      lockedAt: NOW.toISOString(),
      createdAt: EARLIER.toISOString(),
      updatedAt: EARLIER.toISOString(),
    });
    expect('passwordHash' in dto).toBe(false);
    expect('password_hash' in dto).toBe(false);
  });

  it('exposes the whitelisted sort column map for users queries', () => {
    expect(ADMIN_USER_SORT_COLUMN_MAP).toEqual({
      createdAt: 'users.created_at',
      fullName: 'users.full_name',
      email: 'users.email',
      role: 'users.role',
    });
  });

  it('reassigns staff from cinema A to cinema B while keeping role and active state', () => {
    const resolved = resolveAdminUserUpdate(makeUser(), { cinemaId: CINEMA_B }, ADMIN_ID, NOW);
    expect(resolved).toEqual({
      role: 'staff',
      cinemaId: CINEMA_B,
      isEmailVerified: true,
      isActive: true,
      lockedAt: null,
      shouldRevokeSessions: false,
    });
  });

  it('promotes a customer to staff when a valid cinemaId is provided', () => {
    const customer = makeUser({ role: 'customer', cinemaId: null });
    const resolved = resolveAdminUserUpdate(
      customer,
      { role: 'staff', cinemaId: CINEMA_A },
      ADMIN_ID,
      NOW,
    );
    expect(resolved).toEqual({
      role: 'staff',
      cinemaId: CINEMA_A,
      isEmailVerified: true,
      isActive: true,
      lockedAt: null,
      shouldRevokeSessions: false,
    });
  });

  it('rejects promoting a customer to staff/manager without a cinemaId (400)', () => {
    const customer = makeUser({ role: 'customer', cinemaId: null });
    try {
      resolveAdminUserUpdate(customer, { role: 'staff' }, ADMIN_ID, NOW);
      expect.fail('Expected resolveAdminUserUpdate to throw AppError');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).statusCode).toBe(400);
      expect((err as AppError).code).toBe('VALIDATION_ERROR');
    }
  });

  it('rejects clearing cinemaId on staff without changing role (400)', () => {
    try {
      resolveAdminUserUpdate(
        makeUser({ role: 'staff', cinemaId: CINEMA_A }),
        { cinemaId: null },
        ADMIN_ID,
        NOW,
      );
      expect.fail('Expected resolveAdminUserUpdate to throw AppError');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).statusCode).toBe(400);
      expect((err as AppError).code).toBe('VALIDATION_ERROR');
    }
  });

  it('auto-clears cinemaId to null when demoting staff/manager to customer or admin', () => {
    const staff = makeUser({ role: 'staff', cinemaId: CINEMA_A });
    const resolved = resolveAdminUserUpdate(staff, { role: 'customer' }, ADMIN_ID, NOW);
    expect(resolved.role).toBe('customer');
    expect(resolved.cinemaId).toBeNull();
  });

  it('rejects assigning a cinemaId to an existing admin user (400)', () => {
    const otherAdmin = makeUser({ role: 'admin', cinemaId: null });
    try {
      resolveAdminUserUpdate(otherAdmin, { cinemaId: CINEMA_A }, ADMIN_ID, NOW);
      expect.fail('Expected resolveAdminUserUpdate to throw AppError');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).statusCode).toBe(400);
      expect((err as AppError).code).toBe('VALIDATION_ERROR');
    }
  });

  it('locks active user with lockedAt = now and flags session revocation', () => {
    const resolved = resolveAdminUserUpdate(makeUser(), { isActive: false }, ADMIN_ID, NOW);
    expect(resolved.isActive).toBe(false);
    expect(resolved.lockedAt).toEqual(NOW);
    expect(resolved.shouldRevokeSessions).toBe(true);
  });

  it('preserves original lockedAt when locking an already-locked user and still flags revocation', () => {
    const alreadyLocked = makeUser({ isActive: false, lockedAt: EARLIER });
    const resolved = resolveAdminUserUpdate(alreadyLocked, { isActive: false }, ADMIN_ID, NOW);
    expect(resolved.isActive).toBe(false);
    expect(resolved.lockedAt).toEqual(EARLIER);
    expect(resolved.shouldRevokeSessions).toBe(true);
  });

  it('unlocks a locked user by clearing lockedAt without flagging revocation', () => {
    const locked = makeUser({ isActive: false, lockedAt: EARLIER });
    const resolved = resolveAdminUserUpdate(locked, { isActive: true }, ADMIN_ID, NOW);
    expect(resolved.isActive).toBe(true);
    expect(resolved.lockedAt).toBeNull();
    expect(resolved.shouldRevokeSessions).toBe(false);
  });

  it('forbids an admin from locking or demoting their own account (409)', () => {
    const selfAdmin = makeUser({ id: ADMIN_ID, role: 'admin', cinemaId: null });

    expect(() =>
      resolveAdminUserUpdate(selfAdmin, { isActive: false }, ADMIN_ID, NOW),
    ).toThrowError(/lock their own account/);

    try {
      resolveAdminUserUpdate(selfAdmin, { isActive: false }, ADMIN_ID, NOW);
    } catch (err) {
      expect((err as AppError).statusCode).toBe(409);
      expect((err as AppError).code).toBe('ADMIN_SELF_LOCK_FORBIDDEN');
    }

    try {
      resolveAdminUserUpdate(selfAdmin, { role: 'manager', cinemaId: CINEMA_A }, ADMIN_ID, NOW);
    } catch (err) {
      expect((err as AppError).statusCode).toBe(409);
      expect((err as AppError).code).toBe('ADMIN_SELF_DEMOTE_FORBIDDEN');
    }
  });

  it('trims optional fullName and phone and preserves null phone', () => {
    const resolved = resolveAdminUserUpdate(
      makeUser(),
      { fullName: '  Nguyen Van Updated  ', phone: '  0909998887  ' },
      ADMIN_ID,
      NOW,
    );
    expect(resolved.fullName).toBe('Nguyen Van Updated');
    expect(resolved.phone).toBe('0909998887');

    const clearedPhone = resolveAdminUserUpdate(makeUser(), { phone: null }, ADMIN_ID, NOW);
    expect(clearedPhone.phone).toBeNull();
  });

  it('updates isEmailVerified when provided and preserves existing value when omitted', () => {
    const unverified = makeUser({ isEmailVerified: false });
    const preserved = resolveAdminUserUpdate(
      unverified,
      { fullName: 'Keep Unverified' },
      ADMIN_ID,
      NOW,
    );
    expect(preserved.isEmailVerified).toBe(false);

    const verified = resolveAdminUserUpdate(unverified, { isEmailVerified: true }, ADMIN_ID, NOW);
    expect(verified.isEmailVerified).toBe(true);

    const revoked = resolveAdminUserUpdate(makeUser(), { isEmailVerified: false }, ADMIN_ID, NOW);
    expect(revoked.isEmailVerified).toBe(false);
  });
});
