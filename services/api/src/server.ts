import type { Server } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { loadAuthConfig } from './auth/config.js';
import { parseApiEnv, parseBookingPolicy, parseSeatHoldPolicy } from './config/env.js';
import { createDbClient } from './db/client.js';
import { startBookingExpirationSweeper } from './lib/booking-expiration-sweeper.js';
import { API_SERVICE_NAME, createLogger } from './lib/logger.js';
import {
  createHttpNotificationClient,
  loadNotificationClientConfig,
} from './lib/notification-client.js';
import { createHttpPaymentClient, loadPaymentClientConfig } from './lib/payment-client.js';
import { loadPaymentWebhookConfig } from './lib/payment-webhook.js';
import { startTicketNotificationRetrySweeper } from './lib/ticket-notification-retry-sweeper.js';

export interface StartedApiServer {
  server: Server;
  close: () => Promise<void>;
}

/**
 * Validate environment config, verify PostgreSQL connectivity, and start the HTTP server.
 */
export async function startServer(
  envMap: Record<string, string | undefined> = process.env,
): Promise<StartedApiServer> {
  const env = parseApiEnv(envMap);
  const authConfig = loadAuthConfig(envMap);
  const seatHoldPolicy = parseSeatHoldPolicy(envMap);
  const bookingPolicy = parseBookingPolicy(envMap);
  const paymentWebhookConfig = loadPaymentWebhookConfig(envMap);
  const paymentClient = createHttpPaymentClient(loadPaymentClientConfig(envMap));
  const notificationClient = createHttpNotificationClient(loadNotificationClientConfig(envMap));
  const logger = createLogger({ level: env.logLevel });
  const database = createDbClient(env.nodeEnv, envMap);

  try {
    await database.raw('SELECT 1');

    const app = createApp({
      env,
      authConfig,
      seatHoldPolicy,
      bookingPolicy,
      paymentWebhookConfig,
      paymentClient,
      notificationClient,
      logger,
      database,
    });
    const server = await new Promise<Server>((resolve, reject) => {
      const listening = app.listen(env.port, '0.0.0.0', (err?: Error) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(listening);
      });
      listening.once('error', reject);
    });

    logger.info({ port: env.port, nodeEnv: env.nodeEnv }, 'API server listening');

    const expirationSweeper = startBookingExpirationSweeper({
      database,
      logger,
      intervalMs: bookingPolicy.expirationSweepIntervalMs,
    });
    const ticketNotificationRetrySweeper = startTicketNotificationRetrySweeper({
      database,
      notificationClient,
      logger,
    });

    let closed = false;
    const close = async (): Promise<void> => {
      if (closed) {
        return;
      }
      closed = true;
      try {
        await Promise.all([expirationSweeper.stop(), ticketNotificationRetrySweeper.stop()]);
        await new Promise<void>((resolve, reject) => {
          server.close((err) => {
            if (err) {
              reject(err);
              return;
            }
            resolve();
          });
        });
      } finally {
        await database.destroy();
      }
    };

    const onSignal = (signal: NodeJS.Signals): void => {
      logger.info({ signal }, 'Received shutdown signal, closing API server');
      void close().catch((err: unknown) => {
        logger.error({ err, signal }, 'Error during graceful shutdown');
        process.exitCode = 1;
      });
    };

    process.once('SIGINT', onSignal);
    process.once('SIGTERM', onSignal);

    return { server, close };
  } catch (err) {
    await database.destroy();
    throw err;
  }
}

const isDirectEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectEntrypoint) {
  void startServer().catch((err: unknown) => {
    const message = err instanceof Error ? (err.stack ?? err.message) : String(err);
    process.stderr.write(
      `${JSON.stringify({ level: 'fatal', service: API_SERVICE_NAME, message })}\n`,
    );
    process.exitCode = 1;
  });
}
