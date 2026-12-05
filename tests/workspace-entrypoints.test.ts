import { once } from 'node:events';
import { createServer, type RequestListener } from 'node:http';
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

type HealthAppFactory = (database: { raw(query: string): Promise<unknown> }) => RequestListener;

// PR #8 supplies the runtime factory. The static entrypoint imports above always run.
const { createApp } = coreApi as typeof coreApi & { createApp?: HealthAppFactory };

describe.runIf(createApp !== undefined)('Core API health contract', () => {
  it.each([
    { databaseAvailable: true, statusCode: 200, status: 'ok' },
    { databaseAvailable: false, statusCode: 503, status: 'unavailable' },
  ])('returns $statusCode when databaseAvailable is $databaseAvailable', async (scenario) => {
    if (!createApp) throw new Error('Missing Core API app factory');
    const raw = vi.fn<(query: string) => Promise<unknown>>();
    if (scenario.databaseAvailable) raw.mockResolvedValue(undefined);
    else raw.mockRejectedValue(new Error('Database unavailable'));

    const server = createServer(createApp({ raw })).listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('No listening address');

      const response = await fetch(`http://127.0.0.1:${address.port}/health`);
      expect(response.status).toBe(scenario.statusCode);
      expect(await response.json()).toEqual({
        status: scenario.status,
        service: coreApi.API_SERVICE_NAME,
      });
      expect(raw).toHaveBeenCalledExactlyOnceWith('select 1');
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });
});
