import { authApi } from './auth-api';
import type { AuthUser, UserRole } from './auth-types';
import { clearAccessToken, getAccessToken, setAccessToken } from './auth-token-store';

export type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated';

export interface AuthSnapshot {
  status: AuthStatus;
  user: AuthUser | null;
}

let snapshot: AuthSnapshot = {
  status: 'idle',
  user: null,
};

let bootstrapPromise: Promise<AuthUser | null> | null = null;
const listeners = new Set<() => void>();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

function setSnapshot(next: AuthSnapshot): void {
  snapshot = next;
  emitChange();
}

export function subscribeAuthSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAuthSnapshot(): AuthSnapshot {
  return snapshot;
}

export function getCurrentRole(user: AuthUser | null): UserRole {
  return user?.role ?? 'guest';
}

export function setAuthenticatedSession(accessToken: string, user: AuthUser): void {
  setAccessToken(accessToken);
  setSnapshot({
    status: 'authenticated',
    user,
  });
}

export function updateAuthUser(user: AuthUser): void {
  if (!getAccessToken()) return;
  setSnapshot({
    status: 'authenticated',
    user,
  });
}

export function clearAuthSession(): void {
  clearAccessToken();
  bootstrapPromise = null;
  setSnapshot({
    status: 'unauthenticated',
    user: null,
  });
}

export function resetAuthSessionForTests(): void {
  clearAccessToken();
  bootstrapPromise = null;
  snapshot = { status: 'idle', user: null };
  emitChange();
}

/**
 * Bootstrap in-memory auth session on SPA startup (F5).
 * Single-flight: concurrent callers share the same promise.
 * Public routes are never blocked: 401/network failure resolves cleanly to null (guest).
 */
export async function bootstrapAuthSession(options?: {
  force?: boolean;
}): Promise<AuthUser | null> {
  if (!options?.force) {
    if (snapshot.status === 'authenticated' && snapshot.user) {
      return snapshot.user;
    }
    if (snapshot.status === 'unauthenticated') {
      return null;
    }
  }

  if (bootstrapPromise) {
    return bootstrapPromise;
  }

  setSnapshot({ status: 'loading', user: snapshot.user });

  bootstrapPromise = (async () => {
    try {
      if (!getAccessToken()) {
        const refreshed = await authApi.refresh();
        if (!refreshed?.accessToken) {
          clearAuthSession();
          return null;
        }
        setAccessToken(refreshed.accessToken);
      }

      const me = await authApi.getMe();
      setSnapshot({
        status: 'authenticated',
        user: me,
      });
      return me;
    } catch {
      clearAccessToken();
      setSnapshot({
        status: 'unauthenticated',
        user: null,
      });
      return null;
    } finally {
      bootstrapPromise = null;
    }
  })();

  return bootstrapPromise;
}
