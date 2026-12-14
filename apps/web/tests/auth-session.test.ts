import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../src/lib/auth-api';
import {
  bootstrapAuthSession,
  clearAuthSession,
  getAuthSnapshot,
  resetAuthSessionForTests,
  setAuthenticatedSession,
} from '../src/lib/auth-session';
import { getAccessToken } from '../src/lib/auth-token-store';
import type { AuthUser } from '../src/lib/auth-types';

const mockUser: AuthUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'customer@example.com',
  fullName: 'Nguyen Van A',
  phone: '0912345678',
  role: 'customer',
  cinemaId: null,
  isEmailVerified: true,
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('AuthSession (in-memory + silent refresh bootstrap)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthSessionForTests();
  });

  it('restores session via POST /auth/refresh + GET /auth/me on F5 without touching storage', async () => {
    const getItemSpy = vi.fn();
    const setItemSpy = vi.fn();
    vi.stubGlobal('localStorage', { getItem: getItemSpy, setItem: setItemSpy });

    const refreshSpy = vi.spyOn(authApi, 'refresh').mockResolvedValue({
      accessToken: 'fresh-access-token',
      tokenType: 'Bearer',
      expiresInSeconds: 900,
    });
    const meSpy = vi.spyOn(authApi, 'getMe').mockResolvedValue(mockUser);

    const user = await bootstrapAuthSession();

    expect(user).toEqual(mockUser);
    expect(getAccessToken()).toBe('fresh-access-token');
    expect(getAuthSnapshot()).toEqual({ status: 'authenticated', user: mockUser });
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(meSpy).toHaveBeenCalledTimes(1);
    expect(getItemSpy).not.toHaveBeenCalled();
    expect(setItemSpy).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it('deduplicates concurrent bootstrapAuthSession calls (single-flight)', async () => {
    const refreshSpy = vi.spyOn(authApi, 'refresh').mockResolvedValue({
      accessToken: 'single-flight-token',
      tokenType: 'Bearer',
      expiresInSeconds: 900,
    });
    const meSpy = vi.spyOn(authApi, 'getMe').mockResolvedValue(mockUser);

    const [u1, u2] = await Promise.all([bootstrapAuthSession(), bootstrapAuthSession()]);

    expect(u1).toEqual(mockUser);
    expect(u2).toEqual(mockUser);
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(meSpy).toHaveBeenCalledTimes(1);
  });

  it('falls back cleanly to unauthenticated (guest) when refresh fails', async () => {
    vi.spyOn(authApi, 'refresh').mockRejectedValue(new Error('401 Unauthorized'));

    const user = await bootstrapAuthSession();

    expect(user).toBeNull();
    expect(getAccessToken()).toBeNull();
    expect(getAuthSnapshot()).toEqual({ status: 'unauthenticated', user: null });
  });

  it('clears in-memory token and user on clearAuthSession', () => {
    setAuthenticatedSession('active-token', mockUser);
    expect(getAccessToken()).toBe('active-token');

    clearAuthSession();

    expect(getAccessToken()).toBeNull();
    expect(getAuthSnapshot()).toEqual({ status: 'unauthenticated', user: null });
  });
});
