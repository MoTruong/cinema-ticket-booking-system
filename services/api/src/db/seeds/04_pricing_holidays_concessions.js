import { SEED_IDS } from '../seed-ids.js';

/**
 * Build deterministic baseline pricing rules matrix (Option A), late-night 2D standard promos,
 * and cinema-specific promos scoped ONLY to the 3 new cinemas (quan7, goVap, binhThanh)
 * so existing integration tests on langDaiHoc & benThanh remain exact.
 * Note: `couple` price_vnd is priced PER SEAT SLOT (a couple pair = 2 adjacent seats sharing pair_group_code).
 */
export function buildBaselinePricingRules() {
  const formatBase = { '2D': 75000, '3D': 105000, IMAX: 155000 };
  const seatSurcharge = { standard: 0, vip: 20000, couple: 30000 };
  const daySurcharge = { weekday: 0, weekend: 15000, holiday: 25000 };

  const rules = [];
  let seq = 1;

  for (const [format, base] of Object.entries(formatBase)) {
    for (const [seatType, seatAdd] of Object.entries(seatSurcharge)) {
      for (const [dayType, dayAdd] of Object.entries(daySurcharge)) {
        const suffix = String(seq).padStart(2, '0');
        const seatLabel =
          seatType === 'couple' ? 'COUPLE (mỗi ghế trong cặp)' : seatType.toUpperCase();
        rules.push({
          id: `88888888-8888-4888-8888-8888888888${suffix}`,
          name: `Giá chuẩn ${format} - ${seatLabel} (${dayType})`,
          cinema_id: null,
          format,
          seat_type: seatType,
          day_type: dayType,
          time_slot: 'all_day',
          price_vnd: base + seatAdd + dayAdd,
          effective_from: '2026-01-01',
          effective_to: null,
          priority: dayType === 'holiday' ? 30 : dayType === 'weekend' ? 20 : 10,
          is_active: true,
        });
        seq += 1;
      }
    }
  }

  // Promotional late-night 2D standard pricing (does not affect morning/afternoon/evening or VIP/couple rates)
  rules.push(
    {
      id: '88888888-8888-4888-8888-888888888828',
      name: 'Ưu đãi Suất Khuya 2D - STANDARD (weekday)',
      cinema_id: null,
      format: '2D',
      seat_type: 'standard',
      day_type: 'weekday',
      time_slot: 'late_night',
      price_vnd: 65000,
      effective_from: '2026-01-01',
      effective_to: null,
      priority: 15,
      is_active: true,
    },
    {
      id: '88888888-8888-4888-8888-888888888829',
      name: 'Ưu đãi Suất Khuya 2D - STANDARD (weekend)',
      cinema_id: null,
      format: '2D',
      seat_type: 'standard',
      day_type: 'weekend',
      time_slot: 'late_night',
      price_vnd: 75000,
      effective_from: '2026-01-01',
      effective_to: null,
      priority: 25,
      is_active: true,
    },
    // Cinema-specific promos scoped only to new demo cinemas
    {
      id: '88888888-8888-4888-8888-888888888830',
      name: 'Ưu đãi Buổi Sáng AURA Quận 7 - 2D STANDARD',
      cinema_id: SEED_IDS.cinemas.quan7,
      format: '2D',
      seat_type: 'standard',
      day_type: 'weekday',
      time_slot: 'morning',
      price_vnd: 65000,
      effective_from: '2026-01-01',
      effective_to: null,
      priority: 40,
      is_active: true,
    },
    {
      id: '88888888-8888-4888-8888-888888888831',
      name: 'Ưu đãi Buổi Trưa AURA Gò Vấp - 2D STANDARD',
      cinema_id: SEED_IDS.cinemas.goVap,
      format: '2D',
      seat_type: 'standard',
      day_type: 'weekday',
      time_slot: 'afternoon',
      price_vnd: 70000,
      effective_from: '2026-01-01',
      effective_to: null,
      priority: 40,
      is_active: true,
    },
    {
      id: '88888888-8888-4888-8888-888888888832',
      name: 'Ưu đãi Buổi Sáng AURA Gò Vấp - 2D STANDARD',
      cinema_id: SEED_IDS.cinemas.goVap,
      format: '2D',
      seat_type: 'standard',
      day_type: 'weekday',
      time_slot: 'morning',
      price_vnd: 65000,
      effective_from: '2026-01-01',
      effective_to: null,
      priority: 40,
      is_active: true,
    },
    {
      id: '88888888-8888-4888-8888-888888888833',
      name: 'Ưu đãi Buổi Sáng AURA Bình Thạnh - 2D STANDARD',
      cinema_id: SEED_IDS.cinemas.binhThanh,
      format: '2D',
      seat_type: 'standard',
      day_type: 'weekday',
      time_slot: 'morning',
      price_vnd: 68000,
      effective_from: '2026-01-01',
      effective_to: null,
      priority: 40,
      is_active: true,
    },
  );

  return rules;
}

