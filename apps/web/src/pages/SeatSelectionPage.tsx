import { Info } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  SeatMap,
  type CoupleSeat,
  type RegularSeat,
  type SeatRow,
  type SeatStatus,
} from '@/components/seat-map/SeatMap';
import { Button } from '@/components/ui/button';
import { useBooking } from '@/contexts/booking-context';
import { MAX_SELECTED_SEATS, type SeatType } from '@/contexts/booking-reducer';
import {
  useHoldSeatsMutation,
  useReleaseHoldMutation,
  useShowtimeSeatsQuery,
} from '@/hooks/use-booking';
import type { ShowtimeSeatItem } from '@/lib/booking-api';
import { getApiErrorMessage } from '@/lib/form-errors';
import { validateSeatSelection, type SeatLayoutNode } from '@/lib/orphan-seat';

export function Component() {
  const { showtimeId = '' } = useParams();
  const navigate = useNavigate();
  const { state, dispatch } = useBooking();
  const [selectionError, setSelectionError] = useState<string | null>(null);

  const seatMapQuery = useShowtimeSeatsQuery(showtimeId);
  const holdMutation = useHoldSeatsMutation(showtimeId);
  const releaseMutation = useReleaseHoldMutation(showtimeId);
  const initialHoldIdRef = useRef(state.holdId);
  const releaseMutateRef = useRef(releaseMutation.mutate);
  releaseMutateRef.current = releaseMutation.mutate;

  useEffect(() => {
    dispatch({ type: 'INIT_SHOWTIME', showtimeId });
  }, [showtimeId, dispatch]);

  // If user navigated back from Combos/Checkout to Seats with an active hold, release it
  // so seats become available again and can be re-held or changed without 409 Conflict.
  useEffect(() => {
    const tokenToRelease = initialHoldIdRef.current;
    if (!tokenToRelease) return;
    initialHoldIdRef.current = null;
    dispatch({ type: 'SEATS_HELD', holdId: '', holdExpiresAt: '' });
    releaseMutateRef.current(tokenToRelease);
  }, [dispatch]);

  const apiSeats = seatMapQuery.data?.seats ?? [];

  // Sync seat conflicts when polling detects a selected seat was taken by ANOTHER user
  useEffect(() => {
    if (apiSeats.length === 0 || state.holdId) return;
    const takenIds = apiSeats
      .filter((s) => s.status !== 'available' && !s.heldByCurrentSession)
      .map((s) => s.seatId);
    if (takenIds.length > 0) {
      dispatch({ type: 'SYNC_SEAT_CONFLICT', takenSeatIds: takenIds });
    }
  }, [apiSeats, state.holdId, dispatch]);

  const { rows, seatsByDisplayId, displayIdBySeatId, prices, layoutNodes } = useMemo(() => {
    const byDisplayId = new Map<string, ShowtimeSeatItem[]>();
    const displayBySeatId = new Map<string, string>();
    const priceMap: Record<SeatType, number> = {
      standard: 75000,
      vip: 95000,
      couple: 180000,
    };

    const groupedByRow = new Map<string, ShowtimeSeatItem[]>();
    for (const s of apiSeats) {
      const price = s.priceVnd ?? s.unitPriceVnd ?? 0;
      if (s.seatType in priceMap && price > 0) {
        priceMap[s.seatType] = s.seatType === 'couple' && s.pairGroupCode ? price * 2 : price;
      }
      const list = groupedByRow.get(s.rowLabel) ?? [];
      list.push(s);
      groupedByRow.set(s.rowLabel, list);
    }

    const builtRows: SeatRow[] = [];
    for (const [letter, rowSeats] of groupedByRow) {
      const sorted = [...rowSeats].sort((a, b) => b.gridCol - a.gridCol);
      const isCoupleRow = sorted.some((s) => s.seatType === 'couple');
      if (isCoupleRow) {
        const coupleGroups = new Map<string, ShowtimeSeatItem[]>();
        for (const s of sorted) {
          const pairKey = s.pairGroupCode ?? s.seatCode;
          const grp = coupleGroups.get(pairKey) ?? [];
          grp.push(s);
          coupleGroups.set(pairKey, grp);
        }
        const couples: CoupleSeat[] = [];
        for (const [pairKey, grp] of coupleGroups) {
          byDisplayId.set(pairKey, grp);
          for (const s of grp) displayBySeatId.set(s.seatId, pairKey);
          const status: SeatStatus = grp.some(
            (s) => s.status !== 'available' && s.status !== 'held',
          )
            ? 'sold'
            : grp.some((s) => s.status === 'held')
              ? 'held'
              : 'available';
          couples.push({ id: pairKey, status });
        }
        builtRows.push({ letter, type: 'couple', couples });
      } else {
        const rowType = sorted[0]?.seatType === 'vip' ? 'vip' : 'standard';
        builtRows.push({
          letter,
          type: rowType,
          seats: sorted.map((s): RegularSeat => {
            byDisplayId.set(s.seatCode, [s]);
            displayBySeatId.set(s.seatId, s.seatCode);
            return {
              id: s.seatCode,
              col: s.seatNumber,
              status: (s.status === 'available' || s.status === 'held'
                ? s.status
                : 'sold') as SeatStatus,
            };
          }),
        });
      }
    }

    const nodes: SeatLayoutNode[] = apiSeats.map((s) => ({
      seatId: s.seatId,
      rowLabel: s.rowLabel,
      seatCode: s.seatCode,
      gridRow: s.gridRow,
      gridCol: s.gridCol,
      seatType: s.seatType,
      pairGroupCode: s.pairGroupCode,
      isOccupiedByOther: s.status !== 'available',
    }));

    return {
      rows: builtRows,
      seatsByDisplayId: byDisplayId,
      displayIdBySeatId: displayBySeatId,
      prices: priceMap,
      layoutNodes: nodes,
    };
  }, [apiSeats]);

  const selectedIdSet = new Set(state.selectedSeats.map((s) => s.seatId));
  const selectedDisplayIds = new Set(
    state.selectedSeats.map((s) => displayIdBySeatId.get(s.seatId) ?? s.code),
  );

  function handleToggle(displayId: string) {
    setSelectionError(null);
    const items = seatsByDisplayId.get(displayId) ?? [];
    if (items.length === 0) return;

    const allSelected = items.every((info) => selectedIdSet.has(info.seatId));
    if (allSelected) {
      for (const info of items) {
        const unitPrice = info.priceVnd ?? info.unitPriceVnd ?? prices[info.seatType];
        dispatch({
          type: 'TOGGLE_SEAT',
          seat: { seatId: info.seatId, code: info.seatCode, type: info.seatType, unitPrice },
        });
      }
      return;
    }

    const toAdd = items.filter((info) => !selectedIdSet.has(info.seatId));
    if (state.selectedSeats.length + toAdd.length > MAX_SELECTED_SEATS) {
      setSelectionError(`Chỉ có thể chọn tối đa ${MAX_SELECTED_SEATS} ghế mỗi lần đặt.`);
      return;
    }

    for (const info of toAdd) {
      const unitPrice = info.priceVnd ?? info.unitPriceVnd ?? prices[info.seatType];
      dispatch({
        type: 'TOGGLE_SEAT',
        seat: { seatId: info.seatId, code: info.seatCode, type: info.seatType, unitPrice },
      });
    }
  }

  async function handleConfirm() {
    setSelectionError(null);
    const seatIds = state.selectedSeats.map((s) => s.seatId);
    if (layoutNodes.length > 0) {
      const violation = validateSeatSelection(layoutNodes, seatIds);
      if (violation) {
        setSelectionError(violation.message);
        return;
      }
    }

    try {
      const res = await holdMutation.mutateAsync({ showtimeId, seatIds });
      dispatch({
        type: 'SEATS_HELD',
        holdId: res.holdToken,
        holdExpiresAt: res.expiresAt,
      });
      navigate('../combos');
    } catch (err) {
      setSelectionError(getApiErrorMessage(err, 'Không thể giữ ghế lúc này. Vui lòng thử lại.'));
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="sr-only">Chọn ghế</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 text-purple-900">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-purple-600" aria-hidden />
          <p className="text-sm md:text-base">
            Chọn tối đa <strong>{MAX_SELECTED_SEATS} ghế</strong>
            <span className="text-purple-700">
              {' '}
              (đã chọn {state.selectedSeats.length}/{MAX_SELECTED_SEATS})
            </span>
            . Ghế được giữ <strong>10 phút</strong> sau khi xác nhận.
          </p>
        </div>
        <button
          type="button"
          disabled={state.selectedSeats.length === 0 || holdMutation.isPending}
          onClick={() => void handleConfirm()}
          className="bg-brand hover:bg-brand-dark shrink-0 rounded-xl px-6 py-2.5 text-sm font-semibold whitespace-nowrap text-white transition-colors disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500"
        >
          {holdMutation.isPending ? 'Đang giữ ghế...' : 'Xác nhận chỗ ngồi'}
        </button>
      </div>

      {selectionError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
        >
          {selectionError}
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl bg-white p-4 text-gray-900 shadow-sm md:p-6">
        {seatMapQuery.isLoading ? (
          <p className="py-12 text-center text-sm text-gray-500">Đang tải sơ đồ ghế...</p>
        ) : seatMapQuery.isError ? (
          <div role="alert" className="space-y-3 py-10 text-center">
            <p className="text-sm font-medium text-red-700">
              {getApiErrorMessage(seatMapQuery.error, 'Không tải được sơ đồ ghế lúc này.')}
            </p>
            <Button variant="outline" onClick={() => void seatMapQuery.refetch()}>
              Thử lại
            </Button>
          </div>
        ) : (
          <SeatMap
            rows={rows}
            prices={prices}
            selectedSeats={selectedDisplayIds}
            onToggle={handleToggle}
          />
        )}
      </div>
    </div>
  );
}
