import { describe, expect, it } from 'vitest';
import { validateSeatSelection, type SeatLayoutNode } from './orphan-seat';

function makeRow(
  rowLabel: string,
  gridRow: number,
  cols: number[],
  opts: {
    seatType?: 'standard' | 'vip' | 'couple';
    occupiedCols?: number[];
    pairGroups?: Record<number, string>;
  } = {},
): SeatLayoutNode[] {
  const occupied = new Set(opts.occupiedCols ?? []);
  return cols.map((gridCol) => ({
    seatId: `${rowLabel}${gridCol}`,
    rowLabel,
    seatCode: `${rowLabel}${gridCol}`,
    gridRow,
    gridCol,
    seatType: opts.seatType ?? 'standard',
    pairGroupCode: opts.pairGroups?.[gridCol] ?? null,
    isOccupiedByOther: occupied.has(gridCol),
  }));
}

describe('validateSeatSelection', () => {
  const rowA = makeRow('A', 0, [1, 2, 3, 4, 5, 6]);

  it('returns null when no seats are selected', () => {
    expect(validateSeatSelection(rowA, [])).toBeNull();
  });

  it('allows contiguous edge selection without leaving a single gap', () => {
    expect(validateSeatSelection(rowA, ['A1', 'A2'])).toBeNull();
    expect(validateSeatSelection(rowA, ['A5', 'A6'])).toBeNull();
  });

  it('allows selecting with a gap of 2 or more open seats', () => {
    expect(validateSeatSelection(rowA, ['A3', 'A4'])).toBeNull();
  });

  it('rejects leaving a single orphan seat at the left edge', () => {
    const res = validateSeatSelection(rowA, ['A2', 'A3']);
    expect(res).toMatchObject({
      code: 'ORPHAN_SEAT_VIOLATION',
      orphanSeatCodes: ['A1'],
    });
  });

  it('rejects leaving a single orphan seat at the right edge', () => {
    const res = validateSeatSelection(rowA, ['A4', 'A5']);
    expect(res).toMatchObject({
      code: 'ORPHAN_SEAT_VIOLATION',
      orphanSeatCodes: ['A6'],
    });
  });

  it('rejects leaving a single orphan seat between selected and already occupied seats', () => {
    const rowWithOccupied = makeRow('B', 1, [1, 2, 3, 4, 5], { occupiedCols: [1] });
    const res = validateSeatSelection(rowWithOccupied, ['B3']);
    expect(res).toMatchObject({
      code: 'ORPHAN_SEAT_VIOLATION',
      orphanSeatCodes: ['B2'],
    });
  });

  it('treats aisle gaps as separate contiguous blocks', () => {
    const splitRow = makeRow('C', 2, [1, 2, 4, 5]);
    expect(validateSeatSelection(splitRow, ['C1', 'C2'])).toBeNull();
    expect(validateSeatSelection(splitRow, ['C4', 'C5'])).toBeNull();
  });

  it('rejects selecting only half of a couple pair', () => {
    const coupleRow = makeRow('H', 7, [1, 2, 3, 4], {
      seatType: 'couple',
      pairGroups: { 1: 'H1-2', 2: 'H1-2', 3: 'H3-4', 4: 'H3-4' },
    });
    const res = validateSeatSelection(coupleRow, ['H1']);
    expect(res).toMatchObject({
      code: 'INCOMPLETE_COUPLE_SEAT',
      orphanSeatCodes: ['H2'],
    });
  });

  it('allows selecting complete couple pairs', () => {
    const coupleRow = makeRow('H', 7, [1, 2, 3, 4], {
      seatType: 'couple',
      pairGroups: { 1: 'H1-2', 2: 'H1-2', 3: 'H3-4', 4: 'H3-4' },
    });
    expect(validateSeatSelection(coupleRow, ['H1', 'H2'])).toBeNull();
  });
});
