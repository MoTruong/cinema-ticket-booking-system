import { useState, type FocusEvent, type KeyboardEvent } from 'react';
import type { SeatType } from '../../contexts/booking-reducer';
import { formatVnd } from '../../lib/format';
import { SeatButton, SeatImage } from './SeatButton';

/** `held` = another customer's active hold; it may free up when that hold expires. */
export type SeatStatus = 'available' | 'held' | 'sold';

const STATUS_SUFFIX: Record<SeatStatus, string> = {
  available: '',
  held: ', đang được giữ',
  sold: ', đã bán',
};

export interface RegularSeat {
  id: string;
  col: number;
  status: SeatStatus;
}

export interface CoupleSeat {
  id: string;
  status: SeatStatus;
}

export interface RegularRow {
  letter: string;
  type: 'standard' | 'vip';
  seats: RegularSeat[];
}

export interface CoupleRow {
  letter: string;
  type: 'couple';
  couples: CoupleSeat[];
}

export type SeatRow = RegularRow | CoupleRow;

interface SeatMapProps {
  rows: SeatRow[];
  /** Ticket price per seat type for this showtime. */
  prices: Record<SeatType, number>;
  selectedSeats: Set<string>;
  onToggle: (seatId: string) => void;
}

const SEAT_TYPE_LABELS: Record<SeatType, string> = {
  standard: 'Thường',
  vip: 'VIP',
  couple: 'Đôi',
};

interface LegendItemProps {
  type: SeatType;
  state: SeatStatus | 'selected';
  label: string;
  price?: string;
}

function LegendItem({ type, state, label, price }: LegendItemProps) {
  return (
    <div className="flex items-center gap-1.5">
      <SeatImage
        type={type}
        state={state}
        className={type === 'couple' ? 'h-[26px] w-12' : 'h-[26px] w-[26px]'}
      />
      <div className="flex flex-col leading-none">
        <span className="text-xs text-gray-600 whitespace-nowrap">{label}</span>
        {price && (
          <span className="text-[10px] text-gray-500 whitespace-nowrap mt-0.5">{price}</span>
        )}
      </div>
    </div>
  );
}

const LEGEND_STATUS = [
  { type: 'vip', state: 'available', label: 'Ghế trống' },
  { type: 'vip', state: 'selected', label: 'Đang chọn' },
  { type: 'vip', state: 'held', label: 'Đang giữ' },
  { type: 'vip', state: 'sold', label: 'Đã bán' },
] as const;

const LEGEND_TYPES = [
  { type: 'standard', state: 'available', label: 'Ghế thường' },
  { type: 'vip', state: 'available', label: 'Ghế VIP' },
  { type: 'couple', state: 'available', label: 'Ghế đôi' },
] as const;

const UNAVAILABLE_NOTICE: Record<Exclude<SeatStatus, 'available'>, (id: string) => string> = {
  held: (id) => `Ghế ${id} đang được khách khác giữ. Ghế có thể trống lại sau vài phút.`,
  sold: (id) => `Ghế ${id} đã có người mua. Vui lòng chọn ghế khác.`,
};

const NAV_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

const seatsIn = (row: Element) => [...row.querySelectorAll<HTMLElement>('[data-seat-id]')];

const centerX = (el: HTMLElement) => {
  const r = el.getBoundingClientRect();
  return r.left + r.width / 2;
};

/** Next seat for an arrow/Home/End key, read from the rendered grid so aisles and couple rows just work. */
function findNextSeat(grid: HTMLElement, from: HTMLElement, key: string): HTMLElement | undefined {
  const row = from.closest('[data-seat-row]');
  if (!row) return undefined;
  const seats = seatsIn(row);
  const i = seats.indexOf(from);
  switch (key) {
    case 'ArrowLeft':
      return seats[i - 1];
    case 'ArrowRight':
      return seats[i + 1];
    case 'Home':
      return seats[0];
    case 'End':
      return seats[seats.length - 1];
    default: {
      const rows = [...grid.querySelectorAll('[data-seat-row]')];
      const target = rows[rows.indexOf(row) + (key === 'ArrowUp' ? -1 : 1)];
      if (!target) return undefined;
      // Seat sizes differ between rows (couple seats are wider), so pick the one closest on screen
      const x = centerX(from);
      return seatsIn(target).reduce<HTMLElement | undefined>(
        (best, s) => (!best || Math.abs(centerX(s) - x) < Math.abs(centerX(best) - x) ? s : best),
        undefined,
      );
    }
  }
}

