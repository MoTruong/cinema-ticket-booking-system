import type { Knex } from 'knex';
import type { Logger } from 'pino';
import { signWebhook, WEBHOOK_HEADERS } from '../security/hmac.js';

export const DEFAULT_WEBHOOK_MAX_ATTEMPTS = 5;
export const DEFAULT_WEBHOOK_RETRY_BASE_DELAY_MS = 5_000;
export const DEFAULT_WEBHOOK_RETRY_MAX_DELAY_MS = 60_000;
export const DEFAULT_WEBHOOK_RETRY_BATCH_SIZE = 25;
export const DEFAULT_WEBHOOK_PENDING_GRACE_MS = 10_000;

interface DeliveryRow {
  id: string;
  event_id: string;
  target_url: string;
  payload: unknown;
  status: 'pending' | 'delivered' | 'failed';
  attempt_count: number;
}

export interface WebhookDispatcherOptions {
  database: Knex;
  secret: string;
  timeoutMs: number;
  logger: Logger;
  fetchImpl?: typeof fetch;
  now?: () => number;
  maxAttempts?: number;
  retryBaseDelayMs?: number;
  retryMaxDelayMs?: number;
}

export interface WebhookRetryBatchOptions {
  now?: Date;
  batchSize?: number;
  leaseMs?: number;
  pendingGraceMs?: number;
}

export interface WebhookRetryBatchResult {
  claimed: number;
  delivered: number;
  failed: number;
}

/** Determine whether a failed webhook delivery attempt should be scheduled for retry. */
export function isRetryableWebhookFailure(failure: string, responseStatus: number | null): boolean {
  if (failure === 'timeout' || failure === 'network') {
    return true;
  }
  if (
    responseStatus !== null &&
    (responseStatus >= 500 || responseStatus === 408 || responseStatus === 429)
  ) {
    return true;
  }
  return false;
}

export class WebhookDispatcher {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly maxAttempts: number;
  private readonly retryBaseDelayMs: number;
  private readonly retryMaxDelayMs: number;

  constructor(private readonly options: WebhookDispatcherOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? (() => Math.floor(Date.now() / 1000));
    this.maxAttempts = options.maxAttempts ?? DEFAULT_WEBHOOK_MAX_ATTEMPTS;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? DEFAULT_WEBHOOK_RETRY_BASE_DELAY_MS;
    this.retryMaxDelayMs = options.retryMaxDelayMs ?? DEFAULT_WEBHOOK_RETRY_MAX_DELAY_MS;
  }

  private computeNextRetryAt(
    attemptNumberAfterFailure: number,
    nowEpochSeconds: number,
  ): Date | null {
    if (attemptNumberAfterFailure >= this.maxAttempts) {
      return null;
    }
    const exponent = Math.max(0, attemptNumberAfterFailure - 1);
    const delayMs = Math.min(this.retryBaseDelayMs * 2 ** exponent, this.retryMaxDelayMs);
    return new Date(nowEpochSeconds * 1000 + delayMs);
  }

