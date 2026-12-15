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

  it('single seat type (standard only) omits unused groups', () => {
    const o = summarizeOrder(
      cart({
        selectedSeats: [seat('C05', 'standard', 70000)],
      }),
    );
    expect(o.seatGroups).toHaveLength(1);
    expect(o.seatGroups[0]).toMatchObject({
      type: 'standard',
      noun: 'thường',
      count: 1,
      amount: 70000,
    });
    expect(o.seatSummary).toBe('1 ghế thường');
    expect(o.total).toBe(70000);
  });

  it('VIP and couple seats without standard seats', () => {
    const o = summarizeOrder(
      cart({
        selectedSeats: [seat('H01-02', 'couple', 160000), seat('E04', 'vip', 95000)],
      }),
    );
    expect(o.seatSummary).toBe('1 ghế VIP, 1 ghế đôi');
    expect(o.ticketTotal).toBe(255000);
    expect(o.total).toBe(255000);
  });

  it('combos only (no seats) keeps ticketTotal = 0 and seatSummary empty', () => {
    const o = summarizeOrder(
      cart({
        selectedCombos: {
          'aura-duo': { comboId: 'aura-duo', name: 'AURA Duo', unitPrice: 120000, quantity: 1 },
        },
      }),
    );
    expect(o.seatSummary).toBe('');
    expect(o.ticketTotal).toBe(0);
    expect(o.comboTotal).toBe(120000);
    expect(o.total).toBe(120000);
  });

  it('multiple combos sum comboTotal accurately', () => {
    const o = summarizeOrder(
      cart({
        selectedCombos: {
          c1: { comboId: 'c1', name: 'Combo 1', unitPrice: 50000, quantity: 2 },
          c2: { comboId: 'c2', name: 'Combo 2', unitPrice: 80000, quantity: 3 },
        },
      }),
    );
    expect(o.combos).toHaveLength(2);
    expect(o.comboTotal).toBe(340000);
    expect(o.total).toBe(340000);
  });

  it('does not mutate original selectedSeats array order when sorting seatCodes', () => {
    const seats = [seat('D02', 'vip', 90000), seat('A01', 'standard', 70000)];
    const o = summarizeOrder(cart({ selectedSeats: seats }));
    expect(o.seatCodes).toEqual(['A01', 'D02']);
    expect(seats.map((s) => s.code)).toEqual(['D02', 'A01']);
  });
});
