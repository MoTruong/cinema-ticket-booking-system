import crypto from 'node:crypto';
import { SEED_IDS, demoBookingCode, demoBookingId } from '../seed-ids.js';
import { DEMO_CONCESSIONS } from './04_pricing_holidays_concessions.js';
import { buildDemoShowtimes } from './05_showtimes.js';

const STAFF_BY_CINEMA = {
  [SEED_IDS.cinemas.langDaiHoc]: SEED_IDS.users.staffLangDaiHoc,
  [SEED_IDS.cinemas.tanPhu]: SEED_IDS.users.staffTanPhu,
  [SEED_IDS.cinemas.benThanh]: SEED_IDS.users.staffBenThanh,
  [SEED_IDS.cinemas.binhChanh]: SEED_IDS.users.staffBinhChanh,
  [SEED_IDS.cinemas.tanBinh]: SEED_IDS.users.staffTanBinh,
  [SEED_IDS.cinemas.quan7]: SEED_IDS.users.staffQuan7,
  [SEED_IDS.cinemas.goVap]: SEED_IDS.users.staffGoVap,
  [SEED_IDS.cinemas.binhThanh]: SEED_IDS.users.staffBinhThanh,
};

const CUSTOMER_USERS = [
  {
    id: SEED_IDS.users.customer,
    name: 'Lê Minh Khách Hàng',
    email: 'customer@cinema.local',
    phone: '0901000004',
  },
  {
    id: SEED_IDS.users.customer2,
    name: 'Nguyễn Thảo Khách Hàng',
    email: 'customer2@cinema.local',
    phone: '0901000013',
  },
  {
    id: SEED_IDS.users.customer3,
    name: 'Trần Gia Huy',
    email: 'customer3@cinema.local',
    phone: '0901000020',
  },
  {
    id: SEED_IDS.users.customer4,
    name: 'Phạm Bảo Châu',
    email: 'customer4@cinema.local',
    phone: '0901000021',
  },
  {
    id: SEED_IDS.users.customer5,
    name: 'Hoàng Nhật Nam',
    email: 'customer5@cinema.local',
    phone: '0901000022',
  },
  {
    id: SEED_IDS.users.customer6,
    name: 'Võ Ngọc Linh',
    email: 'customer6@cinema.local',
    phone: '0901000023',
  },
  {
    id: SEED_IDS.users.customer7,
    name: 'Đặng Tuấn Kiệt',
    email: 'customer7@cinema.local',
    phone: '0901000024',
  },
  {
    id: SEED_IDS.users.customer8,
    name: 'Bùi Phương Uyên',
    email: 'customer8@cinema.local',
    phone: '0901000025',
  },
  {
    id: SEED_IDS.users.customer9,
    name: 'Lý Đức Anh',
    email: 'customer9@cinema.local',
    phone: '0901000026',
  },
  {
    id: SEED_IDS.users.customer10,
    name: 'Ngô Khánh Vy',
    email: 'customer10@cinema.local',
    phone: '0901000027',
  },
];

const GUEST_CUSTOMERS = [
  { name: 'Nguyễn Minh Tuấn', email: 'guest.minhtuan@cinema.local', phone: '0912000101' },
  { name: 'Lê Hoàng Anh', email: 'guest.hoanganh@cinema.local', phone: '0912000102' },
  { name: 'Phạm Thùy Dương', email: 'guest.thuyduong@cinema.local', phone: '0912000103' },
  { name: 'Trần Quốc Bảo', email: 'guest.quocbao@cinema.local', phone: '0912000104' },
];

const CANCELLATION_REASONS = [
  'Khách hàng thay đổi lịch trình cá nhân',
  'Đặt nhầm khung giờ chiếu',
  'Bận việc đột xuất trước giờ chiếu',
  'Đổi sang cụm rạp khác thuận tiện hơn',
];

const GLOBAL_CONCESSIONS = DEMO_CONCESSIONS.filter((item) => item.cinema_id === null);

const HISTORICAL_SEAT_SETS = [
  ['A3', 'A4'],
  ['B5', 'B6', 'B7'],
  ['D4', 'D5'],
  ['E3', 'E4', 'E5', 'E6'],
  ['F7', 'F8'],
  ['G4', 'G5', 'G6'],
  ['H1', 'H2'],
  ['H3', 'H4'],
  ['C1', 'C2', 'D1', 'D2'],
  ['E7', 'E8', 'F7', 'F8', 'H7', 'H8'],
];

