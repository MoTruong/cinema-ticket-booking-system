import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react';
import { authApi, type LoginPayload, type RegisterPayload } from '@/lib/auth-api';
import {
  bootstrapAuthSession,
  clearAuthSession,
  getAuthSnapshot,
  getCurrentRole,
  setAuthenticatedSession,
  subscribeAuthSession,
  updateAuthUser,
  type AuthStatus,
} from '@/lib/auth-session';
import type { AuthUser, UserRole } from '@/lib/auth-types';
import { queryClient } from '@/lib/query-client';

export interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  role: UserRole;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (payload: LoginPayload) => Promise<AuthUser>;
  register: (payload: RegisterPayload) => Promise<{ message?: string; user?: AuthUser }>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<AuthUser | null>;
  setSession: (accessToken: string, user: AuthUser) => void;
  updateUser: (user: AuthUser) => void;
  clearSession: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const snapshot = useSyncExternalStore(subscribeAuthSession, getAuthSnapshot, getAuthSnapshot);

  const login = useCallback(async (payload: LoginPayload) => {
    const res = await authApi.login(payload);
    setAuthenticatedSession(res.accessToken, res.user);
    return res.user;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    return authApi.register(payload);
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Clear local in-memory session even if server cookie already expired.
    } finally {
      clearAuthSession();
      queryClient.removeQueries({ queryKey: ['account'] });
    }
  }, []);

  const refreshSession = useCallback(async () => {
    return bootstrapAuthSession({ force: true });
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const role = getCurrentRole(snapshot.user);
    return {
      user: snapshot.user,
      status: snapshot.status,
      role,
      isAuthenticated: snapshot.status === 'authenticated' && snapshot.user !== null,
      isLoading: snapshot.status === 'idle' || snapshot.status === 'loading',
      login,
      register,
      logout,
      refreshSession,
      setSession: setAuthenticatedSession,
      updateUser: updateAuthUser,
      clearSession: clearAuthSession,
    };
  }, [snapshot, login, register, logout, refreshSession]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
