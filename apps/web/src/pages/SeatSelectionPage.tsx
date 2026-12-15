import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  SeatMap,
  type CoupleSeat,
  type RegularRow,
  type RegularSeat,
  type SeatRow,
} from '@/components/seat-map/SeatMap';
import { useBooking } from '@/contexts/booking-context';
import { MAX_SELECTED_SEATS, type SeatType } from '@/contexts/booking-reducer';
import { useHoldSeatsMutation, useShowtimeSeatsQuery } from '@/hooks/use-booking';
import type { ShowtimeSeatItem } from '@/lib/booking-api';
import { validateSeatSelection, type SeatLayoutNode } from '@/lib/orphan-seat';

function buildSeatRows(items: ShowtimeSeatItem[]): SeatRow[] {
  const byRow = new Map<string, ShowtimeSeatItem[]>();
  for (const item of items) {
    const list = byRow.get(item.rowLabel) ?? [];
    list.push(item);
    byRow.set(item.rowLabel, list);
  }

  const rows: SeatRow[] = [];
  for (const [letter, rowItems] of byRow) {
    const sorted = [...rowItems].sort((a, b) => b.gridCol - a.gridCol);
    const isCoupleRow = sorted.some((s) => s.seatType === 'couple');

    if (isCoupleRow) {
      const coupleMap = new Map<string, ShowtimeSeatItem[]>();
      for (const s of sorted) {
        const key = s.pairGroupCode ?? s.seatCode;
        const grp = coupleMap.get(key) ?? [];
        grp.push(s);
        coupleMap.set(key, grp);
      }
      const couples: CoupleSeat[] = [...coupleMap.entries()].map(([id, grp]) => {
        const status = grp.some((s) => s.status === 'sold')
          ? 'sold'
          : grp.some((s) => s.status === 'held')
            ? 'held'
            : 'available';
        return { id, status };
      });
      rows.push({ letter, type: 'couple', couples });
    } else {
      const type: 'standard' | 'vip' = sorted.some((s) => s.seatType === 'vip')
        ? 'vip'
        : 'standard';
      const seats: RegularSeat[] = sorted.map((s) => ({
        id: s.seatId,
        col: s.seatNumber,
        status: s.status,
      }));
      rows.push({ letter, type, seats } satisfies RegularRow);
    }
  }
  return rows;
}

export function Component() {
  const { showtimeId = '' } = useParams();
  const navigate = useNavigate();
  const { state, dispatch } = useBooking();
  const seatsQuery = useShowtimeSeatsQuery(showtimeId);
  const holdMutation = useHoldSeatsMutation(showtimeId);
  const [guardError, setGuardError] = useState<string | null>(null);

  useEffect(() => {
    dispatch({ type: 'INIT_SHOWTIME', showtimeId });
  }, [showtimeId, dispatch]);

  const apiSeats = seatsQuery.data?.seats ?? [];

  // Sync seat conflicts when polling detects a selected seat was taken by another user.
  useEffect(() => {
    if (apiSeats.length === 0 || state.selectedSeats.length === 0) return;
    const takenIds = apiSeats.filter((s) => s.status !== 'available').map((s) => s.seatId);
    if (takenIds.length > 0) {
      dispatch({ type: 'SYNC_SEAT_CONFLICT', takenSeatIds: takenIds });
    }
  }, [apiSeats, state.selectedSeats.length, dispatch]);

  const rows = useMemo(() => buildSeatRows(apiSeats), [apiSeats]);

  const seatById = useMemo(() => {
    const map = new Map<string, ShowtimeSeatItem>();
    for (const s of apiSeats) map.set(s.seatId, s);
    return map;
  }, [apiSeats]);

  const layoutNodes = useMemo<SeatLayoutNode[]>(
    () =>
      apiSeats.map((s) => ({
        seatId: s.seatId,
        rowLabel: s.rowLabel,
        seatCode: s.seatCode,
        gridRow: s.gridRow,
        gridCol: s.gridCol,
        seatType: s.seatType,
        pairGroupCode: s.pairGroupCode,
        isOccupiedByOther: s.status !== 'available',
      })),
    [apiSeats],
  );

  const prices = useMemo<Record<SeatType, number>>(() => {
    const findPrice = (type: SeatType, fallback: number) =>
      apiSeats.find((s) => s.seatType === type)?.unitPriceVnd ?? fallback;
    return {
      standard: findPrice('standard', 75_000),
      vip: findPrice('vip', 95_000),
      couple: findPrice('couple', 180_000),
    };
  }, [apiSeats]);

  const selected = new Set(state.selectedSeats.map((s) => s.seatId));

  function handleToggle(seatId: string) {
    setGuardError(null);
    const item = seatById.get(seatId);
    if (item) {
      dispatch({
        type: 'TOGGLE_SEAT',
        seat: {
          seatId: item.seatId,
          code: item.seatCode,
          type: item.seatType,
          unitPrice: item.unitPriceVnd,
        },
      });
    }
  }

  async function handleConfirm() {
    setGuardError(null);
    const selectedIds = state.selectedSeats.map((s) => s.seatId);
    const violation = validateSeatSelection(layoutNodes, selectedIds);
    if (violation) {
      setGuardError(violation.message);
      return;
    }

    try {
      const res = await holdMutation.mutateAsync({
        showtimeId,
        seatIds: selectedIds,
      });
      dispatch({
        type: 'SEATS_HELD',
        holdId: res.holdToken,
        holdExpiresAt: res.expiresAt,
      });
      navigate('../combos');
    } catch (err) {
      setGuardError(err instanceof Error ? err.message : 'Không thể giữ ghế lúc này.');
    }
  }

  if (seatsQuery.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="h-10 w-1/2 animate-pulse rounded-md bg-gray-200" />
        <div className="h-80 animate-pulse rounded-2xl bg-gray-200" />
      </div>
    );
  }

  if (seatsQuery.isError) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
        <p className="font-medium text-red-800">Không tải được sơ đồ ghế.</p>
        <button
          type="button"
          onClick={() => void seatsQuery.refetch()}
          className="mt-3 rounded-lg border border-red-300 px-4 py-1.5 text-sm font-medium text-red-700"
        >
          Thử lại
        </button>
      </div>
    );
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
          disabled={selected.size === 0 || holdMutation.isPending}
          onClick={() => void handleConfirm()}
          className="bg-brand hover:bg-brand-dark shrink-0 rounded-xl px-6 py-2.5 text-sm font-semibold whitespace-nowrap text-white transition-colors disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500"
        >
          {holdMutation.isPending ? 'Đang giữ ghế...' : 'Xác nhận chỗ ngồi'}
        </button>
      </div>

      {guardError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700"
        >
          {guardError}
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl bg-white p-4 text-gray-900 shadow-sm md:p-6">
        <SeatMap rows={rows} prices={prices} selectedSeats={selected} onToggle={handleToggle} />
      </div>
    </div>
  );
}
