import type { Server } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { parsePaymentEnv } from './config/env.js';
import { createDbClient } from './db/client.js';
import { createLogger } from './logger.js';
import { startPaymentExpirationSweeper } from './payments/expiration-sweeper.js';
import { PaymentRepository } from './payments/repository.js';
import { computeWebhookPendingGraceMs, WebhookDispatcher } from './webhooks/dispatcher.js';
import { startWebhookRetrySweeper } from './webhooks/retry-sweeper.js';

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
    const repository = new PaymentRepository(database, env.checkoutTokenSecret, {
      initialWebhookRetryGraceMs: computeWebhookPendingGraceMs(env.webhookTimeoutMs),
    });
    const dispatcher = new WebhookDispatcher({
      database,
      logger,
      secret: env.webhookSecret,
      timeoutMs: env.webhookTimeoutMs,
      maxAttempts: env.webhookMaxAttempts,
    });
    const app = createApp({
      env,
      logger,
      database,
      paymentFlow: {
        repository,
        dispatcher,
        internalApiKey: env.internalApiKey,
        sessionTtlSeconds: env.sessionTtlSeconds,
        webhookUrl: `${env.apiServiceUrl}/api/v1/internal/webhooks/payment`,
        checkoutRateLimit: env.checkoutRateLimit,
      },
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
    logger.info({ port: env.port, nodeEnv: env.nodeEnv }, 'Payment server listening');

    const expirationSweeper = startPaymentExpirationSweeper({
      repository,
      logger,
      intervalMs: env.expirationSweepIntervalMs,
    });
    const webhookRetrySweeper = startWebhookRetrySweeper({
      dispatcher,
      logger,
      intervalMs: env.webhookRetrySweepIntervalMs,
    });

    let closed = false;
    const close = async (): Promise<void> => {
      if (closed) return;
      closed = true;
      process.off('SIGINT', onSignal);
      process.off('SIGTERM', onSignal);
      try {
        await Promise.all([expirationSweeper.stop(), webhookRetrySweeper.stop()]);
        await new Promise<void>((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        );
      } finally {
        await database.destroy();
      }
    };
    const onSignal = (signal: NodeJS.Signals): void => {
      logger.info({ signal }, 'Received shutdown signal');
      void close().catch(() => {
        logger.error({ signal }, 'Graceful shutdown failed');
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
  void startServer().catch(() => {
    createLogger().fatal('Payment startup failed; check runtime configuration and PostgreSQL');
    process.exitCode = 1;
  });
}
