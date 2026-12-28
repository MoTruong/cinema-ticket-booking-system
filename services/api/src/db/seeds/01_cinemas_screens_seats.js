import { SEED_IDS } from '../seed-ids.js';

export const SEAT_GRID_COLS = 13;
export const AISLE_COL = 6;

export const AURA_CINEMAS = [
  {
    id: SEED_IDS.cinemas.langDaiHoc,
    name: 'AURA Làng Đại Học',
    slug: 'lang-dai-hoc',
    address: 'Khu phố 6, Linh Trung, Thủ Đức',
    city: 'TP. Hồ Chí Minh',
    phone: '02837241001',
    is_active: true,
  },
  {
    id: SEED_IDS.cinemas.tanPhu,
    name: 'AURA Tân Phú',
    slug: 'tan-phu',
    address: '30 Tân Thắng, Tân Phú',
    city: 'TP. Hồ Chí Minh',
    phone: '02837241002',
    is_active: true,
  },
  {
    id: SEED_IDS.cinemas.benThanh,
    name: 'AURA Bến Thành',
    slug: 'ben-thanh',
    address: '26 Lê Lợi, Quận 1',
    city: 'TP. Hồ Chí Minh',
    phone: '02837241003',
    is_active: true,
  },
  {
    id: SEED_IDS.cinemas.binhChanh,
    name: 'AURA Bình Chánh',
    slug: 'binh-chanh',
    address: '1 Nguyễn Văn Linh, Bình Chánh',
    city: 'TP. Hồ Chí Minh',
    phone: '02837241004',
    is_active: true,
  },
  {
    id: SEED_IDS.cinemas.tanBinh,
    name: 'AURA Tân Bình',
    slug: 'tan-binh',
    address: '20 Cộng Hòa, Tân Bình',
    city: 'TP. Hồ Chí Minh',
    phone: '02837241005',
    is_active: true,
  },
  {
    id: SEED_IDS.cinemas.quan7,
    name: 'AURA Quận 7',
    slug: 'quan-7',
    address: '101 Tôn Dật Tiên, Phú Mỹ Hưng, Quận 7',
    city: 'TP. Hồ Chí Minh',
    phone: '02837241006',
    is_active: true,
  },
  {
    id: SEED_IDS.cinemas.goVap,
    name: 'AURA Gò Vấp',
    slug: 'go-vap',
    address: '242 Nguyễn Văn Lượng, Gò Vấp',
    city: 'TP. Hồ Chí Minh',
    phone: '02837241007',
    is_active: true,
  },
  {
    id: SEED_IDS.cinemas.binhThanh,
    name: 'AURA Bình Thạnh',
    slug: 'binh-thanh',
    address: '208 Nguyễn Hữu Cảnh, Bình Thạnh',
    city: 'TP. Hồ Chí Minh',
    phone: '02837241008',
    is_active: true,
  },
];

// Keep AURA Làng Đại Học at 2 screens to match public-catalog integration tests.
const SCREEN_BLUEPRINTS = [
  [SEED_IDS.screens.langDaiHocRoom1, SEED_IDS.cinemas.langDaiHoc, 'Phòng 01', ['2D', '3D']],
  [SEED_IDS.screens.langDaiHocImax, SEED_IDS.cinemas.langDaiHoc, 'Phòng IMAX', ['2D', 'IMAX']],
  [SEED_IDS.screens.tanPhuRoom1, SEED_IDS.cinemas.tanPhu, 'Phòng 01', ['2D', '3D']],
  [SEED_IDS.screens.tanPhuImax, SEED_IDS.cinemas.tanPhu, 'Phòng IMAX', ['2D', 'IMAX']],
  [SEED_IDS.screens.tanPhuRoom2, SEED_IDS.cinemas.tanPhu, 'Phòng 02', ['2D', '3D']],
  [SEED_IDS.screens.benThanhRoom1, SEED_IDS.cinemas.benThanh, 'Phòng 01', ['2D', '3D']],
  [SEED_IDS.screens.benThanhImax, SEED_IDS.cinemas.benThanh, 'Phòng IMAX', ['2D', 'IMAX']],
  [SEED_IDS.screens.benThanhRoom2, SEED_IDS.cinemas.benThanh, 'Phòng 02', ['2D', '3D']],
  [SEED_IDS.screens.binhChanhRoom1, SEED_IDS.cinemas.binhChanh, 'Phòng 01', ['2D', '3D']],
  [SEED_IDS.screens.binhChanhImax, SEED_IDS.cinemas.binhChanh, 'Phòng IMAX', ['2D', 'IMAX']],
  [SEED_IDS.screens.binhChanhRoom2, SEED_IDS.cinemas.binhChanh, 'Phòng 02', ['2D']],
  [SEED_IDS.screens.tanBinhRoom1, SEED_IDS.cinemas.tanBinh, 'Phòng 01', ['2D', '3D']],
  [SEED_IDS.screens.tanBinhImax, SEED_IDS.cinemas.tanBinh, 'Phòng IMAX', ['2D', 'IMAX']],
  [SEED_IDS.screens.tanBinhRoom2, SEED_IDS.cinemas.tanBinh, 'Phòng 02', ['2D', '3D']],
  [SEED_IDS.screens.quan7Room1, SEED_IDS.cinemas.quan7, 'Phòng 01', ['2D', '3D']],
  [SEED_IDS.screens.quan7Imax, SEED_IDS.cinemas.quan7, 'Phòng IMAX', ['2D', 'IMAX']],
  [SEED_IDS.screens.goVapRoom1, SEED_IDS.cinemas.goVap, 'Phòng 01', ['2D', '3D']],
  [SEED_IDS.screens.goVapImax, SEED_IDS.cinemas.goVap, 'Phòng IMAX', ['2D', 'IMAX']],
  [SEED_IDS.screens.binhThanhRoom1, SEED_IDS.cinemas.binhThanh, 'Phòng 01', ['2D', '3D']],
  [SEED_IDS.screens.binhThanhImax, SEED_IDS.cinemas.binhThanh, 'Phòng IMAX', ['2D', 'IMAX']],
];

export const AURA_SCREENS = SCREEN_BLUEPRINTS.map(([id, cinema_id, name, supported_formats]) => ({
  id,
  cinema_id,
  name,
  supported_formats,
  row_count: 8,
  col_count: SEAT_GRID_COLS,
  is_active: true,
}));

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
    .insert(AURA_CINEMAS)
    .onConflict('id')
    .merge(['name', 'slug', 'address', 'city', 'phone', 'is_active']);

  await knex('screens')
    .insert(AURA_SCREENS)
    .onConflict('id')
    .merge(['cinema_id', 'name', 'supported_formats', 'row_count', 'col_count', 'is_active']);

  const screenIds = Object.values(SEED_IDS.screens);
  for (const screenId of screenIds) {
    const seats = buildSeatGrid(screenId);
    await knex('seats').insert(seats).onConflict(['screen_id', 'seat_code']).ignore();
  }
}
