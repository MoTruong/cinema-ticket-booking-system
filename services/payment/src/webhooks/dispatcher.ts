import type { Knex } from 'knex';
import type { Logger } from 'pino';
import { signWebhook, WEBHOOK_HEADERS } from '../security/hmac.js';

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
}

export class WebhookDispatcher {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly options: WebhookDispatcherOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? (() => Math.floor(Date.now() / 1000));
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
          next_retry_at: null,
        });
    } catch (error) {
      this.options.logger.error(
        { deliveryId, eventId: delivery.event_id, requestId, err: error },
        'Could not update failed webhook delivery',
      );
      return false;
    }
    this.options.logger.warn(
      { deliveryId, eventId: delivery.event_id, requestId, reason: failure },
      'Payment webhook delivery failed',
    );
    return false;
  }
}
