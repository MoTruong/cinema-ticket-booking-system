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
 * Build 32 non-overlapping on_sale demo showtimes spanning all 5 AURA cinemas, 10 screens,
 * 3 formats (2D, 3D, IMAX), 4 now_showing movies, and all 4 Vietnam time slots.
 * @param {Date} [referenceNow=new Date()]
 */
export function buildDemoShowtimes(referenceNow = new Date()) {
  const schedule = [
    // AURA Làng Đại Học (11 showtimes across Day 0..3)
    {
      id: SEED_IDS.showtimes.langDaiHocRoom1Slot1,
      movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
      cinema_id: SEED_IDS.cinemas.langDaiHoc,
      screen_id: SEED_IDS.screens.langDaiHocRoom1,
      format: '2D',
      daysFromNow: 1,
      hourVn: 14,
      minuteVn: 0,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerLangDaiHoc,
    },
    {
      id: SEED_IDS.showtimes.langDaiHocRoom1Slot2,
      movie_id: SEED_IDS.movies.meMin,
      cinema_id: SEED_IDS.cinemas.langDaiHoc,
      screen_id: SEED_IDS.screens.langDaiHocRoom1,
      format: '2D',
      daysFromNow: 1,
      hourVn: 19,
      minuteVn: 30,
      durationMinutes: 135,
      created_by: SEED_IDS.users.managerLangDaiHoc,
    },
    {
      id: SEED_IDS.showtimes.langDaiHocImaxSlot1,
      movie_id: SEED_IDS.movies.conMatThuBa,
      cinema_id: SEED_IDS.cinemas.langDaiHoc,
      screen_id: SEED_IDS.screens.langDaiHocImax,
      format: 'IMAX',
      daysFromNow: 1,
      hourVn: 20,
      minuteVn: 0,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerLangDaiHoc,
    },
    {
      id: SEED_IDS.showtimes.langDaiHocImaxDay1Morning,
      movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
      cinema_id: SEED_IDS.cinemas.langDaiHoc,
      screen_id: SEED_IDS.screens.langDaiHocImax,
      format: 'IMAX',
      daysFromNow: 1,
      hourVn: 10,
      minuteVn: 0,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerLangDaiHoc,
    },
    {
      id: SEED_IDS.showtimes.langDaiHocRoom1Day0Afternoon,
      movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
      cinema_id: SEED_IDS.cinemas.langDaiHoc,
      screen_id: SEED_IDS.screens.langDaiHocRoom1,
      format: '2D',
      daysFromNow: 0,
      hourVn: 14,
      minuteVn: 0,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerLangDaiHoc,
    },
    {
      id: SEED_IDS.showtimes.langDaiHocRoom1Day0Evening,
      movie_id: SEED_IDS.movies.batCaBaTay,
      cinema_id: SEED_IDS.cinemas.langDaiHoc,
      screen_id: SEED_IDS.screens.langDaiHocRoom1,
      format: '3D',
      daysFromNow: 0,
      hourVn: 19,
      minuteVn: 30,
      durationMinutes: 145,
      created_by: SEED_IDS.users.managerLangDaiHoc,
    },
    {
      id: SEED_IDS.showtimes.langDaiHocImaxDay0Morning,
      movie_id: SEED_IDS.movies.conMatThuBa,
      cinema_id: SEED_IDS.cinemas.langDaiHoc,
      screen_id: SEED_IDS.screens.langDaiHocImax,
      format: 'IMAX',
      daysFromNow: 0,
      hourVn: 10,
      minuteVn: 0,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerLangDaiHoc,
    },
    {
      id: SEED_IDS.showtimes.langDaiHocImaxDay0Evening,
      movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
      cinema_id: SEED_IDS.cinemas.langDaiHoc,
      screen_id: SEED_IDS.screens.langDaiHocImax,
      format: 'IMAX',
      daysFromNow: 0,
      hourVn: 20,
      minuteVn: 0,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerLangDaiHoc,
    },
    {
      id: SEED_IDS.showtimes.langDaiHocRoom1Day2Afternoon,
      movie_id: SEED_IDS.movies.conMatThuBa,
      cinema_id: SEED_IDS.cinemas.langDaiHoc,
      screen_id: SEED_IDS.screens.langDaiHocRoom1,
      format: '3D',
      daysFromNow: 2,
      hourVn: 14,
      minuteVn: 30,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerLangDaiHoc,
    },
    {
      id: SEED_IDS.showtimes.langDaiHocImaxDay2LateNight,
      movie_id: SEED_IDS.movies.meMin,
      cinema_id: SEED_IDS.cinemas.langDaiHoc,
      screen_id: SEED_IDS.screens.langDaiHocImax,
      format: '2D',
      daysFromNow: 2,
      hourVn: 22,
      minuteVn: 15,
      durationMinutes: 135,
      created_by: SEED_IDS.users.managerLangDaiHoc,
    },
    {
      id: SEED_IDS.showtimes.langDaiHocRoom1Day3Afternoon,
      movie_id: SEED_IDS.movies.batCaBaTay,
      cinema_id: SEED_IDS.cinemas.langDaiHoc,
      screen_id: SEED_IDS.screens.langDaiHocRoom1,
      format: '2D',
      daysFromNow: 3,
      hourVn: 14,
      minuteVn: 0,
      durationMinutes: 145,
      created_by: SEED_IDS.users.managerLangDaiHoc,
    },

    // AURA Tân Phú (6 showtimes across Day 0..2)
    {
      id: SEED_IDS.showtimes.tanPhuRoom1Slot1,
      movie_id: SEED_IDS.movies.batCaBaTay,
      cinema_id: SEED_IDS.cinemas.tanPhu,
      screen_id: SEED_IDS.screens.tanPhuRoom1,
      format: '3D',
      daysFromNow: 2,
      hourVn: 19,
      minuteVn: 30,
      durationMinutes: 145,
      created_by: SEED_IDS.users.managerTanPhu,
    },
    {
      id: SEED_IDS.showtimes.tanPhuRoom1Day0Morning,
      movie_id: SEED_IDS.movies.batCaBaTay,
      cinema_id: SEED_IDS.cinemas.tanPhu,
      screen_id: SEED_IDS.screens.tanPhuRoom1,
      format: '2D',
      daysFromNow: 0,
      hourVn: 9,
      minuteVn: 30,
      durationMinutes: 145,
      created_by: SEED_IDS.users.managerTanPhu,
    },
    {
      id: SEED_IDS.showtimes.tanPhuRoom1Day0Evening,
      movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
      cinema_id: SEED_IDS.cinemas.tanPhu,
      screen_id: SEED_IDS.screens.tanPhuRoom1,
      format: '3D',
      daysFromNow: 0,
      hourVn: 18,
      minuteVn: 30,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerTanPhu,
    },
    {
      id: SEED_IDS.showtimes.tanPhuImaxDay0Evening,
      movie_id: SEED_IDS.movies.conMatThuBa,
      cinema_id: SEED_IDS.cinemas.tanPhu,
      screen_id: SEED_IDS.screens.tanPhuImax,
      format: 'IMAX',
      daysFromNow: 0,
      hourVn: 20,
      minuteVn: 15,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerTanPhu,
    },
    {
      id: SEED_IDS.showtimes.tanPhuRoom1Day1Afternoon,
      movie_id: SEED_IDS.movies.meMin,
      cinema_id: SEED_IDS.cinemas.tanPhu,
      screen_id: SEED_IDS.screens.tanPhuRoom1,
      format: '2D',
      daysFromNow: 1,
      hourVn: 15,
      minuteVn: 0,
      durationMinutes: 135,
      created_by: SEED_IDS.users.managerTanPhu,
    },
    {
      id: SEED_IDS.showtimes.tanPhuImaxDay1LateNight,
      movie_id: SEED_IDS.movies.conMatThuBa,
      cinema_id: SEED_IDS.cinemas.tanPhu,
      screen_id: SEED_IDS.screens.tanPhuImax,
      format: '2D',
      daysFromNow: 1,
      hourVn: 22,
      minuteVn: 30,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerTanPhu,
    },

    // AURA Bến Thành (7 showtimes across Day 0..3)
    {
      id: SEED_IDS.showtimes.benThanhRoom1Day0Morning,
      movie_id: SEED_IDS.movies.meMin,
      cinema_id: SEED_IDS.cinemas.benThanh,
      screen_id: SEED_IDS.screens.benThanhRoom1,
      format: '2D',
      daysFromNow: 0,
      hourVn: 10,
      minuteVn: 15,
      durationMinutes: 135,
      created_by: SEED_IDS.users.managerBenThanh,
    },
    {
      id: SEED_IDS.showtimes.benThanhRoom1Day0Evening,
      movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
      cinema_id: SEED_IDS.cinemas.benThanh,
      screen_id: SEED_IDS.screens.benThanhRoom1,
      format: '3D',
      daysFromNow: 0,
      hourVn: 19,
      minuteVn: 0,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerBenThanh,
    },
    {
      id: SEED_IDS.showtimes.benThanhImaxDay0Evening,
      movie_id: SEED_IDS.movies.conMatThuBa,
      cinema_id: SEED_IDS.cinemas.benThanh,
      screen_id: SEED_IDS.screens.benThanhImax,
      format: 'IMAX',
      daysFromNow: 0,
      hourVn: 20,
      minuteVn: 30,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerBenThanh,
    },
    {
      id: SEED_IDS.showtimes.benThanhRoom1Day1Afternoon,
      movie_id: SEED_IDS.movies.batCaBaTay,
      cinema_id: SEED_IDS.cinemas.benThanh,
      screen_id: SEED_IDS.screens.benThanhRoom1,
      format: '2D',
      daysFromNow: 1,
      hourVn: 14,
      minuteVn: 30,
      durationMinutes: 145,
      created_by: SEED_IDS.users.managerBenThanh,
    },
    {
      id: SEED_IDS.showtimes.benThanhImaxDay1Evening,
      movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
      cinema_id: SEED_IDS.cinemas.benThanh,
      screen_id: SEED_IDS.screens.benThanhImax,
      format: 'IMAX',
      daysFromNow: 1,
      hourVn: 19,
      minuteVn: 45,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerBenThanh,
    },
    {
      id: SEED_IDS.showtimes.benThanhRoom1Day2LateNight,
      movie_id: SEED_IDS.movies.meMin,
      cinema_id: SEED_IDS.cinemas.benThanh,
      screen_id: SEED_IDS.screens.benThanhRoom1,
      format: '2D',
      daysFromNow: 2,
      hourVn: 22,
      minuteVn: 20,
      durationMinutes: 135,
      created_by: SEED_IDS.users.managerBenThanh,
    },
    {
      id: SEED_IDS.showtimes.benThanhImaxDay3Evening,
      movie_id: SEED_IDS.movies.conMatThuBa,
      cinema_id: SEED_IDS.cinemas.benThanh,
      screen_id: SEED_IDS.screens.benThanhImax,
      format: 'IMAX',
      daysFromNow: 3,
      hourVn: 19,
      minuteVn: 30,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerBenThanh,
    },

    // AURA Bình Chánh (4 showtimes across Day 0..1)
    {
      id: SEED_IDS.showtimes.binhChanhRoom1Day0Afternoon,
      movie_id: SEED_IDS.movies.conMatThuBa,
      cinema_id: SEED_IDS.cinemas.binhChanh,
      screen_id: SEED_IDS.screens.binhChanhRoom1,
      format: '2D',
      daysFromNow: 0,
      hourVn: 14,
      minuteVn: 0,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerBinhChanh,
    },
    {
      id: SEED_IDS.showtimes.binhChanhImaxDay0Evening,
      movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
      cinema_id: SEED_IDS.cinemas.binhChanh,
      screen_id: SEED_IDS.screens.binhChanhImax,
      format: 'IMAX',
      daysFromNow: 0,
      hourVn: 19,
      minuteVn: 30,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerBinhChanh,
    },
    {
      id: SEED_IDS.showtimes.binhChanhRoom1Day1Morning,
      movie_id: SEED_IDS.movies.batCaBaTay,
      cinema_id: SEED_IDS.cinemas.binhChanh,
      screen_id: SEED_IDS.screens.binhChanhRoom1,
      format: '3D',
      daysFromNow: 1,
      hourVn: 9,
      minuteVn: 45,
      durationMinutes: 145,
      created_by: SEED_IDS.users.managerBinhChanh,
    },
    {
      id: SEED_IDS.showtimes.binhChanhImaxDay1Evening,
      movie_id: SEED_IDS.movies.meMin,
      cinema_id: SEED_IDS.cinemas.binhChanh,
      screen_id: SEED_IDS.screens.binhChanhImax,
      format: '2D',
      daysFromNow: 1,
      hourVn: 20,
      minuteVn: 0,
      durationMinutes: 135,
      created_by: SEED_IDS.users.managerBinhChanh,
    },

    // AURA Tân Bình (4 showtimes across Day 0..1)
    {
      id: SEED_IDS.showtimes.tanBinhRoom1Day0Afternoon,
      movie_id: SEED_IDS.movies.batCaBaTay,
      cinema_id: SEED_IDS.cinemas.tanBinh,
      screen_id: SEED_IDS.screens.tanBinhRoom1,
      format: '3D',
      daysFromNow: 0,
      hourVn: 15,
      minuteVn: 30,
      durationMinutes: 145,
      created_by: SEED_IDS.users.managerTanBinh,
    },
    {
      id: SEED_IDS.showtimes.tanBinhImaxDay0Evening,
      movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
      cinema_id: SEED_IDS.cinemas.tanBinh,
      screen_id: SEED_IDS.screens.tanBinhImax,
      format: 'IMAX',
      daysFromNow: 0,
      hourVn: 19,
      minuteVn: 15,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerTanBinh,
    },
    {
      id: SEED_IDS.showtimes.tanBinhRoom1Day1Evening,
      movie_id: SEED_IDS.movies.conMatThuBa,
      cinema_id: SEED_IDS.cinemas.tanBinh,
      screen_id: SEED_IDS.screens.tanBinhRoom1,
      format: '2D',
      daysFromNow: 1,
      hourVn: 19,
      minuteVn: 0,
      durationMinutes: 150,
      created_by: SEED_IDS.users.managerTanBinh,
    },
    {
      id: SEED_IDS.showtimes.tanBinhImaxDay1LateNight,
      movie_id: SEED_IDS.movies.meMin,
      cinema_id: SEED_IDS.cinemas.tanBinh,
      screen_id: SEED_IDS.screens.tanBinhImax,
      format: 'IMAX',
      daysFromNow: 1,
      hourVn: 22,
      minuteVn: 15,
      durationMinutes: 135,
      created_by: SEED_IDS.users.managerTanBinh,
    },
  ];

  return schedule.map(({ daysFromNow, hourVn, minuteVn, durationMinutes, ...rest }) => {
    const start = vnDateTime(daysFromNow, hourVn, minuteVn, referenceNow);
    const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
    return {
      ...rest,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      status: 'on_sale',
    };
  });
}

/**
 * Seed upcoming non-overlapping on_sale showtimes (idempotent even when re-run on different days).
 * Skips any showtime whose ID already exists or whose slot overlaps an existing non-cancelled showtime
 * on the same screen, preventing exclusion constraint (23P01) errors.
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  const rows = buildDemoShowtimes();

  for (const row of rows) {
    const existingById = await knex('showtimes').select('id').where('id', row.id).first();

    if (existingById) {
      // Preserve the original time/status so bookings remain stable, but keep catalog FKs in sync.
      await knex('showtimes').where('id', row.id).update({
        movie_id: row.movie_id,
        cinema_id: row.cinema_id,
        screen_id: row.screen_id,
        format: row.format,
        created_by: row.created_by,
      });
      continue;
    }

    const overlapping = await knex('showtimes')
      .select('id')
      .where('screen_id', row.screen_id)
      .andWhereNot('status', 'cancelled')
      .andWhere('starts_at', '<', row.ends_at)
      .andWhere('ends_at', '>', row.starts_at)
      .first();

    if (!overlapping) {
      await knex('showtimes').insert(row).onConflict('id').ignore();
    }
  }
}
