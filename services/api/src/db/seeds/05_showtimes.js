import { SEED_IDS, demoShowtimeId } from '../seed-ids.js';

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

const MANAGER_BY_CINEMA = {
  [SEED_IDS.cinemas.langDaiHoc]: SEED_IDS.users.managerLangDaiHoc,
  [SEED_IDS.cinemas.tanPhu]: SEED_IDS.users.managerTanPhu,
  [SEED_IDS.cinemas.benThanh]: SEED_IDS.users.managerBenThanh,
  [SEED_IDS.cinemas.binhChanh]: SEED_IDS.users.managerBinhChanh,
  [SEED_IDS.cinemas.tanBinh]: SEED_IDS.users.managerTanBinh,
  [SEED_IDS.cinemas.quan7]: SEED_IDS.users.managerQuan7,
  [SEED_IDS.cinemas.goVap]: SEED_IDS.users.managerGoVap,
  [SEED_IDS.cinemas.binhThanh]: SEED_IDS.users.managerBinhThanh,
};

const NOW_SHOWING_MOVIES = [
  SEED_IDS.movies.traiGiamHanhPhuc,
  SEED_IDS.movies.meMin,
  SEED_IDS.movies.conMatThuBa,
  SEED_IDS.movies.batCaBaTay,
  SEED_IDS.movies.bietDoiSamSet,
  SEED_IDS.movies.thanhPhoTrongMua,
  SEED_IDS.movies.vungDatRongMay,
  SEED_IDS.movies.matMaBongToi,
  SEED_IDS.movies.giaiDieuMuaHa,
  SEED_IDS.movies.chuyenTauXuyenKhong,
];

const HISTORICAL_MOVIES = [
  SEED_IDS.movies.biMatThungLungDo,
  SEED_IDS.movies.vuDieuCuaGio,
  SEED_IDS.movies.daiChienBienSau,
  SEED_IDS.movies.nhatKyMuaThu,
  SEED_IDS.movies.traiGiamHanhPhuc,
  SEED_IDS.movies.meMin,
  SEED_IDS.movies.conMatThuBa,
  SEED_IDS.movies.batCaBaTay,
  SEED_IDS.movies.bietDoiSamSet,
  SEED_IDS.movies.thanhPhoTrongMua,
];

const CINEMA_PRIMARY_SCREENS = [
  {
    cinemaId: SEED_IDS.cinemas.langDaiHoc,
    room1: SEED_IDS.screens.langDaiHocRoom1,
    imax: SEED_IDS.screens.langDaiHocImax,
    room2: null,
  },
  {
    cinemaId: SEED_IDS.cinemas.tanPhu,
    room1: SEED_IDS.screens.tanPhuRoom1,
    imax: SEED_IDS.screens.tanPhuImax,
    room2: SEED_IDS.screens.tanPhuRoom2,
  },
  {
    cinemaId: SEED_IDS.cinemas.benThanh,
    room1: SEED_IDS.screens.benThanhRoom1,
    imax: SEED_IDS.screens.benThanhImax,
    room2: SEED_IDS.screens.benThanhRoom2,
  },
  {
    cinemaId: SEED_IDS.cinemas.binhChanh,
    room1: SEED_IDS.screens.binhChanhRoom1,
    imax: SEED_IDS.screens.binhChanhImax,
    room2: SEED_IDS.screens.binhChanhRoom2,
  },
  {
    cinemaId: SEED_IDS.cinemas.tanBinh,
    room1: SEED_IDS.screens.tanBinhRoom1,
    imax: SEED_IDS.screens.tanBinhImax,
    room2: SEED_IDS.screens.tanBinhRoom2,
  },
  {
    cinemaId: SEED_IDS.cinemas.quan7,
    room1: SEED_IDS.screens.quan7Room1,
    imax: SEED_IDS.screens.quan7Imax,
    room2: null,
  },
  {
    cinemaId: SEED_IDS.cinemas.goVap,
    room1: SEED_IDS.screens.goVapRoom1,
    imax: SEED_IDS.screens.goVapImax,
    room2: null,
  },
  {
    cinemaId: SEED_IDS.cinemas.binhThanh,
    room1: SEED_IDS.screens.binhThanhRoom1,
    imax: SEED_IDS.screens.binhThanhImax,
    room2: null,
  },
];

