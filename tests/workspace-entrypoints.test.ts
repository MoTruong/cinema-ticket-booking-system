import { once } from 'node:events';
import { createServer } from 'node:http';
import { describe, expect, it, vi } from 'vitest';

import webManifest from '../apps/web/package.json';
import { WEB_APP_NAME } from '../apps/web/src/index.js';
import sharedManifest from '../packages/shared/package.json';
import { SHARED_PACKAGE_NAME } from '../packages/shared/src/index.js';
import apiManifest from '../services/api/package.json';
import * as coreApi from '../services/api/src/index.js';
import notificationManifest from '../services/notification/package.json';
import { NOTIFICATION_SERVICE_NAME } from '../services/notification/src/index.js';
import paymentManifest from '../services/payment/package.json';
import { PAYMENT_SERVICE_NAME } from '../services/payment/src/index.js';

describe('workspace entry points', () => {
  it.each([
    [webManifest.name, WEB_APP_NAME],
    [sharedManifest.name, SHARED_PACKAGE_NAME],
    [apiManifest.name, coreApi.API_SERVICE_NAME],
    [paymentManifest.name, PAYMENT_SERVICE_NAME],
    [notificationManifest.name, NOTIFICATION_SERVICE_NAME],
  ])('%s exports its declared workspace name', (packageName, exportedName) => {
    expect(exportedName).toBe(packageName);
  });
});

describe('Core API health contract', () => {
  it.each([
    { databaseAvailable: true, statusCode: 200, status: 'ok', databaseCheck: 'ok' },
    { databaseAvailable: false, statusCode: 503, status: 'unavailable', databaseCheck: 'error' },
  ])('returns $statusCode when databaseAvailable is $databaseAvailable', async (scenario) => {
    const raw = vi.fn<(query: string) => Promise<unknown>>();
    if (scenario.databaseAvailable) raw.mockResolvedValue(undefined);
    else raw.mockRejectedValue(new Error('Database unavailable'));

    const env = coreApi.parseApiEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
    });
    const logger = coreApi.createLogger({ level: 'silent' });
    const server = createServer(coreApi.createApp({ env, logger, database: { raw } })).listen(
      0,
      '127.0.0.1',
    );

    try {
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('No listening address');

      const response = await fetch(`http://127.0.0.1:${address.port}/health`);
      expect(response.status).toBe(scenario.statusCode);
      expect(await response.json()).toMatchObject({
        status: scenario.status,
        service: coreApi.API_SERVICE_NAME,
        checks: { database: scenario.databaseCheck },
      });
      expect(raw).toHaveBeenCalledExactlyOnceWith('SELECT 1');
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });
});
