import { Writable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from '../src/logger.js';
import {
  MAX_WEBHOOK_RETRY_SWEEP_BATCHES_PER_TICK,
  startWebhookRetrySweeper,
} from '../src/webhooks/retry-sweeper.js';

function createCaptureLogger() {
  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(String(chunk));
      callback();
    },
  });
  const logger = createLogger({ level: 'info', destination });
  const entries = () =>
    chunks
      .join('')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  return { logger, entries };
}

describe('startWebhookRetrySweeper', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('ticks on start and interval, logs only when deliveries are claimed, and stops cleanly', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const dispatcher = {
      retryDueDeliveries: vi.fn(async () => {
        calls += 1;
        return calls === 1
          ? { claimed: 0, delivered: 0, failed: 0 }
          : { claimed: 2, delivered: 1, failed: 1 };
      }),
    };
    const { logger, entries } = createCaptureLogger();

    const sweeper = startWebhookRetrySweeper({
      dispatcher,
      logger,
      intervalMs: 1000,
      batchSize: 10,
      runOnStart: true,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    expect(entries()).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toBe(2);
    expect(entries()).toHaveLength(1);
    expect(entries()[0]).toMatchObject({ claimed: 2, delivered: 1, failed: 1 });

    await sweeper.stop();
    await vi.advanceTimersByTimeAsync(3000);
    expect(calls).toBe(2);
  });

  it('drains batches up to MAX_WEBHOOK_RETRY_SWEEP_BATCHES_PER_TICK', async () => {
    const dispatcher = {
      retryDueDeliveries: vi.fn(async () => ({ claimed: 2, delivered: 2, failed: 0 })),
    };
    const { logger, entries } = createCaptureLogger();

    const sweeper = startWebhookRetrySweeper({
      dispatcher,
      logger,
      intervalMs: 60_000,
      batchSize: 2,
      runOnStart: false,
    });

    const summary = await sweeper.runOnce();
    expect(dispatcher.retryDueDeliveries).toHaveBeenCalledTimes(
      MAX_WEBHOOK_RETRY_SWEEP_BATCHES_PER_TICK,
    );
    expect(summary).toEqual({
      claimed: 2 * MAX_WEBHOOK_RETRY_SWEEP_BATCHES_PER_TICK,
      delivered: 2 * MAX_WEBHOOK_RETRY_SWEEP_BATCHES_PER_TICK,
      failed: 0,
    });
    expect(entries()).toHaveLength(1);

    await sweeper.stop();
  });

  it('guards against overlapping sweeps and awaits in-flight run on stop()', async () => {
    let release!: () => void;
    const dispatcher = {
      retryDueDeliveries: vi.fn(
        async () =>
          new Promise<{ claimed: number; delivered: number; failed: number }>((resolve) => {
            release = () => resolve({ claimed: 1, delivered: 1, failed: 0 });
          }),
      ),
    };
    const { logger } = createCaptureLogger();

    const sweeper = startWebhookRetrySweeper({
      dispatcher,
      logger,
      intervalMs: 60_000,
      runOnStart: false,
    });

    const p1 = sweeper.runOnce();
    const p2 = sweeper.runOnce();
    expect(p1).toBe(p2);

    let stopped = false;
    const stopPromise = sweeper.stop().then(() => {
      stopped = true;
    });
    await Promise.resolve();
    expect(stopped).toBe(false);

    release();
    await stopPromise;
    expect(stopped).toBe(true);
    expect(dispatcher.retryDueDeliveries).toHaveBeenCalledTimes(1);
  });

  it('catches errors without crashing and returns zero summary', async () => {
    const dispatcher = {
      retryDueDeliveries: vi.fn(async () => {
        throw new Error('DB down');
      }),
    };
    const { logger, entries } = createCaptureLogger();

    const sweeper = startWebhookRetrySweeper({
      dispatcher,
      logger,
      intervalMs: 60_000,
      runOnStart: false,
    });

    expect(await sweeper.runOnce()).toEqual({ claimed: 0, delivered: 0, failed: 0 });
    expect(entries()).toHaveLength(1);
    expect(entries()[0]?.msg).toBe('Failed to process payment webhook retries');

    await sweeper.stop();
  });
});
