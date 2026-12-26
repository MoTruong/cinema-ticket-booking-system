import { describe, expect, it } from 'vitest';
import { ReplaceScreenSeatsRequestSchema } from '@ctbs/shared';
import {
  AISLE_COL,
  buildSeatLayout,
  countSeatsByType,
  rowTypesFromSeats,
  slugify,
} from './seat-layout';

describe('buildSeatLayout', () => {
  const rows = ['standard', 'vip', 'couple'] as const;
  const seats = buildSeatLayout([...rows]);

  it('passes the shared schema: unique seat codes and grid cells', () => {
    expect(ReplaceScreenSeatsRequestSchema.safeParse({ seats }).success).toBe(true);
    expect(seats).toHaveLength(36);
  });

  it('leaves the aisle column empty so seats 1-6 and 7-12 sit on each side', () => {
    expect(seats.some((s) => s.gridCol === AISLE_COL)).toBe(false);
    expect(seats.find((s) => s.seatCode === 'A6')?.gridCol).toBe(5);
    expect(seats.find((s) => s.seatCode === 'A7')?.gridCol).toBe(7);
  });

  it('pairs couple seats two by two, adjacent on the same row, never across the aisle', () => {
    const couples = seats.filter((s) => s.seatType === 'couple');
    const groups = new Map<string, typeof couples>();
    for (const s of couples)
      groups.set(s.pairGroupCode!, [...(groups.get(s.pairGroupCode!) ?? []), s]);
    expect(groups.size).toBe(6);
    for (const pair of groups.values()) {
      expect(pair).toHaveLength(2);
      expect(Math.abs(pair[0]!.gridCol - pair[1]!.gridCol)).toBe(1);
    }
    expect(
      seats.filter((s) => s.seatType !== 'couple').every((s) => s.pairGroupCode === null),
    ).toBe(true);
  });

  it('counts capacity per seat type', () => {
    expect(countSeatsByType([...rows, 'vip'])).toEqual({ standard: 12, vip: 24, couple: 12 });
  });
});

describe('rowTypesFromSeats', () => {
  it('reads back the row types a layout was built from, padding missing rows', () => {
    const rows = ['standard', 'vip', 'couple'] as const;
    expect(rowTypesFromSeats(buildSeatLayout([...rows]), 4)).toEqual([...rows, 'standard']);
  });
});

describe('slugify', () => {
  it('strips Vietnamese marks and joins words with hyphens', () => {
    expect(slugify('  Aura Đồng Khởi - Quận 1 ')).toBe('aura-dong-khoi-quan-1');
  });
});
