import type { Server } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { parseNotificationEnv } from './config.js';
import { createDbClient } from './db/client.js';
import { createKnexNotificationLogStore } from './log-store.js';
import { createLogger } from './logger.js';
import { createMailer, createMailtrapSandboxMailer } from './mail.js';
import { createServiceTokenVerifier } from './service-auth.js';

export function createCachedHealthCheck(
  check: () => Promise<void>,
  ttlMs: number,
  now: () => number = () => Date.now(),
): () => Promise<void> {
  if (ttlMs <= 0) {
    return check;
  }
  let cachedUntil = 0;
  return async () => {
    if (now() < cachedUntil) {
      return;
    }
    await check();
    cachedUntil = now() + ttlMs;
  };
}

export async function start(): Promise<Server> {
  const env = parseNotificationEnv();
  const logger = createLogger(env.level);
  const mailer =
    env.emailTransport === 'mailtrap_sandbox'
      ? createMailtrapSandboxMailer(env.mailtrap!)
      : createMailer(env.smtp!);
  const database = createDbClient(env.nodeEnv);
  const verifyServiceToken = createServiceTokenVerifier(env.serviceAuth);
  const logStore = createKnexNotificationLogStore(database);

  let startupStage: 'database' | 'mailer' | 'server' = 'database';
  try {
    await database.raw('select 1');
    startupStage = 'mailer';
    await mailer.verify();
    startupStage = 'server';
    const app = createApp({
      database,
      checkSmtp: createCachedHealthCheck(mailer.verify, env.smtpHealthCacheMs),
      logger,
      sendMail: mailer.send,
      verifyServiceToken,
      logStore,
    });
    const server = await new Promise<Server>((resolve, reject) => {
      const listener = app.listen(env.port, '0.0.0.0', (err?: Error) => {
        listener.removeListener('error', reject);
        if (err) {
          reject(err);
          return;
        }
        resolve(listener);
      });
      listener.once('error', reject);
    });
    const shutdown = (): void => {
      server.close();
    };
    server.once('close', () => {
      process.removeListener('SIGINT', shutdown);
      process.removeListener('SIGTERM', shutdown);
      void database.destroy().catch(() => {
        logger.error('Notification database shutdown failed');
        process.exitCode = 1;
      });
    });
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    logger.info({ port: env.port }, 'Notification service listening');
    return server;
  } catch {
    await database.destroy();
    throw new Error(
      startupStage === 'server'
        ? 'Notification service failed to start'
        : `Notification service failed to start (${startupStage} check failed)`,
    );
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void start().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : '';
    createLogger().fatal(
      /^(Invalid Notification environment:|Invalid SERVICE_TOKEN_PUBLIC_KEY:|Missing required environment variable: NOTIFICATION_|Notification service failed to start \()/.test(
        message,
      )
        ? message
        : 'Notification service failed to start',
    );
    process.exitCode = 1;
  });
}
