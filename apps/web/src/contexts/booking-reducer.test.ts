import { describe, expect, it } from 'vitest';
import {
  bookingReducer,
  initialBookingState,
  MAX_SELECTED_SEATS,
  selectSubtotal,
  type BookingState,
  type SelectedSeat,
} from './booking-reducer';

const seat = (
  n: number,
  type: SelectedSeat['type'] = 'standard',
  unitPrice = 55000,
): SelectedSeat => ({
  seatId: `seat-${n}`,
  code: `A${n}`,
  type,
  unitPrice,
});

const combo = { comboId: 'c1', name: 'Combo Solo', unitPrice: 95000, quantity: 2 };

const started = bookingReducer(initialBookingState, { type: 'INIT_SHOWTIME', showtimeId: 's1' });

describe('bookingReducer', () => {
  it('INIT_SHOWTIME sets the showtime on a fresh cart', () => {
    expect(started).toEqual({ ...initialBookingState, showtimeId: 's1' });
  });

  it('INIT_SHOWTIME keeps the cart for the same showtime', () => {
    const withSeat = bookingReducer(started, { type: 'TOGGLE_SEAT', seat: seat(1) });
    expect(bookingReducer(withSeat, { type: 'INIT_SHOWTIME', showtimeId: 's1' })).toBe(withSeat);
  });

  it('INIT_SHOWTIME resets the cart when the showtime changes', () => {
    let state = bookingReducer(started, { type: 'TOGGLE_SEAT', seat: seat(1) });
    state = bookingReducer(state, {
      type: 'SEATS_HELD',
      holdId: 'h1',
      holdExpiresAt: '2026-12-20T12:40:00Z',
    });
    state = bookingReducer(state, { type: 'SET_COMBO_QUANTITY', combo });
    expect(bookingReducer(state, { type: 'INIT_SHOWTIME', showtimeId: 's2' })).toEqual({
      ...initialBookingState,
      showtimeId: 's2',
    });
  });

  it('TOGGLE_SEAT adds then removes a seat', () => {
    const added = bookingReducer(started, { type: 'TOGGLE_SEAT', seat: seat(1) });
    expect(added.selectedSeats).toEqual([seat(1)]);
    const removed = bookingReducer(added, { type: 'TOGGLE_SEAT', seat: seat(1) });
    expect(removed.selectedSeats).toEqual([]);
  });

  it(`TOGGLE_SEAT ignores new seats past ${MAX_SELECTED_SEATS}`, () => {
    let state = started;
    for (let i = 1; i <= MAX_SELECTED_SEATS; i++) {
      state = bookingReducer(state, { type: 'TOGGLE_SEAT', seat: seat(i) });
    }
    expect(bookingReducer(state, { type: 'TOGGLE_SEAT', seat: seat(99) })).toBe(state);
    // deselecting still works at the limit
    const fewer = bookingReducer(state, { type: 'TOGGLE_SEAT', seat: seat(1) });
    expect(fewer.selectedSeats).toHaveLength(MAX_SELECTED_SEATS - 1);
  });

  it('SEATS_HELD stores the hold id and server expiry', () => {
    const state = bookingReducer(started, {
      type: 'SEATS_HELD',
      holdId: 'h1',
      holdExpiresAt: '2026-12-20T12:40:00Z',
    });
    expect(state.holdId).toBe('h1');
    expect(state.holdExpiresAt).toBe('2026-12-20T12:40:00Z');
  });

  it('SYNC_SEAT_CONFLICT removes seats taken by someone else', () => {
    let state = bookingReducer(started, { type: 'TOGGLE_SEAT', seat: seat(1) });
    state = bookingReducer(state, { type: 'TOGGLE_SEAT', seat: seat(2) });
    const synced = bookingReducer(state, {
      type: 'SYNC_SEAT_CONFLICT',
      takenSeatIds: ['seat-1', 'x'],
    });
    expect(synced.selectedSeats).toEqual([seat(2)]);
    expect(bookingReducer(synced, { type: 'SYNC_SEAT_CONFLICT', takenSeatIds: ['x'] })).toBe(
      synced,
    );
  });

  it('SET_COMBO_QUANTITY sets, updates and removes at 0 or below', () => {
    let state = bookingReducer(started, { type: 'SET_COMBO_QUANTITY', combo });
    expect(state.selectedCombos.c1?.quantity).toBe(2);
    state = bookingReducer(state, { type: 'SET_COMBO_QUANTITY', combo: { ...combo, quantity: 3 } });
    expect(state.selectedCombos.c1?.quantity).toBe(3);
    state = bookingReducer(state, { type: 'SET_COMBO_QUANTITY', combo: { ...combo, quantity: 0 } });
    expect(state.selectedCombos).toEqual({});
    state = bookingReducer(state, {
      type: 'SET_COMBO_QUANTITY',
      combo: { ...combo, quantity: -1 },
    });
    expect(state.selectedCombos).toEqual({});
  });

  it('SET_COMBO_QUANTITY floors fractional quantities', () => {
    let state = bookingReducer(started, {
      type: 'SET_COMBO_QUANTITY',
      combo: { ...combo, quantity: 2.7 },
    });
    expect(state.selectedCombos.c1?.quantity).toBe(2);
    state = bookingReducer(state, {
      type: 'SET_COMBO_QUANTITY',
      combo: { ...combo, quantity: 0.5 },
    });
    expect(state.selectedCombos).toEqual({});
  });

  it('SET_COMBO_QUANTITY removing one combo keeps the others', () => {
    const popcorn = { comboId: 'c2', name: 'Bắp rang', unitPrice: 45000, quantity: 1 };
    let state = bookingReducer(started, { type: 'SET_COMBO_QUANTITY', combo });
    state = bookingReducer(state, { type: 'SET_COMBO_QUANTITY', combo: popcorn });
    state = bookingReducer(state, { type: 'SET_COMBO_QUANTITY', combo: { ...combo, quantity: 0 } });
    expect(state.selectedCombos).toEqual({ c2: popcorn });
  });

  it('TOGGLE_SEAT keeps seats in the order they were picked', () => {
    let state = bookingReducer(started, { type: 'TOGGLE_SEAT', seat: seat(3) });
    state = bookingReducer(state, { type: 'TOGGLE_SEAT', seat: seat(1) });
    state = bookingReducer(state, { type: 'TOGGLE_SEAT', seat: seat(2) });
    expect(state.selectedSeats.map((s) => s.code)).toEqual(['A3', 'A1', 'A2']);
  });

  it('SET_GUEST_CONTACT stores the contact', () => {
    const contact = { fullName: 'Nguyễn Văn A', email: 'a@example.com', phone: '0901234567' };
    expect(bookingReducer(started, { type: 'SET_GUEST_CONTACT', contact }).guestContact).toEqual(
      contact,
    );
  });

  it('SET_PENDING_BOOKING stores pending checkout info', () => {
    const pendingBooking = {
      bookingCode: 'CNM-TEST123',
      paymentUrl: 'https://pay.local/checkout',
      paymentCheckoutToken: 'tok-123',
      guestManageToken: 'guest-tok',
    };
    expect(
      bookingReducer(started, { type: 'SET_PENDING_BOOKING', pendingBooking }).pendingBooking,
    ).toEqual(pendingBooking);
  });

  it('RESET_BOOKING clears everything', () => {
    const state = bookingReducer(started, { type: 'TOGGLE_SEAT', seat: seat(1) });
    expect(bookingReducer(state, { type: 'RESET_BOOKING' })).toEqual(initialBookingState);
  });

  it('never mutates the previous state', () => {
    let state = bookingReducer(started, { type: 'TOGGLE_SEAT', seat: seat(1) });
    state = bookingReducer(state, { type: 'SET_COMBO_QUANTITY', combo });
    const snapshot: BookingState = structuredClone(state);
    bookingReducer(state, { type: 'TOGGLE_SEAT', seat: seat(2) });
    bookingReducer(state, { type: 'TOGGLE_SEAT', seat: seat(1) });
    bookingReducer(state, { type: 'SYNC_SEAT_CONFLICT', takenSeatIds: ['seat-1'] });
    bookingReducer(state, { type: 'SET_COMBO_QUANTITY', combo: { ...combo, quantity: 0 } });
    bookingReducer(state, { type: 'SEATS_HELD', holdId: 'h', holdExpiresAt: 'x' });
    expect(state).toEqual(snapshot);
  });
});

describe('selectSubtotal', () => {
  it('sums seat prices and combo price × quantity', () => {
    let state = bookingReducer(started, { type: 'TOGGLE_SEAT', seat: seat(1, 'vip', 65000) });
    state = bookingReducer(state, { type: 'TOGGLE_SEAT', seat: seat(2, 'couple', 115000) });
    state = bookingReducer(state, { type: 'SET_COMBO_QUANTITY', combo });
    expect(selectSubtotal(state)).toEqual({ seats: 180000, combos: 190000, total: 370000 });
  });

  it('is zero for an empty cart', () => {
    expect(selectSubtotal(initialBookingState)).toEqual({ seats: 0, combos: 0, total: 0 });
  });
});
