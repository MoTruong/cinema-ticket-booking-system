import { selectSubtotal, type BookingState, type SeatType } from '../contexts/booking-reducer';

// Display order and noun in the summary sentence ("2 ghế VIP, 1 ghế thường")
const SEAT_NOUNS: [SeatType, string][] = [
  ['vip', 'VIP'],
  ['standard', 'thường'],
  ['couple', 'đôi'],
];

/** Display-only breakdown of the cart; the server recalculates the real amount. */
export function summarizeOrder(state: BookingState) {
  const seatGroups = SEAT_NOUNS.map(([type, noun]) => {
    const seats = state.selectedSeats.filter((s) => s.type === type);
    return {
      type,
      noun,
      count: seats.length,
      amount: seats.reduce((sum, s) => sum + s.unitPrice, 0),
    };
  }).filter((g) => g.count > 0);
  const subtotal = selectSubtotal(state);

  return {
    seatCodes: state.selectedSeats.map((s) => s.code).sort(),
    seatGroups,
    seatSummary: seatGroups.map((g) => `${g.count} ghế ${g.noun}`).join(', '),
    combos: Object.values(state.selectedCombos).map((c) => ({
      ...c,
      amount: c.unitPrice * c.quantity,
    })),
    ticketTotal: subtotal.seats,
    comboTotal: subtotal.combos,
    total: subtotal.total,
  };
}
