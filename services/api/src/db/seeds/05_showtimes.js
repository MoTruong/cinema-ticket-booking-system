import { SEED_IDS } from '../seed-ids.js';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Build a UTC Date for a given day offset from the current Asia/Ho_Chi_Minh (+07:00) calendar date
 * at the specified Vietnam local hour:minute.
 * Safe across 00:00–06:59 VN time (where UTC calendar date is still the previous day).
 * @param {number} daysFromNow
 * @param {number} hourVn
 * @param {number} minuteVn
 * @param {Date} [referenceNow=new Date()]
 * @returns {Date}
 */
export function vnDateTime(daysFromNow, hourVn, minuteVn, referenceNow = new Date()) {
  const vnNow = new Date(referenceNow.getTime() + VN_OFFSET_MS);
  const utcMs = Date.UTC(
    vnNow.getUTCFullYear(),
    vnNow.getUTCMonth(),
    vnNow.getUTCDate() + daysFromNow,
    hourVn - 7,
    minuteVn,
    0,
    0,
  );
  return new Date(utcMs);
}

/**
 * Seed upcoming non-overlapping on_sale showtimes (idempotent even when re-run on different days).
 * Skips any showtime whose ID already exists or whose slot overlaps an existing non-cancelled showtime
 * on the same screen, preventing exclusion constraint (23P01) errors.
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  const slot1Start = vnDateTime(1, 14, 0);
  const slot1End = new Date(slot1Start.getTime() + 150 * 60 * 1000);

  const slot2Start = vnDateTime(1, 19, 30);
  const slot2End = new Date(slot2Start.getTime() + 135 * 60 * 1000);

  const imaxStart = vnDateTime(1, 20, 0);
  const imaxEnd = new Date(imaxStart.getTime() + 155 * 60 * 1000);

  const hnStart = vnDateTime(2, 19, 30);
  const hnEnd = new Date(hnStart.getTime() + 150 * 60 * 1000);

  const rows = [
    {
      id: SEED_IDS.showtimes.hcmRoom1Slot1,
      movie_id: SEED_IDS.movies.galaxyOdyssey,
      cinema_id: SEED_IDS.cinemas.hcmDongKhoi,
      screen_id: SEED_IDS.screens.hcmRoom1,
      format: '2D',
      starts_at: slot1Start.toISOString(),
      ends_at: slot1End.toISOString(),
      status: 'on_sale',
      created_by: SEED_IDS.users.managerHcm,
    },
    {
      id: SEED_IDS.showtimes.hcmRoom1Slot2,
      movie_id: SEED_IDS.movies.maiReturn,
      cinema_id: SEED_IDS.cinemas.hcmDongKhoi,
      screen_id: SEED_IDS.screens.hcmRoom1,
      format: '2D',
      starts_at: slot2Start.toISOString(),
      ends_at: slot2End.toISOString(),
      status: 'on_sale',
      created_by: SEED_IDS.users.managerHcm,
    },
    {
      id: SEED_IDS.showtimes.hcmImaxSlot1,
      movie_id: SEED_IDS.movies.galaxyOdyssey,
      cinema_id: SEED_IDS.cinemas.hcmDongKhoi,
      screen_id: SEED_IDS.screens.hcmImax,
      format: 'IMAX',
      starts_at: imaxStart.toISOString(),
      ends_at: imaxEnd.toISOString(),
      status: 'on_sale',
      created_by: SEED_IDS.users.managerHcm,
    },
    {
      id: SEED_IDS.showtimes.hnRoom1Slot1,
      movie_id: SEED_IDS.movies.galaxyOdyssey,
      cinema_id: SEED_IDS.cinemas.hnBaTrieu,
      screen_id: SEED_IDS.screens.hnRoom1,
      format: '3D',
      starts_at: hnStart.toISOString(),
      ends_at: hnEnd.toISOString(),
      status: 'on_sale',
      created_by: SEED_IDS.users.managerHn,
    },
  ];

  for (const row of rows) {
    const existing = await knex('showtimes')
      .select('id')
      .where('id', row.id)
      .orWhere((qb) => {
        qb.where('screen_id', row.screen_id)
          .andWhereNot('status', 'cancelled')
          .andWhere('starts_at', '<', row.ends_at)
          .andWhere('ends_at', '>', row.starts_at);
      })
      .first();

    if (!existing) {
      await knex('showtimes').insert(row).onConflict('id').ignore();
    }
  }
}