export function SeatMap({ rows, prices, selectedSeats, onToggle }: SeatMapProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const seatTypeMap = new Map<string, SeatType>();
  for (const row of rows) {
    if (row.type === 'couple') {
      for (const c of row.couples) seatTypeMap.set(c.id, 'couple');
    } else {
      for (const s of row.seats) seatTypeMap.set(s.id, row.type);
    }
  }
  const total = Array.from(selectedSeats).reduce(
    (sum, id) => sum + prices[seatTypeMap.get(id) ?? 'standard'],
    0,
  );
  // Fall back to the first seat if the focused one disappeared after a data refresh
  const tabbableId =
    activeId && seatTypeMap.has(activeId) ? activeId : (seatTypeMap.keys().next().value ?? null);

  const legendTypes = LEGEND_TYPES.map((item) => ({
    ...item,
    price: formatVnd(prices[item.type]),
  }));

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!NAV_KEYS.has(e.key)) return;
    const from = (e.target as HTMLElement).closest<HTMLElement>('[data-seat-id]');
    if (!from) return;
    e.preventDefault(); // keep arrows from scrolling the page or the overflow container
    findNextSeat(e.currentTarget, from, e.key)?.focus();
  }

  function handleFocus(e: FocusEvent<HTMLDivElement>) {
    const id = (e.target as HTMLElement).dataset.seatId;
    if (id) setActiveId(id);
  }

  const renderSeat = (id: string, type: SeatType, status: SeatStatus) => (
    <SeatButton
      key={id}
      id={id}
      type={type}
      status={status}
      isSelected={selectedSeats.has(id)}
      label={`Ghế ${id}, ${SEAT_TYPE_LABELS[type]}, ${formatVnd(prices[type])}${STATUS_SUFFIX[status]}`}
      tabIndex={id === tabbableId ? 0 : -1}
      onToggle={() => {
        if (status !== 'available') {
          setNotice(UNAVAILABLE_NOTICE[status](id));
          return;
        }
        setNotice(null);
        onToggle(id);
      }}
    />
  );

  return (
    <div>
      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 mb-6">
        <div className="flex items-center flex-wrap gap-x-5 gap-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {LEGEND_STATUS.map((item) => (
              <LegendItem key={item.label} {...item} />
            ))}
          </div>
          <div className="w-px h-5 bg-gray-200 self-center hidden sm:block" />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {legendTypes.map((item) => (
              <LegendItem key={item.label} {...item} />
            ))}
          </div>
        </div>
        <div className="text-right shrink-0" aria-live="polite">
          <p className="text-base font-bold text-gray-700">Tạm tính</p>
          <p className="text-sm text-purple-700">{formatVnd(total)}</p>
        </div>
      </div>

      <p
        role="status"
        className={
          notice
            ? 'mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800'
            : 'sr-only'
        }
      >
        {notice}
      </p>

      {/* Screen indicator */}
      <div className="text-center mb-5">
        <svg viewBox="0 0 540 22" className="w-full max-w-[540px] mx-auto" aria-hidden="true">
          <path
            d="M 10 19 Q 270 2 530 19"
            stroke="#c084fc"
            strokeWidth="2.5"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
        <p className="text-purple-400 text-[11px] font-semibold tracking-[0.5em] mt-1">MÀN HÌNH</p>
      </div>

      {/* Seat grid — w-max so the parent can scroll horizontally on narrow screens */}
      <div
        role="group"
        aria-label="Sơ đồ ghế, dùng phím mũi tên để di chuyển"
        className="w-max mx-auto flex flex-col gap-[6px]"
        onKeyDown={handleKeyDown}
        onFocus={handleFocus}
      >
        {rows.map((row, i) => {
          // only a couple row at the back sits centred; elsewhere it keeps the aisle like other rows
          if (row.type === 'couple' && i < rows.length - 1) {
            const mid = Math.ceil(row.couples.length / 2);
            return (
              <div key={row.letter} data-seat-row className="flex items-center gap-1.5">
                <RowLabel letter={row.letter} />
                <div className="flex flex-1 gap-1 justify-end">
                  {row.couples.slice(0, mid).map((c) => renderSeat(c.id, 'couple', c.status))}
                </div>
                <div className="w-4 md:w-9 shrink-0" aria-hidden="true" />
                <div className="flex flex-1 gap-1">
                  {row.couples.slice(mid).map((c) => renderSeat(c.id, 'couple', c.status))}
                </div>
                <RowLabel letter={row.letter} />
              </div>
            );
          }

          if (row.type === 'couple') {
            return (
              <div key={row.letter} data-seat-row className="flex items-center gap-1.5">
                <RowLabel letter={row.letter} />
                {/* Rows stretch to the widest row, so flex-1 keeps the H labels on the same edges at every breakpoint */}
                <div className="flex flex-1 gap-1 justify-center">
                  {row.couples.map((c) => renderSeat(c.id, 'couple', c.status))}
                </div>
                <RowLabel letter={row.letter} />
              </div>
            );
          }

          // Regular row — left group: col 12-7, right group: col 6-1
          const left = row.seats.filter((s) => s.col >= 7);
          const right = row.seats.filter((s) => s.col <= 6);

          return (
            <div key={row.letter} data-seat-row className="flex items-center gap-1.5">
              <RowLabel letter={row.letter} />
              <div className="flex gap-1">
                {left.map((s) => renderSeat(s.id, row.type, s.status))}
              </div>
              <div className="w-4 md:w-9 shrink-0" aria-hidden="true" />
              <div className="flex gap-1">
                {right.map((s) => renderSeat(s.id, row.type, s.status))}
              </div>
              <RowLabel letter={row.letter} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RowLabel({ letter }: { letter: string }) {
  return (
    <span
      className="w-4 md:w-6 text-xs font-semibold text-gray-400 text-center shrink-0 select-none"
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}
