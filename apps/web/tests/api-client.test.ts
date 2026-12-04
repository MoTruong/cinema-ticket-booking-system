import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, createApiClient } from '../src/lib/api-client.js';
import { clearAccessToken, getAccessToken, setAccessToken } from '../src/lib/auth-token-store.js';

describe('API Client & In-Memory Token Interceptor', () => {
  beforeEach(() => {
    clearAccessToken();
  });

  it('stores access token strictly in memory without touching localStorage', () => {
    const getItemSpy = vi.fn();
    const setItemSpy = vi.fn();
    vi.stubGlobal('localStorage', { getItem: getItemSpy, setItem: setItemSpy });

    setAccessToken('mem-token-123');
    expect(getAccessToken()).toBe('mem-token-123');
    expect(getItemSpy).not.toHaveBeenCalled();
    expect(setItemSpy).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it('injects Authorization Bearer header from in-memory token', async () => {
    setAccessToken('jwt-in-memory');
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('Authorization')).toBe('Bearer jwt-in-memory');
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:3000/api/v1',
      fetchImpl: fetchMock as typeof fetch,
    });
    const res = await client.get<{ ok: boolean }>('/movies');
    expect(res.ok).toBe(true);
  });

  it('performs single-flight silent refresh on 401 and retries original request', async () => {
    setAccessToken('expired-token');
    let moviesAttempt = 0;
    let refreshCount = 0;

    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if (target.endsWith('/auth/refresh')) {
        refreshCount += 1;
        return new Response(JSON.stringify({ accessToken: 'fresh-token' }), { status: 200 });
      }
      moviesAttempt += 1;
      const headers = new Headers(init?.headers);
      if (moviesAttempt === 1) {
        return new Response(
          JSON.stringify({ error: { code: 'AUTH_EXPIRED', message: 'Expired' } }),
          {
            status: 401,
          },
        );
      }
      expect(headers.get('Authorization')).toBe('Bearer fresh-token');
      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:3000/api/v1',
      fetchImpl: fetchMock as typeof fetch,
    });
    const data = await client.get<{ items: unknown[] }>('/movies');
    expect(data.items).toEqual([]);
    expect(refreshCount).toBe(1);
    expect(getAccessToken()).toBe('fresh-token');
  });

  it('clears in-memory token and invokes onUnauthorized when refresh fails', async () => {
    setAccessToken('expired-token');
    const onUnauthorized = vi.fn();

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({ error: { code: 'AUTH_INVALID_TOKEN', message: 'Unauthorized' } }),
        { status: 401 },
      );
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:3000/api/v1',
      fetchImpl: fetchMock as typeof fetch,
      onUnauthorized,
    });

    await expect(client.get('/account/profile')).rejects.toBeInstanceOf(ApiClientError);
    expect(getAccessToken()).toBeNull();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});
