import { SEED_IDS } from '../seed-ids.js';

/**
 * Build deterministic baseline pricing rules matrix (Option A).
 * Global defaults (cinema_id = null) across format x seat_type x day_type.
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

  return rules;
}

/**
 * Seed pricing rules matrix, Vietnamese holidays, and concession combos (idempotent).
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  await knex('pricing_rules').insert(buildBaselinePricingRules()).onConflict('id').ignore();

  await knex('holidays')
    .insert([
      { holiday_date: '2026-01-01', name: 'Tết Dương lịch' },
      { holiday_date: '2026-04-30', name: 'Ngày Giải phóng miền Nam' },
      { holiday_date: '2026-05-01', name: 'Ngày Quốc tế Lao động' },
      { holiday_date: '2026-09-02', name: 'Ngày Quốc khánh' },
      { holiday_date: '2026-12-25', name: 'Lễ Giáng sinh' },
    ])
    .onConflict('holiday_date')
    .ignore();

  await knex('concession_items')
    .insert([
      {
        id: SEED_IDS.concessions.comboSolo,
        cinema_id: null,
        name: 'Combo Solo (1 Bắp Ngọt + 1 Nước Lớn)',
        description: '1 bắp rang bơ vị ngọt cỡ vừa và 1 nước ngọt cỡ lớn.',
        image_url: '/images/concessions/combo-solo.webp',
        price_vnd: 89000,
        is_active: true,
      },
      {
        id: SEED_IDS.concessions.comboCouple,
        cinema_id: null,
        name: 'Combo Đôi (1 Bắp Lớn + 2 Nước Lớn)',
        description: '1 bắp rang bơ cỡ lớn (ngọt/phô mai/caramel) và 2 nước ngọt cỡ lớn.',
        image_url: '/images/concessions/combo-couple.webp',
        price_vnd: 129000,
        is_active: true,
      },
      {
        id: SEED_IDS.concessions.largePopcorn,
        cinema_id: null,
        name: 'Bắp Phô Mai Cỡ Lớn',
        description: 'Bắp rang bơ vị phô mai thơm béo cỡ lớn.',
        image_url: '/images/concessions/large-popcorn.webp',
        price_vnd: 65000,
        is_active: true,
      },
    ])
    .onConflict('id')
    .ignore();
}
