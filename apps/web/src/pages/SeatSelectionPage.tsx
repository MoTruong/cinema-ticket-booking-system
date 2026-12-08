import { useEffect } from 'react';
import { useParams } from 'react-router';
import { SeatMap, type RegularRow, type SeatRow } from '@/components/seat-map/SeatMap';
import { useBooking } from '@/contexts/booking-context';
import type { SeatType } from '@/contexts/booking-reducer';

// shortcut: hardcoded demo layout and prices so the SeatMap can be tried from the home page;
// replace with GET /showtimes/:id/seats (ShowtimeSeatItem) once the seat-map query hook exists
const DEMO_PRICES: Record<SeatType, number> = { standard: 55000, vip: 65000, couple: 115000 };
const DEMO_SOLD = new Set(['A3', 'C7', 'C8', 'E5', 'E6', 'H3-4']);
const DEMO_ROWS: SeatRow[] = [
  ...['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((letter): RegularRow => ({
    letter,
    type: letter === 'D' || letter === 'E' ? 'vip' : 'standard',
    seats: Array.from({ length: 12 }, (_, i) => {
      const col = 12 - i;
      const id = `${letter}${col}`;
      return { id, col, status: DEMO_SOLD.has(id) ? 'sold' : 'available' };
    }),
  })),
  {
    letter: 'H',
    type: 'couple',
    couples: Array.from({ length: 6 }, (_, i) => {
      const id = `H${i * 2 + 1}-${i * 2 + 2}`;
      return { id, status: DEMO_SOLD.has(id) ? 'sold' : 'available' };
    }),
  },
];

const SEAT_TYPES = new Map<string, SeatType>(
  DEMO_ROWS.flatMap((row): [string, SeatType][] =>
    row.type === 'couple'
      ? row.couples.map((c) => [c.id, 'couple'])
      : row.seats.map((s) => [s.id, row.type]),
  ),
);

export function Component() {
  const { showtimeId = '' } = useParams();
  const { state, dispatch } = useBooking();

  useEffect(() => {
    dispatch({ type: 'INIT_SHOWTIME', showtimeId });
  }, [showtimeId, dispatch]);

  const selected = new Set(state.selectedSeats.map((s) => s.seatId));

  function handleToggle(seatId: string) {
    const type = SEAT_TYPES.get(seatId) ?? 'standard';
    dispatch({
      type: 'TOGGLE_SEAT',
      seat: { seatId, code: seatId, type, unitPrice: DEMO_PRICES[type] },
    });
  }

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight">Chọn ghế</h1>
      {/* Light panel: the SeatMap artwork and colors are designed for a light background */}
      <div className="overflow-x-auto rounded-2xl bg-white p-4 text-gray-900 sm:p-6">
        <SeatMap
          rows={DEMO_ROWS}
          prices={DEMO_PRICES}
          selectedSeats={selected}
          onToggle={handleToggle}
        />
      </div>
    </section>
  );
}
