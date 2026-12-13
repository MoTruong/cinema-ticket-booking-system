import type { Server } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { loadAuthConfig } from './auth/config.js';
import { parseApiEnv, parseSeatHoldPolicy } from './config/env.js';
import { createDbClient } from './db/client.js';
import { API_SERVICE_NAME, createLogger } from './lib/logger.js';
import {
  createHttpNotificationClient,
  loadNotificationClientConfig,
} from './lib/notification-client.js';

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
  const notificationConfig = loadNotificationClientConfig(envMap);
  const notificationClient = createHttpNotificationClient(notificationConfig);
  const logger = createLogger({ level: env.logLevel });
  const database = createDbClient(env.nodeEnv, envMap);

  try {
    await database.raw('SELECT 1');

    const app = createApp({
      env,
      logger,
      database,
      authConfig,
      notificationClient,
      seatHoldPolicy,
    });
    const server = await new Promise<Server>((resolve, reject) => {
      const listening = app.listen(env.port, '0.0.0.0', () => {
        resolve(listening);
      });
      listening.once('error', reject);
    });

    logger.info({ port: env.port, nodeEnv: env.nodeEnv }, 'API server listening');

    let closed = false;
    const close = async (): Promise<void> => {
      if (closed) {
        return;
      }
      closed = true;
      await new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) {
            reject(err);
            return;
          }
          resolve();
        });
      });
      await database.destroy();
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
