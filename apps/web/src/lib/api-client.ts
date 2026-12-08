import { clearAccessToken, getAccessToken, setAccessToken } from './auth-token-store.js';

export interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
  message?: string;
}

/** Structured error matching the OpenAPI 3.1 error envelope. */
export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  onUnauthorized?: () => void;
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  skipAuth?: boolean;
  skipRefresh?: boolean;
}

interface RefreshResponse {
  accessToken: string;
}

function getDefaultBaseUrl(): string {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const fromVite = metaEnv?.['VITE_API_BASE_URL'];
  return (
    fromVite && fromVite.trim().length > 0 ? fromVite : 'http://localhost:3000/api/v1'
  ).replace(/\/+$/, '');
}

/**
 * Create a typed fetch API client aligned with OpenAPI 3.1 contracts.
 * Injects in-memory Bearer token and performs single-flight silent refresh on 401.
 */
export function createApiClient(options?: ApiClientOptions) {
  const baseUrl = (options?.baseUrl ?? getDefaultBaseUrl()).replace(/\/+$/, '');
  const fetchFn = options?.fetchImpl ?? fetch;
  let refreshPromise: Promise<string | null> | null = null;

  async function refreshAccessToken(): Promise<string | null> {
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {
      try {
        const res = await fetchFn(`${baseUrl}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
          clearAccessToken();
          return null;
        }
        const data = (await res.json()) as Partial<RefreshResponse>;
        if (typeof data.accessToken !== 'string' || data.accessToken.length === 0) {
          clearAccessToken();
          return null;
        }
        setAccessToken(data.accessToken);
        return data.accessToken;
      } catch {
        clearAccessToken();
        return null;
      } finally {
        refreshPromise = null;
      }
    })();

    return refreshPromise;
  }

  async function request<TResponse>(path: string, reqOptions?: RequestOptions): Promise<TResponse> {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const url = `${baseUrl}${normalizedPath}`;

    const headers = new Headers(reqOptions?.headers);
    headers.set('Accept', 'application/json');

    let serializedBody: BodyInit | undefined;
    if (reqOptions?.body !== undefined) {
      headers.set('Content-Type', 'application/json');
      serializedBody = JSON.stringify(reqOptions.body);
    }

    if (!reqOptions?.skipAuth) {
      const token = getAccessToken();
      if (token) headers.set('Authorization', `Bearer ${token}`);
    }

    const res = await fetchFn(url, {
      ...reqOptions,
      body: serializedBody,
      headers,
      credentials: reqOptions?.credentials ?? 'include',
    });

    const isAuthRoute =
      normalizedPath === '/auth/login' ||
      normalizedPath === '/auth/refresh' ||
      normalizedPath === '/auth/logout';

    if (res.status === 401 && !reqOptions?.skipRefresh && !isAuthRoute) {
      const nextToken = await refreshAccessToken();
      if (nextToken) {
        return request<TResponse>(path, { ...reqOptions, skipRefresh: true });
      }
      options?.onUnauthorized?.();
    }

    if (!res.ok) {
      let payload: ApiErrorPayload | null = null;
      try {
        payload = (await res.json()) as ApiErrorPayload;
      } catch {
        payload = null;
      }
      throw new ApiClientError(
        res.status,
        payload?.error?.code ?? `HTTP_${res.status}`,
        payload?.error?.message ?? payload?.message ?? `Request failed with status ${res.status}`,
        payload?.error?.details,
      );
    }

    if (res.status === 204) {
      return undefined as TResponse;
    }

    return (await res.json()) as TResponse;
  }

  return {
    get: <T>(path: string, opts?: Omit<RequestOptions, 'method' | 'body'>) =>
      request<T>(path, { ...opts, method: 'GET' }),
    post: <T>(path: string, body?: unknown, opts?: Omit<RequestOptions, 'method' | 'body'>) =>
      request<T>(path, { ...opts, method: 'POST', body }),
    patch: <T>(path: string, body?: unknown, opts?: Omit<RequestOptions, 'method' | 'body'>) =>
      request<T>(path, { ...opts, method: 'PATCH', body }),
    put: <T>(path: string, body?: unknown, opts?: Omit<RequestOptions, 'method' | 'body'>) =>
      request<T>(path, { ...opts, method: 'PUT', body }),
    delete: <T>(path: string, opts?: Omit<RequestOptions, 'method' | 'body'>) =>
      request<T>(path, { ...opts, method: 'DELETE' }),
  };
}

export const apiClient = createApiClient();
