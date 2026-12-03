import { SEED_IDS } from '../seed-ids.js';

export const SEAT_GRID_COLS = 13;
export const AISLE_COL = 6;

/**
 * Generate a realistic screen seat grid with a vertical aisle and standard/vip/couple rows.
 * Rows A-C: standard, D-G: vip, H: couple.
 * Column index 6 is left empty as an aisle -> 6 seats left (0..5) + 6 seats right (7..12),
 * ensuring every couple pair (H1-H2, H3-H4, H5-H6 | aisle | H7-H8, H9-H10, H11-H12) is strictly adjacent.
 * @param {string} screenId
 */
export function buildSeatGrid(screenId) {
  const rows = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const seats = [];

  rows.forEach((rowLabel, gridRow) => {
    const isCoupleRow = rowLabel === 'H';
    const isVipRow = gridRow >= 3 && gridRow <= 6;
    const seatType = isCoupleRow ? 'couple' : isVipRow ? 'vip' : 'standard';

    let seatNumber = 1;
    for (let gridCol = 0; gridCol < SEAT_GRID_COLS; gridCol += 1) {
      if (gridCol === AISLE_COL) continue;

      const pairIndex = Math.ceil(seatNumber / 2);
      seats.push({
        screen_id: screenId,
        row_label: rowLabel,
        seat_number: seatNumber,
        seat_code: `${rowLabel}${seatNumber}`,
        grid_row: gridRow,
        grid_col: gridCol,
        seat_type: seatType,
        pair_group_code: isCoupleRow ? `${rowLabel}-P${pairIndex}` : null,
        is_active: true,
      });
      seatNumber += 1;
    }
  });

  return seats;
}

/**
 * Seed cinemas, screens, and seat layouts (idempotent).
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  await knex('cinemas')
    .insert([
      {
        id: SEED_IDS.cinemas.hcmDongKhoi,
        name: 'CineStar Vincom Đồng Khởi',
        slug: 'cinestar-vincom-dong-khoi',
        address: '72 Lê Thánh Tôn, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
        city: 'TP. Hồ Chí Minh',
        phone: '02838221234',
        is_active: true,
      },
      {
        id: SEED_IDS.cinemas.hnBaTrieu,
        name: 'CineStar Vincom Bà Triệu',
        slug: 'cinestar-vincom-ba-trieu',
        address: '191 Bà Triệu, Phường Lê Đại Hành, Quận Hai Bà Trưng, Hà Nội',
        city: 'Hà Nội',
        phone: '02439741234',
        is_active: true,
      },
    ])
    .onConflict('id')
    .ignore();

  await knex('screens')
    .insert([
      {
        id: SEED_IDS.screens.hcmRoom1,
        cinema_id: SEED_IDS.cinemas.hcmDongKhoi,
        name: 'Phòng 01',
        supported_formats: ['2D', '3D'],
        row_count: 8,
        col_count: SEAT_GRID_COLS,
        is_active: true,
      },
      {
        id: SEED_IDS.screens.hcmImax,
        cinema_id: SEED_IDS.cinemas.hcmDongKhoi,
        name: 'Phòng IMAX',
        supported_formats: ['2D', 'IMAX'],
        row_count: 8,
        col_count: SEAT_GRID_COLS,
        is_active: true,
      },
      {
        id: SEED_IDS.screens.hnRoom1,
        cinema_id: SEED_IDS.cinemas.hnBaTrieu,
        name: 'Phòng 01',
        supported_formats: ['2D', '3D'],
        row_count: 8,
        col_count: SEAT_GRID_COLS,
        is_active: true,
      },
      {
        id: SEED_IDS.screens.hnImax,
        cinema_id: SEED_IDS.cinemas.hnBaTrieu,
        name: 'Phòng IMAX',
        supported_formats: ['2D', 'IMAX'],
        row_count: 8,
        col_count: SEAT_GRID_COLS,
        is_active: true,
      },
    ])
    .onConflict('id')
    .ignore();

  const screenIds = Object.values(SEED_IDS.screens);
  for (const screenId of screenIds) {
    const seats = buildSeatGrid(screenId);
    await knex('seats').insert(seats).onConflict(['screen_id', 'seat_code']).ignore();
  }
}
