import type { Server } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { parsePaymentEnv } from './config/env.js';
import { createDbClient } from './db/client.js';
import { createLogger, PAYMENT_SERVICE_NAME } from './logger.js';

export interface StartedPaymentServer {
  server: Server;
  close: () => Promise<void>;
}

export async function startServer(
  envMap: Record<string, string | undefined> = process.env,
): Promise<StartedPaymentServer> {
  const env = parsePaymentEnv(envMap);
  const logger = createLogger({ level: env.logLevel });
  const database = createDbClient(env.nodeEnv, envMap);

  try {
    await database.raw('select 1');
    const app = createApp({ env, logger, database });
    const server = await new Promise<Server>((resolve, reject) => {
      const listening = app.listen(env.port, '0.0.0.0', () => resolve(listening));
      listening.once('error', reject);
    });
    logger.info({ port: env.port, nodeEnv: env.nodeEnv }, 'Payment server listening');

    let closed = false;
    const close = async (): Promise<void> => {
      if (closed) return;
      closed = true;
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await database.destroy();
    };
    const onSignal = (signal: NodeJS.Signals): void => {
      logger.info({ signal }, 'Received shutdown signal');
      void close().catch((error: unknown) => {
        logger.error({ err: error, signal }, 'Graceful shutdown failed');
        process.exitCode = 1;
      });
    };
    process.once('SIGINT', onSignal);
    process.once('SIGTERM', onSignal);
    return { server, close };
  } catch (error) {
    await database.destroy();
    throw error;
  }
}

const isDirectEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectEntrypoint) {
  void startServer().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown startup error';
    process.stderr.write(
      `${JSON.stringify({ level: 'fatal', service: PAYMENT_SERVICE_NAME, message })}\n`,
    );
    process.exitCode = 1;
  });
}