  async dispatch(deliveryId: string, requestId: string): Promise<boolean> {
    let delivery: DeliveryRow | undefined;
    try {
      delivery = await this.options
        .database<DeliveryRow>('webhook_deliveries')
        .where({ id: deliveryId })
        .first();
    } catch (error) {
      this.options.logger.error(
        { deliveryId, requestId, err: error },
        'Could not read webhook outbox record',
      );
      return false;
    }
    if (!delivery) {
      this.options.logger.error({ deliveryId, requestId }, 'Webhook outbox record was not found');
      return false;
    }
    if (delivery.status === 'delivered') return true;

    const rawBody = Buffer.from(JSON.stringify(delivery.payload), 'utf8');
    const timestamp = this.now();
    const signature = signWebhook(
      { timestamp, eventId: delivery.event_id, rawBody },
      this.options.secret,
    );

    let responseStatus: number | null = null;
    let failure = 'delivery_failed';
    let response: Response | undefined;
    try {
      response = await this.fetchImpl(delivery.target_url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [WEBHOOK_HEADERS.timestamp]: String(timestamp),
          [WEBHOOK_HEADERS.eventId]: delivery.event_id,
          [WEBHOOK_HEADERS.signature]: signature,
          'X-Request-ID': requestId,
        },
        body: rawBody,
        signal: AbortSignal.timeout(this.options.timeoutMs),
        redirect: 'error',
      });
      responseStatus = response.status;
    } catch (error) {
      failure =
        error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout' : 'network';
    }

    if (response?.ok) {
      try {
        await this.options
          .database('webhook_deliveries')
          .where({ id: deliveryId })
          .whereNot({ status: 'delivered' })
          .update({
            status: 'delivered',
            attempt_count: this.options.database.raw('attempt_count + 1'),
            last_http_status: response.status,
            last_error: null,
            delivered_at: new Date(),
            next_retry_at: null,
          });
        await response.body?.cancel().catch(() => undefined);
        return true;
      } catch (error) {
        this.options.logger.error(
          { deliveryId, eventId: delivery.event_id, requestId, err: error },
          'Webhook acknowledged but outbox update failed',
        );
        return false;
      }
    }
    if (response) {
      failure = 'non_success_response';
      await response.body?.cancel().catch(() => undefined);
    }

    const nextAttemptCount = Number(delivery.attempt_count ?? 0) + 1;
    const nextRetryAt = isRetryableWebhookFailure(failure, responseStatus)
      ? this.computeNextRetryAt(nextAttemptCount, timestamp)
      : null;

    try {
      await this.options
        .database('webhook_deliveries')
        .where({ id: deliveryId })
        .whereNot({ status: 'delivered' })
        .update({
          status: 'failed',
          attempt_count: this.options.database.raw('attempt_count + 1'),
          last_http_status: responseStatus,
          last_error: failure,
          next_retry_at: nextRetryAt,
        });
    } catch (error) {
      this.options.logger.error(
        { deliveryId, eventId: delivery.event_id, requestId, err: error },
        'Could not update failed webhook delivery',
      );
      return false;
    }
    this.options.logger.warn(
      {
        deliveryId,
        eventId: delivery.event_id,
        requestId,
        reason: failure,
        attemptCount: nextAttemptCount,
        nextRetryAt: nextRetryAt?.toISOString() ?? null,
      },
      'Payment webhook delivery failed',
    );
    return false;
  }

  /**
   * Claim a batch of due pending/failed webhook deliveries with FOR UPDATE SKIP LOCKED,
   * lease their next_retry_at, and re-dispatch using the stored eventId and payload.
   */
  async retryDueDeliveries(
    options: WebhookRetryBatchOptions = {},
  ): Promise<WebhookRetryBatchResult> {
    const nowDate = options.now ?? new Date(this.now() * 1000);
    const batchSize = options.batchSize ?? DEFAULT_WEBHOOK_RETRY_BATCH_SIZE;
    const leaseMs = options.leaseMs ?? Math.max(this.options.timeoutMs * 2, 15_000);
    const pendingGraceMs = options.pendingGraceMs ?? DEFAULT_WEBHOOK_PENDING_GRACE_MS;

    const nowIso = nowDate.toISOString();
    const stalePendingBeforeIso = new Date(nowDate.getTime() - pendingGraceMs).toISOString();
    const leaseUntilIso = new Date(nowDate.getTime() + leaseMs).toISOString();

    const claimed = await this.options.database.raw<{ rows?: Array<{ id?: string }> }>(
      `
        WITH due_deliveries AS (
          SELECT id
          FROM webhook_deliveries
          WHERE (
            (status IN ('pending', 'failed') AND next_retry_at IS NOT NULL AND next_retry_at <= ?)
            OR (status = 'pending' AND next_retry_at IS NULL AND created_at <= ?)
          )
            AND attempt_count < ?
          ORDER BY COALESCE(next_retry_at, created_at) ASC, id ASC
          LIMIT ?
          FOR UPDATE SKIP LOCKED
        )
        UPDATE webhook_deliveries AS wd
        SET next_retry_at = ?
        FROM due_deliveries AS dd
        WHERE wd.id = dd.id
          AND wd.status IN ('pending', 'failed')
        RETURNING wd.id
      `,
      [nowIso, stalePendingBeforeIso, this.maxAttempts, batchSize, leaseUntilIso],
    );

    const ids = (claimed.rows ?? [])
      .map((row) => row.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);

    let delivered = 0;
    let failed = 0;
    for (const id of ids) {
      const ok = await this.dispatch(id, `webhook-retry-${id}`);
      if (ok) {
        delivered += 1;
      } else {
        failed += 1;
      }
    }

    return { claimed: ids.length, delivered, failed };
  }
}
