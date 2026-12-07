import { createPublicKey, type KeyObject } from 'node:crypto';
import type { RequestHandler } from 'express';
import { jwtVerify } from 'jose';
import { z } from 'zod';

const ALGORITHM = 'EdDSA';
const MAX_LIFETIME = 60;
const COMPACT_JWT = /^[\w-]+\.[\w-]+\.[\w-]+$/;
const scopeList = z.string().regex(/^[!-~]+(?: +[!-~]+)*$/);
const numericDate = z.int().nonnegative();

interface ServiceAuthConfig {
  key: KeyObject;
  issuer: string;
  audience: string;
  clock?: () => Date;
}

export function loadServicePublicKey(value: string): KeyObject {
  try {
    const pem = value.replace(/\\n/g, '\n').trim();
    if (
      !/^-----BEGIN PUBLIC KEY-----\r?\n(?:[a-zA-Z0-9+/=]+\r?\n)+-----END PUBLIC KEY-----$/.test(
        pem,
      )
    ) {
      throw new Error('Expected SPKI PEM');
    }
    const key = createPublicKey(pem);
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('Expected Ed25519');
    return key;
  } catch {
    throw new Error('Invalid SERVICE_TOKEN_PUBLIC_KEY: expected Ed25519 SPKI public PEM');
  }
}

export class ServiceTokenError extends Error {
  constructor(readonly status: 401 | 403) {
    super(status === 401 ? 'Invalid service token' : 'Insufficient service scope');
  }
}

export function createServiceTokenVerifier({
  key,
  issuer,
  audience,
  clock = () => new Date(),
}: ServiceAuthConfig) {
  if (key.type !== 'public' || key.asymmetricKeyType !== 'ed25519') {
    throw new Error('Expected Ed25519 public key');
  }
  return async (token: string, requiredScope: string): Promise<void> => {
    if (token.length > 4096 || !COMPACT_JWT.test(token)) throw new ServiceTokenError(401);
    const currentDate = clock();
    const { payload } = await jwtVerify(token, key, {
      algorithms: [ALGORITHM],
      issuer,
      audience,
      requiredClaims: ['iat', 'exp'],
      currentDate,
      clockTolerance: 0,
    }).catch(() => {
      throw new ServiceTokenError(401);
    });
    const iat = numericDate.safeParse(payload.iat);
    const exp = numericDate.safeParse(payload.exp);
    const now = Math.floor(currentDate.getTime() / 1000);
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (
      aud.length !== 1 ||
      aud[0] !== audience ||
      !iat.success ||
      !exp.success ||
      iat.data > now ||
      exp.data <= iat.data ||
      exp.data - iat.data > MAX_LIFETIME ||
      (payload.nbf !== undefined && !numericDate.safeParse(payload.nbf).success)
    ) {
      throw new ServiceTokenError(401);
    }
    const scope = scopeList.safeParse(payload.scope);
    if (!scope.success || !scope.data.split(/ +/).includes(requiredScope)) {
      throw new ServiceTokenError(403);
    }
  };
}

export function requireServiceToken(
  verify: ReturnType<typeof createServiceTokenVerifier>,
  requiredScope: string,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const token = /^Bearer ([\w.-]+)$/i.exec(req.get('Authorization') ?? '')?.[1];
      if (!token) throw new ServiceTokenError(401);
      await verify(token, requiredScope);
    } catch (error) {
      if (!(error instanceof ServiceTokenError)) return next(error);
      if (error.status === 401) res.set('WWW-Authenticate', 'Bearer');
      res.status(error.status).json({
        error: {
          code: error.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN',
          message: error.message,
        },
      });
      return;
    }
    next();
  };
}
