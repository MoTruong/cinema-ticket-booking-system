import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  SeatMap,
  type CoupleSeat,
  type RegularRow,
  type RegularSeat,
  type SeatRow,
  type SeatStatus,
} from '@/components/seat-map/SeatMap';
import { useBooking } from '@/contexts/booking-context';
import { MAX_SELECTED_SEATS, type SeatType } from '@/contexts/booking-reducer';
import { findShowtime } from '@/data/catalog.mock';

// shortcut: fixed layout and sold/held seats for every showtime; replace with GET /showtimes/:id/seats
// (ShowtimeSeatItem) once the seat-map query hook exists
const SOLD_SEATS = new Set(['D08', 'D03', 'F07']);
const HELD_SEATS = new Set(['B05', 'B06', 'G08-07']);
const seatStatus = (id: string): SeatStatus =>
  SOLD_SEATS.has(id) ? 'sold' : HELD_SEATS.has(id) ? 'held' : 'available';

const VIP_ROWS = new Set(['D', 'E']);
const ROWS: SeatRow[] = [
  ...['A', 'B', 'C', 'D', 'E', 'F'].map((letter): RegularRow => ({
    letter,
    type: VIP_ROWS.has(letter) ? 'vip' : 'standard',
    seats: Array.from({ length: 12 }, (_, i): RegularSeat => {
      const col = 12 - i;
      const id = `${letter}${String(col).padStart(2, '0')}`;
      return { id, col, status: seatStatus(id) };
    }),
  })),
  {
    letter: 'G',
    type: 'couple',
    couples: ['G12-11', 'G10-09', 'G08-07', 'G06-05', 'G04-03', 'G02-01'].map((id): CoupleSeat => ({
      id,
      status: seatStatus(id),
    })),
  },
];

const SEAT_TYPES = new Map<string, SeatType>(
  ROWS.flatMap((row): [string, SeatType][] =>
    row.type === 'couple'
      ? row.couples.map((c) => [c.id, 'couple'])
      : row.seats.map((s) => [s.id, row.type]),
  ),
);

const HOLD_MS = 10 * 60 * 1000;

export function Component() {
  const { showtimeId = '' } = useParams();
  const navigate = useNavigate();
  const { state, dispatch } = useBooking();

  useEffect(() => {
    dispatch({ type: 'INIT_SHOWTIME', showtimeId });
  }, [showtimeId, dispatch]);

  // BookingLayout already shows "not found" for unknown showtimes
  const showtime = findShowtime(showtimeId);
  if (!showtime) return null;

  // shortcut: prices derived from the showtime's minimum price until the seat-map API returns real ones
  const prices: Record<SeatType, number> = {
    standard: showtime.minPriceVnd,
    vip: showtime.minPriceVnd + 10000,
    couple: showtime.minPriceVnd * 2,
  };
  const selected = new Set(state.selectedSeats.map((s) => s.seatId));

  function handleToggle(seatId: string) {
    const type = SEAT_TYPES.get(seatId) ?? 'standard';
    dispatch({
      type: 'TOGGLE_SEAT',
      seat: { seatId, code: seatId, type, unitPrice: prices[type] },
    });
  }

  function handleConfirm() {
    // shortcut: fake 10-minute hold; S2-15 swaps in POST /holds and its HoldSeatsResponse.expiresAt
    dispatch({
      type: 'SEATS_HELD',
      holdId: crypto.randomUUID(),
      holdExpiresAt: new Date(Date.now() + HOLD_MS).toISOString(),
    });
    navigate('../combos');
  }

  return (
    <div className="space-y-5">
      <h1 className="sr-only">Chọn ghế</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600">
          Chọn tối đa {MAX_SELECTED_SEATS} ghế. Ghế được giữ 10 phút sau khi xác nhận.
        </p>
        <button
          type="button"
          disabled={selected.size === 0}
          onClick={handleConfirm}
          className="bg-brand hover:bg-brand-dark shrink-0 rounded-xl px-6 py-2.5 text-sm font-semibold whitespace-nowrap text-white transition-colors disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500"
        >
          Xác nhận chỗ ngồi
        </button>
      </div>

      <div className="overflow-x-auto rounded-2xl bg-white p-4 text-gray-900 shadow-sm md:p-6">
        <SeatMap rows={ROWS} prices={prices} selectedSeats={selected} onToggle={handleToggle} />
      </div>
    </div>
  );
}
