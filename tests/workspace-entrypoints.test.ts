import { describe, expect, it } from 'vitest';

import webManifest from '../apps/web/package.json';
import { WEB_APP_NAME } from '../apps/web/src/index.js';
import sharedManifest from '../packages/shared/package.json';
import { SHARED_PACKAGE_NAME } from '../packages/shared/src/index.js';
import apiManifest from '../services/api/package.json';
import { API_SERVICE_NAME } from '../services/api/src/index.js';
import notificationManifest from '../services/notification/package.json';
import { NOTIFICATION_SERVICE_NAME } from '../services/notification/src/index.js';
import paymentManifest from '../services/payment/package.json';
import { PAYMENT_SERVICE_NAME } from '../services/payment/src/index.js';

describe('workspace entry points', () => {
  it.each([
    [webManifest.name, WEB_APP_NAME],
    [sharedManifest.name, SHARED_PACKAGE_NAME],
    [apiManifest.name, API_SERVICE_NAME],
    [paymentManifest.name, PAYMENT_SERVICE_NAME],
    [notificationManifest.name, NOTIFICATION_SERVICE_NAME],
  ])('%s exports its declared workspace name', (packageName, exportedName) => {
    expect(exportedName).toBe(packageName);
  });
});
