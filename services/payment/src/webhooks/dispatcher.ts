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
    const delivery = await this.options
      .database<DeliveryRow>('webhook_deliveries')
      .where({ id: deliveryId })
      .first();
    if (!delivery) throw new Error('Webhook delivery not found');
    if (delivery.status === 'delivered') return true;

    const rawBody = Buffer.from(JSON.stringify(delivery.payload), 'utf8');
    const timestamp = this.now();
    const signature = signWebhook(
      { timestamp, eventId: delivery.event_id, rawBody },
      this.options.secret,
    );

    let responseStatus: number | null = null;
    let failure = 'delivery_failed';
    try {
      const response = await this.fetchImpl(delivery.target_url, {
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
      });
      responseStatus = response.status;
      if (response.ok) {
        await this.options
          .database('webhook_deliveries')
          .where({ id: deliveryId })
          .update({
            status: 'delivered',
            attempt_count: delivery.attempt_count + 1,
            last_http_status: response.status,
            last_error: null,
            delivered_at: new Date(),
            next_retry_at: null,
          });
        return true;
      }
      failure = 'non_success_response';
    } catch (error) {
      failure =
        error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout' : 'network';
    }

    await this.options
      .database('webhook_deliveries')
      .where({ id: deliveryId })
      .update({
        status: 'failed',
        attempt_count: delivery.attempt_count + 1,
        last_http_status: responseStatus,
        last_error: failure,
        next_retry_at: null,
      });
    this.options.logger.warn(
      { deliveryId, eventId: delivery.event_id, requestId, reason: failure },
      'Payment webhook delivery failed',
    );
    return false;
  }
}