export const DEMO_CONCESSIONS = [
  {
    id: SEED_IDS.concessions.comboSolo,
    cinema_id: null,
    name: 'AURA Solo',
    description: '1 bắp bơ M · 1 nước L',
    image_url: '/snacks/aura-solo.webp',
    price_vnd: 95000,
    is_active: true,
  },
  {
    id: SEED_IDS.concessions.comboCouple,
    cinema_id: null,
    name: 'AURA Duo',
    description: '1 bắp bơ L · 2 nước M',
    image_url: '/snacks/aura-duo.webp',
    price_vnd: 155000,
    is_active: true,
  },
  {
    id: SEED_IDS.concessions.largePopcorn,
    cinema_id: null,
    name: 'Solo Phô Mai',
    description: '1 bắp phô mai M · 1 nước L',
    image_url: '/snacks/solo-phomai.webp',
    price_vnd: 110000,
    is_active: true,
  },
  {
    id: SEED_IDS.concessions.soloCaramel,
    cinema_id: null,
    name: 'Solo Caramel',
    description: '1 bắp caramel M · 1 nước L',
    image_url: '/snacks/solo-caramel.webp',
    price_vnd: 105000,
    is_active: true,
  },
  {
    id: SEED_IDS.concessions.duoPhoMai,
    cinema_id: null,
    name: 'Duo Phô Mai',
    description: '1 bắp phô mai L · 2 nước M',
    image_url: '/snacks/duo-phomai.webp',
    price_vnd: 170000,
    is_active: true,
  },
  {
    id: SEED_IDS.concessions.duoCaramel,
    cinema_id: null,
    name: 'Duo Caramel',
    description: '1 bắp caramel L · 2 nước M',
    image_url: '/snacks/duo-caramel.webp',
    price_vnd: 175000,
    is_active: true,
  },
  {
    id: SEED_IDS.concessions.duoMix,
    cinema_id: null,
    name: 'Duo Mix',
    description: '1 bắp mix L · 2 nước M',
    image_url: '/snacks/duo-mix.webp',
    price_vnd: 185000,
    is_active: true,
  },
  {
    id: SEED_IDS.concessions.auraFriends,
    cinema_id: null,
    name: 'AURA Friends',
    description: '2 bắp bơ L · 4 nước M',
    image_url: '/snacks/aura-friends.webp',
    price_vnd: 310000,
    is_active: true,
  },
  {
    id: SEED_IDS.concessions.friendsMix,
    cinema_id: null,
    name: 'Friends Mix',
    description: '2 bắp mix L · 4 nước M',
    image_url: '/snacks/friends-mix.webp',
    price_vnd: 350000,
    is_active: true,
  },
  {
    id: SEED_IDS.concessions.auraParty,
    cinema_id: null,
    name: 'AURA Party',
    description: '3 bắp bơ L · 6 nước M',
    image_url: '/snacks/aura-party.webp',
    price_vnd: 460000,
    is_active: true,
  },
  {
    id: SEED_IDS.concessions.comboGiaDinh,
    cinema_id: null,
    name: 'Combo Gia Đình AURA',
    description: '2 bắp lớn · 3 nước ngọt · 1 khoai tây chiên',
    image_url: '/snacks/combo-gia-dinh.webp',
    price_vnd: 265000,
    is_active: true,
  },
  {
    id: SEED_IDS.concessions.comboGaRan,
    cinema_id: null,
    name: 'Combo Gà Rán Giòn',
    description: '1 phần gà rán giòn kèm sốt · 1 nước L',
    image_url: '/snacks/combo-ga-ran.webp',
    price_vnd: 79000,
    is_active: true,
  },
  {
    id: SEED_IDS.concessions.comboTraDao,
    cinema_id: null,
    name: 'Trà Đào Cam Sả & Bắp M',
    description: '1 trà đào cam sả mát lạnh · 1 bắp ngọt M',
    image_url: '/snacks/combo-tra-dao.webp',
    price_vnd: 89000,
    is_active: true,
  },
  {
    id: SEED_IDS.concessions.comboVipLounge,
    cinema_id: SEED_IDS.cinemas.quan7,
    name: 'AURA VIP Lounge Box',
    description: '1 bắp caramel gourmet · 2 nước trái cây · 1 nachos phô mai (riêng Quận 7)',
    image_url: '/snacks/combo-vip-lounge.webp',
    price_vnd: 295000,
    is_active: true,
  },
];

