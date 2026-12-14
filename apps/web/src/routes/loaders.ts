import { redirect, type LoaderFunctionArgs } from 'react-router';
import { apiClient, ApiClientError } from '../lib/api-client';
import { bootstrapAuthSession } from '../lib/auth-session';
import type { AuthenticatedRole, AuthUser } from '../lib/auth-types';
import { queryClient } from '../lib/query-client';

export interface ShowtimeSummary {
  id: string;
  movieId: string;
  screenId: string;
  startsAt: string;
  endsAt: string;
  format: string;
  basePriceVnd: number;
  status: 'scheduled' | 'on_sale' | 'cancelled' | 'completed';
}

export function getDefaultHomeByRole(role: AuthenticatedRole): string {
  switch (role) {
    case 'staff':
      return '/staff';
    case 'manager':
      return '/manager';
    case 'admin':
      return '/admin';
    case 'customer':
    default:
      return '/';
  }
}

export function getSafeRedirectTarget(rawRedirectTo: string | null, fallback: string): string {
  if (!rawRedirectTo) return fallback;
  if (!rawRedirectTo.startsWith('/') || rawRedirectTo.startsWith('//')) {
    return fallback;
  }
  return rawRedirectTo;
}

/**
 * Root loader: restores in-memory auth session via POST /auth/refresh on SPA boot (F5).
 * Never blocks public routes when unauthenticated (401 -> guest).
 */
export async function rootAuthLoader(): Promise<AuthUser | null> {
  return bootstrapAuthSession();
}

/**
 * Guest-only loader for /login, /register, /forgot-password, /reset-password.
 * Redirects already-authenticated users to their role's default home (or safe redirectTo).
 */
export async function guestOnlyLoader({ request }: LoaderFunctionArgs): Promise<Response | null> {
  const user = await bootstrapAuthSession();
  if (!user) return null;

  const url = new URL(request.url);
  const fallback = getDefaultHomeByRole(user.role);
  const target = getSafeRedirectTarget(url.searchParams.get('redirectTo'), fallback);
  return redirect(target);
}

/**
 * Role-based route guard factory for /account, /staff, /manager, /admin.
 * - Unauthenticated -> redirect('/login?redirectTo=...')
 * - Wrong role -> redirect('/forbidden')
 */
export function requireAuthLoader(allowedRoles: readonly AuthenticatedRole[]) {
  return async ({ request }: LoaderFunctionArgs): Promise<AuthUser | Response> => {
    const user = await bootstrapAuthSession();
    if (!user) {
      const url = new URL(request.url);
      const redirectTo = `${url.pathname}${url.search}`;
      return redirect(`/login?redirectTo=${encodeURIComponent(redirectTo)}`);
    }

    if (!allowedRoles.includes(user.role)) {
      return redirect('/forbidden');
    }

    return user;
  };
}

/**
 * Prefetches and validates that a showtime exists and is currently on_sale before entering /booking/:showtimeId.
 */
export async function bookingShowtimeLoader({
  params,
}: LoaderFunctionArgs): Promise<ShowtimeSummary> {
  const showtimeId = params.showtimeId;
  if (!showtimeId) {
    throw new Response('Thiếu mã suất chiếu.', { status: 400 });
  }

  try {
    const showtime = await queryClient.ensureQueryData({
      queryKey: ['showtime', showtimeId],
      queryFn: () => apiClient.get<ShowtimeSummary>(`/showtimes/${encodeURIComponent(showtimeId)}`),
      staleTime: 30_000,
    });

    if (showtime.status !== 'on_sale') {
      throw new Response('Suất chiếu hiện không mở bán vé.', { status: 409 });
    }

    return showtime;
  } catch (err) {
    if (err instanceof Response) {
      throw err;
    }
    if (err instanceof ApiClientError) {
      throw new Response(err.message, { status: err.status });
    }
    throw new Response('Không thể tải thông tin suất chiếu.', { status: 500 });
  }
}
