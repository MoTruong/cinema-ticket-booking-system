import { describe, expect, it } from 'vitest';
import { initialBookingState, type BookingState, type SeatType } from '../contexts/booking-reducer';
import { summarizeOrder } from './order-summary';

const seat = (code: string, type: SeatType, unitPrice: number) => ({
  seatId: code,
  code,
  type,
  unitPrice,
});

const cart = (patch: Partial<BookingState>): BookingState => ({ ...initialBookingState, ...patch });

describe('summarizeOrder', () => {
  it('empty cart → every total is 0', () => {
    expect(summarizeOrder(initialBookingState)).toMatchObject({
      seatCodes: [],
      seatSummary: '',
      combos: [],
      ticketTotal: 0,
      comboTotal: 0,
      total: 0,
    });
  });

  it('groups seats VIP → thường → đôi with per-group amounts and sorted codes', () => {
    const o = summarizeOrder(
      cart({
        selectedSeats: [
          seat('G02-01', 'couple', 150000),
          seat('B04', 'standard', 75000),
          seat('D03', 'vip', 85000),
          seat('A01', 'standard', 75000),
        ],
      }),
    );
    expect(o.seatSummary).toBe('1 ghế VIP, 2 ghế thường, 1 ghế đôi');
    expect(o.seatGroups.map((g) => g.amount)).toEqual([85000, 150000, 150000]);
    expect(o.seatCodes).toEqual(['A01', 'B04', 'D03', 'G02-01']);
    expect(o.ticketTotal).toBe(385000);
  });

  it('combo line = price × quantity; total = tickets + combos', () => {
    const o = summarizeOrder(
      cart({
        selectedSeats: [seat('A01', 'standard', 75000)],
        selectedCombos: {
          'aura-solo': { comboId: 'aura-solo', name: 'AURA Solo', unitPrice: 95000, quantity: 2 },
        },
      }),
    );
    expect(o.combos.map((c) => [c.comboId, c.amount])).toEqual([['aura-solo', 190000]]);
    expect([o.comboTotal, o.total]).toEqual([190000, 265000]);
  });
});
