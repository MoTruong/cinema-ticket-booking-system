import type { SeatInput, SeatType } from '@ctbs/shared';

// shortcut: fixed 12 seats per row with the aisle after seat 6, because SeatMap splits rows at seatNumber 6;
// let admins pick the row width once SeatMap reads the aisle from gridCol.
export const SEATS_PER_ROW = 12;
export const AISLE_COL = 6;
export const SCREEN_COL_COUNT = SEATS_PER_ROW + 1;
export const ROW_LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const SEAT_TYPE_LABELS: Record<SeatType, string> = {
  standard: 'Thường',
  vip: 'VIP',
  couple: 'Đôi',
};

/** Same grid as the seed's buildSeatGrid: one row per entry, gridCol 6 left empty as the aisle. */
export function buildSeatLayout(rowTypes: SeatType[]): SeatInput[] {
  return rowTypes.flatMap((seatType, gridRow) => {
    const rowLabel = ROW_LABELS[gridRow]!;
    return Array.from({ length: SEATS_PER_ROW }, (_, i) => {
      const seatNumber = i + 1;
      return {
        rowLabel,
        seatNumber,
        seatCode: `${rowLabel}${seatNumber}`,
        gridRow,
        gridCol: i < AISLE_COL ? i : i + 1,
        seatType,
        pairGroupCode: seatType === 'couple' ? `${rowLabel}-P${Math.ceil(seatNumber / 2)}` : null,
        isActive: true,
      };
    });
  });
}

export function countSeatsByType(rowTypes: SeatType[]): Record<SeatType, number> {
  const counts: Record<SeatType, number> = { standard: 0, vip: 0, couple: 0 };
  for (const type of rowTypes) counts[type] += SEATS_PER_ROW;
  return counts;
}

export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Row types of a saved layout; a row's last seat wins, rows without seats count as standard. */
export function rowTypesFromSeats(
  seats: { gridRow: number; seatType: SeatType }[],
  rowCount: number,
): SeatType[] {
  const types: SeatType[] = Array.from({ length: rowCount }, () => 'standard');
  for (const s of seats) if (s.gridRow < rowCount) types[s.gridRow] = s.seatType;
  return types;
}
