import type { SeatType } from '../contexts/booking-reducer';

export interface SeatLayoutNode {
  seatId: string;
  rowLabel: string;
  seatCode: string;
  gridRow: number;
  gridCol: number;
  seatType: SeatType;
  pairGroupCode: string | null;
  isOccupiedByOther: boolean;
}

export interface SeatSelectionViolation {
  code: 'INCOMPLETE_COUPLE_SEAT' | 'ORPHAN_SEAT_VIOLATION';
  message: string;
  orphanSeatCodes: string[];
}

function validateCoupleCompleteness(
  seats: readonly SeatLayoutNode[],
  selectedSet: ReadonlySet<string>,
): SeatSelectionViolation | null {
  const coupleGroups = new Map<string, SeatLayoutNode[]>();
  for (const seat of seats) {
    if (seat.pairGroupCode !== null) {
      const group = coupleGroups.get(seat.pairGroupCode) ?? [];
      group.push(seat);
      coupleGroups.set(seat.pairGroupCode, group);
    }
  }

  const missingCodes: string[] = [];
  for (const [, groupSeats] of coupleGroups) {
    const selectedInGroup = groupSeats.filter((seat) => selectedSet.has(seat.seatId));
    if (selectedInGroup.length === 0) continue;
    const missing = groupSeats.filter((seat) => !selectedSet.has(seat.seatId));
    for (const m of missing) missingCodes.push(m.seatCode);
  }

  if (missingCodes.length > 0) {
    return {
      code: 'INCOMPLETE_COUPLE_SEAT',
      message: `Ghế đôi phải được chọn đủ cặp (thiếu ${missingCodes.join(', ')})`,
      orphanSeatCodes: missingCodes,
    };
  }

  return null;
}

function splitContiguousBlocks(rowSeats: readonly SeatLayoutNode[]): SeatLayoutNode[][] {
  const sorted = [...rowSeats].sort((a, b) => a.gridCol - b.gridCol);
  const blocks: SeatLayoutNode[][] = [];

  for (const seat of sorted) {
    const currentBlock = blocks[blocks.length - 1];
    if (!currentBlock) {
      blocks.push([seat]);
      continue;
    }
    const prevSeat = currentBlock[currentBlock.length - 1]!;
    if (seat.gridCol - prevSeat.gridCol === 1) {
      currentBlock.push(seat);
    } else {
      blocks.push([seat]);
    }
  }

  return blocks;
}

/**
 * Pure frontend validator matching services/api/src/lib/orphan-seat.ts.
 * Ensures couple seats are selected in complete pairs and no single available seat
 * is left isolated next to a newly selected seat.
 */
export function validateSeatSelection(
  seats: readonly SeatLayoutNode[],
  selectedSeatIds: readonly string[],
): SeatSelectionViolation | null {
  const selectedSet = new Set(selectedSeatIds);
  if (selectedSet.size === 0) return null;

  const coupleViolation = validateCoupleCompleteness(seats, selectedSet);
  if (coupleViolation) return coupleViolation;

  const rowsMap = new Map<number, SeatLayoutNode[]>();
  for (const seat of seats) {
    const row = rowsMap.get(seat.gridRow) ?? [];
    row.push(seat);
    rowsMap.set(seat.gridRow, row);
  }

  const sortedRowKeys = [...rowsMap.keys()].sort((a, b) => a - b);
  const orphanedSeats: SeatLayoutNode[] = [];

  for (const rowKey of sortedRowKeys) {
    const blocks = splitContiguousBlocks(rowsMap.get(rowKey)!);
    for (const block of blocks) {
      if (!block.some((seat) => selectedSet.has(seat.seatId))) continue;

      const occupied = block.map((seat) => seat.isOccupiedByOther || selectedSet.has(seat.seatId));

      let idx = 0;
      while (idx < block.length) {
        if (occupied[idx]) {
          idx += 1;
          continue;
        }
        let endIdx = idx;
        while (endIdx + 1 < block.length && !occupied[endIdx + 1]) {
          endIdx += 1;
        }
        if (endIdx === idx) {
          const leftSelected = idx > 0 && selectedSet.has(block[idx - 1]!.seatId);
          const rightSelected = idx + 1 < block.length && selectedSet.has(block[idx + 1]!.seatId);
          if (leftSelected || rightSelected) {
            orphanedSeats.push(block[idx]!);
          }
        }
        idx = endIdx + 1;
      }
    }
  }

  if (orphanedSeats.length > 0) {
    const codes = orphanedSeats.map((s) => s.seatCode).join(', ');
    return {
      code: 'ORPHAN_SEAT_VIOLATION',
      message: `Không được để trống 1 ghế lẻ (${codes})`,
      orphanSeatCodes: orphanedSeats.map((s) => s.seatCode),
    };
  }

  return null;
}
