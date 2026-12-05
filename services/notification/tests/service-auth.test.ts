import { generateKeyPairSync } from 'node:crypto';
import express from 'express';
import { SignJWT, type JWTPayload } from 'jose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  createServiceTokenVerifier,
  loadServicePublicKey,
  requireServiceToken,
} from '../src/service-auth.js';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const otherKey = generateKeyPairSync('ed25519').privateKey;
const now = 1_800_000_000;
const scope = 'notification:send';
const claims = {
  iss: 'core-api',
  aud: 'notification',
  scope,
  iat: now - 10,
  exp: now + 50,
};
const verify = createServiceTokenVerifier({
  key: publicKey,
  issuer: claims.iss,
  audience: claims.aud,
  clock: () => new Date(now * 1000),
});
const sign = (overrides: JWTPayload = {}, key = privateKey) =>
  new SignJWT({ ...claims, ...overrides }).setProtectedHeader({ alg: 'EdDSA' }).sign(key);
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('Ed25519 service tokens', () => {
  it('accepts a token with exactly 60 seconds of lifetime and an exact scope', async () => {
    await expect(
      verify(await sign({ scope: `notification:read ${scope}` }), scope),
    ).resolves.toBeUndefined();
  });
  it('accepts a singleton matching audience array', async () => {
    await expect(verify(await sign({ aud: ['notification'] }), scope)).resolves.toBeUndefined();
  });
  it('rejects a different signing key', async () => {
    await expect(verify(await sign({}, otherKey), scope)).rejects.toHaveProperty('status', 401);
  });
  it('rejects modified signatures and payloads', async () => {
    const [header, payload, signature = ''] = (await sign()).split('.');
    const flipped = `${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;
    await expect(verify(`${header}.${payload}.${flipped}`, scope)).rejects.toHaveProperty(
      'status',
      401,
    );
    await expect(
      verify(`${header}.${encode({ ...claims, exp: now + 1 })}.${signature}`, scope),
    ).rejects.toHaveProperty('status', 401);
  });
  it.each(['', 'malformed', `${encode({ alg: 'none' })}.${encode(claims)}.`])(
    'rejects malformed or unsigned JWTs (%s)',
    async (token) => {
      await expect(verify(token, scope)).rejects.toHaveProperty('status', 401);
    },
  );
  it('rejects other algorithms', async () => {
    const token = await new SignJWT(claims)
      .setProtectedHeader({ alg: 'HS256' })
      .sign(new Uint8Array(32));
    await expect(verify(token, scope)).rejects.toHaveProperty('status', 401);
  });
  it.each<[string, JWTPayload]>([
    ['wrong audience', { aud: 'payment' }],
    ['missing audience', { aud: undefined }],
    ['multi-service audience', { aud: ['notification', 'payment'] }],
    ['wrong issuer', { iss: 'payment' }],
    ['missing issuer', { iss: undefined }],
    ['expired at current second', { exp: now }],
    ['missing expiration', { exp: undefined }],
    ['missing issued-at', { iat: undefined }],
    ['lifetime of 61 seconds', { exp: now + 51 }],
    ['future issued-at', { iat: now + 1 }],
    ['expiration equal to issued-at', { iat: now + 1, exp: now + 1 }],
    ['fractional issued-at', { iat: now - 0.5 }],
    ['future not-before', { nbf: now + 1 }],
  ])('rejects %s', async (_label, overrides) => {
    await expect(verify(await sign(overrides), scope)).rejects.toHaveProperty('status', 401);
  });
  it.each([undefined, 'notification:read', 'notification:send-all', ['notification:send']])(
    'rejects missing or non-matching scopes (%j)',
    async (value) => {
      await expect(verify(await sign({ scope: value }), scope)).rejects.toHaveProperty(
        'status',
        403,
      );
    },
  );
  it('imports literal or escaped-newline Ed25519 public PEM', () => {
    const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    for (const value of [pem, pem.replaceAll('\n', '\\n')]) {
      expect(loadServicePublicKey(value).equals(publicKey)).toBe(true);
    }
  });
  it('rejects malformed PEM and other key types', () => {
    const wrong = generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey;
    expect(() => loadServicePublicKey('invalid')).toThrow('Invalid SERVICE_TOKEN_PUBLIC_KEY');
    expect(() =>
      loadServicePublicKey(wrong.export({ type: 'spki', format: 'pem' }).toString()),
    ).toThrow();
    expect(() =>
      createServiceTokenVerifier({ key: privateKey, issuer: claims.iss, audience: claims.aud }),
    ).toThrow('Expected Ed25519 public key');
  });
});

describe('service authentication middleware', () => {
  const app = express();
  app.get('/operation', requireServiceToken(verify, scope), (_req, res) => res.sendStatus(204));

  it('returns 401 with a challenge when the header is absent', async () => {
    await request(app).get('/operation').expect('WWW-Authenticate', 'Bearer').expect(401);
  });
  it('rejects a malformed bearer header', async () => {
    await request(app).get('/operation').set('Authorization', 'Bearer not a token').expect(401);
  });
  it.each([
    ['invalid signature', () => sign({}, otherKey), 401],
    ['expired', () => sign({ exp: now }), 401],
    ['wrong audience', () => sign({ aud: 'payment' }), 401],
    ['missing scope', () => sign({ scope: undefined }), 403],
    ['valid', () => sign(), 204],
  ] as const)('handles a %s token', async (_label, makeToken, status) => {
    await request(app)
      .get('/operation')
      .set('Authorization', `Bearer ${await makeToken()}`)
      .expect(status);
  });
});
