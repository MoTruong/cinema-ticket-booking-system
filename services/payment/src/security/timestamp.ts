export type TimestampValidationResult =
  | { valid: true; timestamp: number }
  | { valid: false; code: 'INVALID_TIMESTAMP' | 'EXPIRED_TIMESTAMP' };

function parseEpochSeconds(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
  }
  if (typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : undefined;
  }
  return undefined;
}

/** Validate Unix epoch seconds. Both time-window boundaries are inclusive. */
export function validateTimestamp(
  value: unknown,
  options: { nowSeconds?: number; maxAgeSeconds?: number } = {},
): TimestampValidationResult {
  const timestamp = parseEpochSeconds(value);
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const maxAgeSeconds = options.maxAgeSeconds ?? 300;

  if (
    timestamp === undefined ||
    !Number.isSafeInteger(nowSeconds) ||
    nowSeconds < 0 ||
    !Number.isSafeInteger(maxAgeSeconds) ||
    maxAgeSeconds < 1
  ) {
    return { valid: false, code: 'INVALID_TIMESTAMP' };
  }
  if (Math.abs(nowSeconds - timestamp) > maxAgeSeconds) {
    return { valid: false, code: 'EXPIRED_TIMESTAMP' };
  }
  return { valid: true, timestamp };
}