// Upcoming on_sale bookings ONLY touch middle VIP seats E5/E6 or F5/F6 so rows A-C,
// VIP edge seats, and all H couple pairs stay available for E2E seat/orphan tests.
const UPCOMING_SAFE_SEAT_SETS = [
  ['E5', 'E6'],
  ['F5', 'F6'],
];

function seatTypeForCode(seatCode) {
  const row = seatCode.charAt(0);
  if (row === 'H') return 'couple';
  if (row === 'D' || row === 'E' || row === 'F' || row === 'G') return 'vip';
  return 'standard';
}

function unitPriceFor(format, seatType, startsAtIso) {
  const base = format === 'IMAX' ? 155000 : format === '3D' ? 105000 : 75000;
  const seatAdd = seatType === 'couple' ? 30000 : seatType === 'vip' ? 20000 : 0;
  const vnTime = new Date(Date.parse(startsAtIso) + 7 * 60 * 60 * 1000);
  const dow = vnTime.getUTCDay();
  const dayAdd = dow === 0 || dow === 6 ? 15000 : 0;
  return base + seatAdd + dayAdd;
}

function hashGuestToken(bookingCode) {
  return crypto.createHash('sha256').update(`demo-guest-manage-${bookingCode}`).digest('hex');
}

/**
 * Build 100 deterministic demo booking specifications matching buildDemoShowtimes().
 * Never emits `pending_payment` bookings so background expiration sweepers do not mutate seeded rows.
 * @param {Date} [referenceNow=new Date()]
 */
