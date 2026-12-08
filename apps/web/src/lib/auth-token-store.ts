/**
 * In-memory access token store.
 *
 * Security constraint (AGENT.md §5.1):
 * Access tokens (15m TTL) MUST reside in memory only and NEVER be persisted
 * to localStorage or sessionStorage.
 */
let accessToken: string | null = null;

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function clearAccessToken(): void {
  accessToken = null;
}