// The original 32 deterministic showtimes preserved verbatim for existing tests.
function buildLegacyShowtimes() {
  return [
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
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
      status: 'on_sale',
      created_by: SEED_IDS.users.managerTanBinh,
    },
  ];
}

/**
 * Build ~190+ non-overlapping demo showtimes across all 8 AURA cinemas, 20 screens,
 * 3 formats (2D, 3D, IMAX), 10 now_showing + 4 ended movies, all 4 Vietnam time slots,
 * and statuses (on_sale, completed, draft, cancelled).
 * @param {Date} [referenceNow=new Date()]
 */
export function buildDemoShowtimes(referenceNow = new Date()) {
  const occupiedByScreen = new Map();

  function toRow(spec) {
    const start = vnDateTime(spec.daysFromNow, spec.hourVn, spec.minuteVn, referenceNow);
    const end = new Date(start.getTime() + spec.durationMinutes * 60 * 1000);
    return {
      id: spec.id,
      movie_id: spec.movie_id,
      cinema_id: spec.cinema_id,
      screen_id: spec.screen_id,
      format: spec.format,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      status: spec.status,
      created_by: spec.created_by,
      _startMs: start.getTime(),
      _endMs: end.getTime(),
    };
  }

  function hasOverlap(screenId, startMs, endMs) {
    const slots = occupiedByScreen.get(screenId) ?? [];
    return slots.some(([s, e]) => s < endMs && e > startMs);
  }

  function recordInterval(screenId, startMs, endMs) {
    const slots = occupiedByScreen.get(screenId) ?? [];
    slots.push([startMs, endMs]);
    occupiedByScreen.set(screenId, slots);
  }

  const rows = [];
  for (const legacy of buildLegacyShowtimes()) {
    const row = toRow(legacy);
    rows.push(row);
    recordInterval(row.screen_id, row._startMs, row._endMs);
  }

  let seq = 1;
  function tryAdd(spec) {
    const row = toRow({ ...spec, id: demoShowtimeId(seq) });
    if (row.status !== 'cancelled' && hasOverlap(row.screen_id, row._startMs, row._endMs)) {
      return false;
    }
    rows.push(row);
    if (row.status !== 'cancelled') {
      recordInterval(row.screen_id, row._startMs, row._endMs);
    }
    seq += 1;
    return true;
  }

  // 1) Upcoming on_sale showtimes across Day 0..6 covering all 8 cinemas, 20 screens, 10 now_showing movies.
  for (let day = 0; day <= 6; day += 1) {
    CINEMA_PRIMARY_SCREENS.forEach((cinema, ci) => {
      const createdBy = MANAGER_BY_CINEMA[cinema.cinemaId];
      const baseMovieIdx = (ci * 3 + day * 2) % NOW_SHOWING_MOVIES.length;

      // Room 1: morning (2D) + afternoon (3D) + evening (2D)
      tryAdd({
        movie_id: NOW_SHOWING_MOVIES[(baseMovieIdx + 0) % NOW_SHOWING_MOVIES.length],
        cinema_id: cinema.cinemaId,
        screen_id: cinema.room1,
        format: day % 2 === 0 ? '2D' : '3D',
        daysFromNow: day,
        hourVn: 9,
        minuteVn: 30,
        durationMinutes: 145,
        status: 'on_sale',
        created_by: createdBy,
      });

      tryAdd({
        movie_id: NOW_SHOWING_MOVIES[(baseMovieIdx + 1) % NOW_SHOWING_MOVIES.length],
        cinema_id: cinema.cinemaId,
        screen_id: cinema.room1,
        format: day % 3 === 0 ? '3D' : '2D',
        daysFromNow: day,
        hourVn: 14,
        minuteVn: 0,
        durationMinutes: 150,
        status: 'on_sale',
        created_by: createdBy,
      });

      if (day >= 2 || ci >= 5) {
        tryAdd({
          movie_id: NOW_SHOWING_MOVIES[(baseMovieIdx + 2) % NOW_SHOWING_MOVIES.length],
          cinema_id: cinema.cinemaId,
          screen_id: cinema.room1,
          format: '2D',
          daysFromNow: day,
          hourVn: 19,
          minuteVn: 0,
          durationMinutes: 150,
          status: 'on_sale',
          created_by: createdBy,
        });
      }

      // IMAX screen: evening IMAX + occasional late_night 2D
      if (day >= 2 || ci >= 5) {
        tryAdd({
          movie_id: NOW_SHOWING_MOVIES[(baseMovieIdx + 3) % NOW_SHOWING_MOVIES.length],
          cinema_id: cinema.cinemaId,
          screen_id: cinema.imax,
          format: 'IMAX',
          daysFromNow: day,
          hourVn: 20,
          minuteVn: 0,
          durationMinutes: 150,
          status: 'on_sale',
          created_by: createdBy,
        });
      }

      if ((day + ci) % 2 === 0 && day <= 4) {
        tryAdd({
          movie_id: NOW_SHOWING_MOVIES[(baseMovieIdx + 4) % NOW_SHOWING_MOVIES.length],
          cinema_id: cinema.cinemaId,
          screen_id: cinema.imax,
          format: 'IMAX',
          daysFromNow: day,
          hourVn: 22,
          minuteVn: 45,
          durationMinutes: 140,
          status: 'on_sale',
          created_by: createdBy,
        });
      }

      // Room 2 (where available): afternoon + evening to showcase all 20 screens
      if (cinema.room2 && (day === 0 || day === 1 || day === 3 || day === 5)) {
        const room2Format =
          cinema.cinemaId === SEED_IDS.cinemas.binhChanh ? '2D' : day % 2 === 0 ? '3D' : '2D';
        tryAdd({
          movie_id: NOW_SHOWING_MOVIES[(baseMovieIdx + 5) % NOW_SHOWING_MOVIES.length],
          cinema_id: cinema.cinemaId,
          screen_id: cinema.room2,
          format: room2Format,
          daysFromNow: day,
          hourVn: 16,
          minuteVn: 30,
          durationMinutes: 145,
          status: 'on_sale',
          created_by: createdBy,
        });

        tryAdd({
          movie_id: NOW_SHOWING_MOVIES[(baseMovieIdx + 6) % NOW_SHOWING_MOVIES.length],
          cinema_id: cinema.cinemaId,
          screen_id: cinema.room2,
          format: '2D',
          daysFromNow: day,
          hourVn: 20,
          minuteVn: 15,
          durationMinutes: 145,
          status: 'on_sale',
          created_by: createdBy,
        });
      }
    });
  }

  // 2) 5 draft showtimes (Day +4..+5) for manager "Mở bán" workflow demos.
  const draftTargets = [
    { cinema: CINEMA_PRIMARY_SCREENS[0], day: 4, hour: 16, minute: 30, format: '2D', movieIdx: 4 },
    {
      cinema: CINEMA_PRIMARY_SCREENS[1],
      day: 4,
      hour: 22,
      minute: 30,
      format: 'IMAX',
      movieIdx: 7,
    },
    { cinema: CINEMA_PRIMARY_SCREENS[2], day: 5, hour: 16, minute: 45, format: '2D', movieIdx: 5 },
    {
      cinema: CINEMA_PRIMARY_SCREENS[5],
      day: 5,
      hour: 11,
      minute: 50,
      format: 'IMAX',
      movieIdx: 9,
    },
    { cinema: CINEMA_PRIMARY_SCREENS[6], day: 4, hour: 16, minute: 40, format: '2D', movieIdx: 8 },
  ];
  for (const d of draftTargets) {
    const screenId = d.format === 'IMAX' ? d.cinema.imax : d.cinema.room1;
    tryAdd({
      movie_id: NOW_SHOWING_MOVIES[d.movieIdx],
      cinema_id: d.cinema.cinemaId,
      screen_id: screenId,
      format: d.format,
      daysFromNow: d.day,
      hourVn: d.hour,
      minuteVn: d.minute,
      durationMinutes: 130,
      status: 'draft',
      created_by: MANAGER_BY_CINEMA[d.cinema.cinemaId],
    });
  }

  // 3) 2 cancelled showtimes (Day +2) for operational status diversity.
  tryAdd({
    movie_id: SEED_IDS.movies.giaiDieuMuaHa,
    cinema_id: SEED_IDS.cinemas.goVap,
    screen_id: SEED_IDS.screens.goVapRoom1,
    format: '2D',
    daysFromNow: 2,
    hourVn: 16,
    minuteVn: 45,
    durationMinutes: 130,
    status: 'cancelled',
    created_by: SEED_IDS.users.managerGoVap,
  });
  tryAdd({
    movie_id: SEED_IDS.movies.matMaBongToi,
    cinema_id: SEED_IDS.cinemas.binhThanh,
    screen_id: SEED_IDS.screens.binhThanhRoom1,
    format: '3D',
    daysFromNow: 2,
    hourVn: 16,
    minuteVn: 45,
    durationMinutes: 130,
    status: 'cancelled',
    created_by: SEED_IDS.users.managerBinhThanh,
  });

  // 4) 60 historical completed showtimes across Day -55..-1 (strictly 12:00 or 18:30 VN)
  //    so they NEVER overlap public-catalog.db.test.ts fixed 2026-12-21 windows
  //    (09:00-11:20, 15:00-17:30, 23:30-01:30, 00:30-02:30).
  const historicalDays = [
    -1, -2, -3, -4, -5, -6, -7, -8, -9, -10, -12, -13, -14, -15, -16, -18, -19, -20, -22, -23, -25,
    -26, -28, -29, -30, -32, -33, -35, -37, -38, -40, -42, -44, -46, -48, -50, -52, -55,
  ];
  let histCount = 0;
  for (let i = 0; i < historicalDays.length && histCount < 60; i += 1) {
    const day = historicalDays[i];
    const primaryCinema = CINEMA_PRIMARY_SCREENS[i % CINEMA_PRIMARY_SCREENS.length];
    const secondCinema = CINEMA_PRIMARY_SCREENS[(i + 3) % CINEMA_PRIMARY_SCREENS.length];

    if (
      tryAdd({
        movie_id: HISTORICAL_MOVIES[i % HISTORICAL_MOVIES.length],
        cinema_id: primaryCinema.cinemaId,
        screen_id: i % 3 === 0 ? primaryCinema.imax : primaryCinema.room1,
        format: i % 3 === 0 ? 'IMAX' : i % 2 === 0 ? '2D' : '3D',
        daysFromNow: day,
        hourVn: 18,
        minuteVn: 30,
        durationMinutes: 150,
        status: 'completed',
        created_by: MANAGER_BY_CINEMA[primaryCinema.cinemaId],
      })
    ) {
      histCount += 1;
    }

    if (histCount < 60 && i < 22) {
      if (
        tryAdd({
          movie_id: HISTORICAL_MOVIES[(i + 4) % HISTORICAL_MOVIES.length],
          cinema_id: secondCinema.cinemaId,
          screen_id: secondCinema.room1,
          format: '2D',
          daysFromNow: day,
          hourVn: 12,
          minuteVn: 0,
          durationMinutes: 150,
          status: 'completed',
          created_by: MANAGER_BY_CINEMA[secondCinema.cinemaId],
        })
      ) {
        histCount += 1;
      }
    }
  }

  return rows.map(({ _startMs, _endMs, ...rest }) => rest);
}

/**
 * Seed upcoming and historical non-overlapping showtimes (idempotent even when re-run on different days).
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

    if (row.status !== 'cancelled') {
      const overlapping = await knex('showtimes')
        .select('id')
        .where('screen_id', row.screen_id)
        .andWhereNot('status', 'cancelled')
        .andWhere('starts_at', '<', row.ends_at)
        .andWhere('ends_at', '>', row.starts_at)
        .first();

      if (overlapping) {
        continue;
      }
    }

    await knex('showtimes').insert(row).onConflict().ignore();
  }
}