export function buildDemoBookingSpecs(referenceNow = new Date()) {
  const showtimes = buildDemoShowtimes(referenceNow);
  const completed = showtimes.filter((s) => s.status === 'completed');
  const upcoming = showtimes.filter((s) => s.status === 'on_sale');

  const specs = [];
  let seq = 1;

  function makeSpec({
    showtime,
    seatCodes,
    status,
    isGuest,
    customerIdx,
    concessionItems,
    checkInRatio,
    cancellationReason,
  }) {
    const id = demoBookingId(seq);
    const bookingCode = demoBookingCode(seq);
    const person = isGuest
      ? GUEST_CUSTOMERS[customerIdx % GUEST_CUSTOMERS.length]
      : CUSTOMER_USERS[customerIdx % CUSTOMER_USERS.length];

    const startMs = Date.parse(showtime.starts_at);
    const createdAt = new Date(startMs - (24 + (seq % 48)) * 60 * 60 * 1000);
    const confirmedAt =
      status === 'confirmed' || status === 'refunded'
        ? new Date(createdAt.getTime() + 4 * 60 * 1000)
        : null;
    const cancelledAt =
      status === 'cancelled' ? new Date(createdAt.getTime() + 2 * 60 * 60 * 1000) : null;

    const seats = seatCodes.map((seatCode, si) => {
      const seatType = seatTypeForCode(seatCode);
      const unitPriceVnd = unitPriceFor(showtime.format, seatType, showtime.starts_at);
      const isCheckedIn =
        status === 'confirmed' &&
        showtime.status === 'completed' &&
        checkInRatio > si / seatCodes.length;
      return {
        seatCode,
        seatType,
        unitPriceVnd,
        ticketQrCode: status === 'confirmed' ? `QR-${bookingCode}-${seatCode}` : null,
        checkedInAt: isCheckedIn ? new Date(startMs - 15 * 60 * 1000).toISOString() : null,
        checkedInBy: isCheckedIn ? STAFF_BY_CINEMA[showtime.cinema_id] : null,
      };
    });

    const concessions = (concessionItems ?? []).map((entry) => ({
      concessionItemId: entry.item.id,
      itemNameSnapshot: entry.item.name,
      quantity: entry.quantity,
      unitPriceVnd: entry.item.price_vnd,
      lineTotalVnd: entry.quantity * entry.item.price_vnd,
    }));

    const seatsTotalVnd = seats.reduce((sum, s) => sum + s.unitPriceVnd, 0);
    const concessionsTotalVnd = concessions.reduce((sum, c) => sum + c.lineTotalVnd, 0);

    seq += 1;
    return {
      id,
      bookingCode,
      showtimeId: showtime.id,
      cinemaId: showtime.cinema_id,
      screenId: showtime.screen_id,
      userId: isGuest ? null : person.id,
      customerName: person.name,
      customerEmail: person.email,
      customerPhone: person.phone,
      guestManageTokenHash: isGuest ? hashGuestToken(bookingCode) : null,
      status,
      seatsTotalVnd,
      concessionsTotalVnd,
      totalAmountVnd: seatsTotalVnd + concessionsTotalVnd,
      paymentTransactionId: null,
      paymentExpiresAt: null,
      confirmedAt: confirmedAt ? confirmedAt.toISOString() : null,
      cancelledAt: cancelledAt ? cancelledAt.toISOString() : null,
      cancellationReason:
        status === 'cancelled' ? (cancellationReason ?? CANCELLATION_REASONS[0]) : null,
      createdAt: createdAt.toISOString(),
      updatedAt: (cancelledAt ?? confirmedAt ?? createdAt).toISOString(),
      seats,
      concessions,
    };
  }

  // 1) 76 confirmed bookings on historical completed showtimes (Day -55..-1).
  //    First 60 map 1-to-1 to the 60 completed showtimes; next 16 add second bookings on different seats.
  for (let i = 0; i < 76 && completed.length > 0; i += 1) {
    const showtime = completed[i % completed.length];
    const isSecondBooking = i >= completed.length;
    const seatSet = isSecondBooking
      ? ['G1', 'G2', 'H5', 'H6']
      : HISTORICAL_SEAT_SETS[i % HISTORICAL_SEAT_SETS.length];

    const includeConcession = i % 3 !== 0; // ~67% include combo orders
    const concessionItems = [];
    if (includeConcession) {
      const first = GLOBAL_CONCESSIONS[i % GLOBAL_CONCESSIONS.length];
      concessionItems.push({ item: first, quantity: (i % 2) + 1 });
      if (i % 5 === 0) {
        const second = GLOBAL_CONCESSIONS[(i + 3) % GLOBAL_CONCESSIONS.length];
        concessionItems.push({ item: second, quantity: 1 });
      }
    }

    specs.push(
      makeSpec({
        showtime,
        seatCodes: seatSet,
        status: 'confirmed',
        isGuest: i % 5 === 4,
        customerIdx: i,
        concessionItems,
        checkInRatio: 0.85,
      }),
    );
  }

  // 2) 12 confirmed bookings on upcoming on_sale showtimes using ONLY middle seats E5/E6 or F5/F6.
  const upcomingPool = upcoming.slice(0, 24);
  for (let i = 0; i < 12 && i < upcomingPool.length; i += 1) {
    const showtime = upcomingPool[i];
    const isGuest = i >= 9;
    const customerIdx = i < 3 ? 0 : i < 5 ? 1 : 2 + ((i - 5) % (CUSTOMER_USERS.length - 2));
    const concessionItems =
      i % 2 === 0 ? [{ item: GLOBAL_CONCESSIONS[i % GLOBAL_CONCESSIONS.length], quantity: 1 }] : [];
    specs.push(
      makeSpec({
        showtime,
        seatCodes: UPCOMING_SAFE_SEAT_SETS[i % UPCOMING_SAFE_SEAT_SETS.length],
        status: 'confirmed',
        isGuest,
        customerIdx: isGuest ? i - 9 : customerIdx,
        concessionItems,
        checkInRatio: 0,
      }),
    );
  }

  // 3) 7 cancelled bookings (including 1 for customer@cinema.local).
  for (let i = 0; i < 7 && completed.length > 0; i += 1) {
    const showtime = completed[(i * 7 + 2) % completed.length];
    specs.push(
      makeSpec({
        showtime,
        seatCodes: ['B1', 'B2'],
        status: 'cancelled',
        isGuest: i === 6,
        customerIdx: i === 0 ? 0 : i,
        concessionItems: i % 2 === 0 ? [{ item: GLOBAL_CONCESSIONS[0], quantity: 1 }] : [],
        checkInRatio: 0,
        cancellationReason: CANCELLATION_REASONS[i % CANCELLATION_REASONS.length],
      }),
    );
  }

  // 4) 3 expired bookings on historical showtimes (non-active seats so no conflict with confirmed rows).
  for (let i = 0; i < 3 && completed.length > 0; i += 1) {
    const showtime = completed[(i * 11 + 5) % completed.length];
    specs.push(
      makeSpec({
        showtime,
        seatCodes: ['C11', 'C12'],
        status: 'expired',
        isGuest: true,
        customerIdx: i,
        concessionItems: [],
        checkInRatio: 0,
      }),
    );
  }

  // 5) 2 refunded bookings on historical showtimes.
  for (let i = 0; i < 2 && completed.length > 0; i += 1) {
    const showtime = completed[(i * 13 + 8) % completed.length];
    specs.push(
      makeSpec({
        showtime,
        seatCodes: ['A11', 'A12'],
        status: 'refunded',
        isGuest: false,
        customerIdx: i + 1,
        concessionItems: [{ item: GLOBAL_CONCESSIONS[1], quantity: 1 }],
        checkInRatio: 0,
      }),
    );
  }

  return specs;
}