/**
 * Seed pricing rules matrix, Vietnamese holidays, and AURA concession combos (idempotent).
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  await knex('pricing_rules')
    .insert(buildBaselinePricingRules())
    .onConflict('id')
    .merge([
      'name',
      'cinema_id',
      'format',
      'seat_type',
      'day_type',
      'time_slot',
      'price_vnd',
      'effective_from',
      'effective_to',
      'priority',
      'is_active',
    ]);

  await knex('holidays')
    .insert([
      { holiday_date: '2026-01-01', name: 'Tết Dương lịch 2026' },
      { holiday_date: '2026-02-17', name: 'Mùng 1 Tết Nguyên Đán 2026' },
      { holiday_date: '2026-02-18', name: 'Mùng 2 Tết Nguyên Đán 2026' },
      { holiday_date: '2026-02-19', name: 'Mùng 3 Tết Nguyên Đán 2026' },
      { holiday_date: '2026-04-26', name: 'Giỗ Tổ Hùng Vương 2026' },
      { holiday_date: '2026-04-30', name: 'Ngày Giải phóng miền Nam 2026' },
      { holiday_date: '2026-05-01', name: 'Ngày Quốc tế Lao động 2026' },
      { holiday_date: '2026-09-02', name: 'Ngày Quốc khánh 2026' },
      { holiday_date: '2026-12-25', name: 'Lễ Giáng sinh 2026' },
      { holiday_date: '2027-01-01', name: 'Tết Dương lịch 2027' },
      { holiday_date: '2027-02-06', name: 'Mùng 1 Tết Nguyên Đán 2027' },
      { holiday_date: '2027-02-07', name: 'Mùng 2 Tết Nguyên Đán 2027' },
      { holiday_date: '2027-02-08', name: 'Mùng 3 Tết Nguyên Đán 2027' },
      { holiday_date: '2027-04-16', name: 'Giỗ Tổ Hùng Vương 2027' },
      { holiday_date: '2027-04-30', name: 'Ngày Giải phóng miền Nam 2027' },
      { holiday_date: '2027-05-01', name: 'Ngày Quốc tế Lao động 2027' },
      { holiday_date: '2027-09-02', name: 'Ngày Quốc khánh 2027' },
      { holiday_date: '2027-12-25', name: 'Lễ Giáng sinh 2027' },
    ])
    .onConflict('holiday_date')
    .ignore();

  await knex('concession_items')
    .insert(DEMO_CONCESSIONS)
    .onConflict('id')
    .merge(['cinema_id', 'name', 'description', 'image_url', 'price_vnd', 'is_active']);
}
