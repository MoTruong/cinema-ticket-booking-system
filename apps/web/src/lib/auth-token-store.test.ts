// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAccessToken, getAccessToken, setAccessToken } from './auth-token-store';

describe('auth-token-store', () => {
  beforeEach(() => {
    clearAccessToken();
  });

  it('returns null initially', () => {
    expect(getAccessToken()).toBeNull();
  });

  it('stores and retrieves an access token', () => {
    setAccessToken('token-abc-123');
    expect(getAccessToken()).toBe('token-abc-123');
  });

  it('overwrites an existing token with a new one', () => {
    setAccessToken('old-token');
    setAccessToken('new-token');
    expect(getAccessToken()).toBe('new-token');
  });

  it('accepts null in setAccessToken to clear the token', () => {
    setAccessToken('some-token');
    setAccessToken(null);
    expect(getAccessToken()).toBeNull();
  });

  it('clearAccessToken resets stored token to null', () => {
    setAccessToken('active-token');
    clearAccessToken();
    expect(getAccessToken()).toBeNull();
  });

  it('clearAccessToken is idempotent when already null', () => {
    clearAccessToken();
    clearAccessToken();
    expect(getAccessToken()).toBeNull();
  });

  it('never writes token to localStorage', () => {
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    setAccessToken('secret-token');
    expect(setItemSpy).not.toHaveBeenCalled();
    setItemSpy.mockRestore();
  });

  it('never reads from localStorage or sessionStorage', () => {
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem');
    setAccessToken('secret-token');
    expect(getAccessToken()).toBe('secret-token');
    expect(getItemSpy).not.toHaveBeenCalled();
    getItemSpy.mockRestore();
  });
});