/**
 * Seed 100 idempotent demo bookings, booking_seats, and booking_concessions.
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  const specs = buildDemoBookingSpecs();
  const seatsCache = new Map();

  async function getSeatMap(screenId) {
    if (seatsCache.has(screenId)) return seatsCache.get(screenId);
    const rows = await knex('seats').select('id', 'seat_code').where('screen_id', screenId);
    const map = new Map(rows.map((r) => [r.seat_code, r.id]));
    seatsCache.set(screenId, map);
    return map;
  }

  for (const spec of specs) {
    const existing = await knex('bookings').select('id').where('id', spec.id).first();
    if (existing) continue;

    const showtime = await knex('showtimes')
      .select('id', 'screen_id', 'cinema_id')
      .where('id', spec.showtimeId)
      .first();
    if (!showtime) continue;

    const seatMap = await getSeatMap(showtime.screen_id);
    const resolvedSeats = spec.seats.map((seat) => ({
      ...seat,
      seatId: seatMap.get(seat.seatCode),
    }));
    if (resolvedSeats.some((s) => !s.seatId)) continue;

    if (spec.status === 'confirmed' || spec.status === 'pending_payment') {
      const taken = await knex('booking_seats')
        .select('seat_id')
        .where('showtime_id', spec.showtimeId)
        .whereIn('status', ['pending_payment', 'confirmed'])
        .whereIn(
          'seat_id',
          resolvedSeats.map((s) => s.seatId),
        )
        .first();
      if (taken) continue;
    }

    await knex.transaction(async (trx) => {
      const inserted = await trx('bookings')
        .insert({
          id: spec.id,
          booking_code: spec.bookingCode,
          showtime_id: spec.showtimeId,
          cinema_id: showtime.cinema_id,
          user_id: spec.userId,
          customer_name: spec.customerName,
          customer_email: spec.customerEmail,
          customer_phone: spec.customerPhone,
          guest_manage_token_hash: spec.guestManageTokenHash,
          status: spec.status,
          seats_total_vnd: spec.seatsTotalVnd,
          concessions_total_vnd: spec.concessionsTotalVnd,
          total_amount_vnd: spec.totalAmountVnd,
          payment_transaction_id: spec.paymentTransactionId,
          payment_expires_at: spec.paymentExpiresAt,
          confirmed_at: spec.confirmedAt,
          cancelled_at: spec.cancelledAt,
          cancellation_reason: spec.cancellationReason,
          created_at: spec.createdAt,
          updated_at: spec.updatedAt,
        })
        .onConflict()
        .ignore()
        .returning('id');

      if (inserted.length === 0) {
        return;
      }

      await trx('booking_seats').insert(
        resolvedSeats.map((seat) => ({
          booking_id: spec.id,
          showtime_id: spec.showtimeId,
          seat_id: seat.seatId,
          seat_code_snapshot: seat.seatCode,
          seat_type_snapshot: seat.seatType,
          unit_price_vnd: seat.unitPriceVnd,
          status: spec.status,
          ticket_qr_code: seat.ticketQrCode,
          checked_in_at: seat.checkedInAt,
          checked_in_by: seat.checkedInBy,
          created_at: spec.createdAt,
        })),
      );

      if (spec.concessions.length > 0) {
        await trx('booking_concessions').insert(
          spec.concessions.map((item) => ({
            booking_id: spec.id,
            concession_item_id: item.concessionItemId,
            item_name_snapshot: item.itemNameSnapshot,
            quantity: item.quantity,
            unit_price_vnd: item.unitPriceVnd,
            line_total_vnd: item.lineTotalVnd,
          })),
        );
      }
    });
  }
}
