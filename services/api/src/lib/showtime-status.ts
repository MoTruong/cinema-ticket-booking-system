import type { ShowtimeStatus } from '@ctbs/shared';
import { AppError } from './errors.js';

export const SHOWTIME_STATUS_TRANSITIONS: Record<ShowtimeStatus, readonly ShowtimeStatus[]> = {
  draft: ['on_sale', 'cancelled'],
  on_sale: ['started', 'cancelled'],
  started: ['completed'],
  completed: [],
  cancelled: [],
};

/**
 * Return whether transitioning a showtime from `from` to `to` is allowed.
 */
export function canTransitionShowtimeStatus(from: ShowtimeStatus, to: ShowtimeStatus): boolean {
  return SHOWTIME_STATUS_TRANSITIONS[from].includes(to);
}

/**
 * Assert a showtime status transition is valid, throwing 400 INVALID_STATUS_TRANSITION otherwise.
 */
export function assertValidShowtimeStatusTransition(
  from: ShowtimeStatus,
  to: ShowtimeStatus,
): void {
  if (!canTransitionShowtimeStatus(from, to)) {
    throw new AppError(
      400,
      'INVALID_STATUS_TRANSITION',
      `Cannot transition showtime status from "${from}" to "${to}"`,
    );
  }
}
