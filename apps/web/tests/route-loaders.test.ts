import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoaderFunctionArgs } from 'react-router';
import { apiClient, ApiClientError } from '../src/lib/api-client';
import { resetAuthSessionForTests, setAuthenticatedSession } from '../src/lib/auth-session';
import type { AuthenticatedRole, AuthUser } from '../src/lib/auth-types';
import { queryClient } from '../src/lib/query-client';
import {
  bookingShowtimeLoader,
  getSafeRedirectTarget,
  guestOnlyLoader,
  requireAuthLoader,
  rootAuthLoader,
} from '../src/routes/loaders';

function makeUser(role: AuthenticatedRole): AuthUser {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    email: `${role}@example.com`,
    fullName: `User ${role}`,
    phone: null,
    role,
    cinemaId:
      role === 'staff' || role === 'manager' ? '22222222-2222-4222-8222-222222222222' : null,
    isEmailVerified: true,
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

function makeLoaderArgs(url: string, params: Record<string, string> = {}): LoaderFunctionArgs {
  return {
    request: new Request(url),
    params,
    context: undefined,
  } as LoaderFunctionArgs;
}

describe('Data Router Loaders & Role Guards', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthSessionForTests();
    queryClient.clear();
    queryClient.setDefaultOptions({ queries: { retry: false } });
  });

  it('rootAuthLoader returns null for guest without blocking', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('No cookie'));
    const result = await rootAuthLoader();
    expect(result).toBeNull();
  });

  it('guestOnlyLoader allows guest and redirects authenticated roles to their default home', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('No cookie'));
    const guestRes = await guestOnlyLoader(makeLoaderArgs('http://localhost:5173/login'));
    expect(guestRes).toBeNull();

    const roles: Array<[AuthenticatedRole, string]> = [
      ['customer', '/'],
      ['staff', '/staff'],
      ['manager', '/manager'],
      ['admin', '/admin'],
    ];

    for (const [role, expectedPath] of roles) {
      setAuthenticatedSession('tok', makeUser(role));
      const res = await guestOnlyLoader(makeLoaderArgs('http://localhost:5173/login'));
      expect(res).toBeInstanceOf(Response);
      expect(res?.status).toBe(302);
      expect(res?.headers.get('Location')).toBe(expectedPath);
    }
  });

  it('getSafeRedirectTarget blocks open redirects', () => {
    expect(getSafeRedirectTarget('/account/bookings', '/')).toBe('/account/bookings');
    expect(getSafeRedirectTarget('//evil.com', '/')).toBe('/');
    expect(getSafeRedirectTarget('https://evil.com', '/')).toBe('/');
  });

  it('requireAuthLoader redirects unauthenticated to /login?redirectTo= and wrong role to /forbidden', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('No cookie'));
    const guard = requireAuthLoader(['manager', 'admin']);

    const unauthRes = (await guard(
      makeLoaderArgs('http://localhost:5173/manager/reports?tab=1'),
    )) as Response;
    expect(unauthRes.status).toBe(302);
    expect(unauthRes.headers.get('Location')).toBe(
      '/login?redirectTo=%2Fmanager%2Freports%3Ftab%3D1',
    );

    setAuthenticatedSession('tok', makeUser('customer'));
    const forbiddenRes = (await guard(
      makeLoaderArgs('http://localhost:5173/manager/reports'),
    )) as Response;
    expect(forbiddenRes.status).toBe(302);
    expect(forbiddenRes.headers.get('Location')).toBe('/forbidden');

    const managerUser = makeUser('manager');
    setAuthenticatedSession('tok', managerUser);
    const allowedRes = await guard(makeLoaderArgs('http://localhost:5173/manager/reports'));
    expect(allowedRes).toEqual(managerUser);
  });

  it('bookingShowtimeLoader validates on_sale status and throws Response on invalid showtime', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      id: 'st-1',
      movieId: 'mv-1',
      screenId: 'sc-1',
      startsAt: '2026-12-20T12:00:00.000Z',
      endsAt: '2026-12-20T14:00:00.000Z',
      format: '2D',
      basePriceVnd: 95000,
      status: 'on_sale',
    });

    const showtime = await bookingShowtimeLoader(
      makeLoaderArgs('http://localhost:5173/booking/st-1/seats', { showtimeId: 'st-1' }),
    );
    expect(showtime.id).toBe('st-1');
    expect(getSpy).toHaveBeenCalledTimes(1);

    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      id: 'st-2',
      movieId: 'mv-1',
      screenId: 'sc-1',
      startsAt: '2026-12-20T12:00:00.000Z',
      endsAt: '2026-12-20T14:00:00.000Z',
      format: '2D',
      basePriceVnd: 95000,
      status: 'cancelled',
    });

    await expect(
      bookingShowtimeLoader(
        makeLoaderArgs('http://localhost:5173/booking/st-2/seats', { showtimeId: 'st-2' }),
      ),
    ).rejects.toMatchObject({ status: 409 });

    vi.spyOn(apiClient, 'get').mockRejectedValueOnce(
      new ApiClientError(404, 'NOT_FOUND', 'Showtime not found'),
    );
    await expect(
      bookingShowtimeLoader(
        makeLoaderArgs('http://localhost:5173/booking/st-404/seats', { showtimeId: 'st-404' }),
      ),
    ).rejects.toMatchObject({ status: 404 });
  });
});
