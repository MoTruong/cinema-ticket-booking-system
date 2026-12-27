import { Lock } from 'lucide-react';
import type { SeatType } from '../../contexts/booking-reducer';
import { cn } from '../../lib/utils';
import type { SeatStatus } from './SeatMap';

interface SeatButtonProps {
  id: string;
  type: SeatType;
  status: SeatStatus;
  isSelected: boolean;
  /** Full screen-reader label, e.g. "Ghế D5, VIP, 65.000 ₫". */
  label: string;
  /** Roving tabindex: only one seat in the grid is reachable with Tab. */
  tabIndex: 0 | -1;
  onToggle: () => void;
}

/** Seat artwork; held seats reuse the available art greyed out with a lock (no held artwork exists). */
export function SeatImage({
  type,
  state,
  className,
}: {
  type: SeatType;
  state: SeatStatus | 'selected';
  className?: string;
}) {
  const base = `/seats/${type}-${state === 'held' ? 'available' : state}`;
  return (
    <span className="relative inline-flex">
      <img
        src={`${base}.png`}
        srcSet={`${base}.png 1x, ${base}@2x.png 2x, ${base}@3x.png 3x`}
        alt=""
        width={type === 'couple' ? 92 : 44}
        height={44}
        className={cn('object-contain', state === 'held' && 'opacity-40 grayscale', className)}
        draggable={false}
      />
      {state === 'held' && (
        <Lock
          aria-hidden
          className="absolute inset-0 m-auto h-1/2 w-auto text-gray-600"
          strokeWidth={2.5}
        />
      )}
    </span>
  );
}

const UNAVAILABLE_TITLE: Record<SeatStatus, string> = {
  available: '',
  held: 'Ghế đang được khách khác giữ',
  sold: 'Ghế đã bán',
};

export function SeatButton({
  id,
  type,
  status,
  isSelected,
  label,
  tabIndex,
  onToggle,
}: SeatButtonProps) {
  const isUnavailable = status !== 'available';
  const isCouple = type === 'couple';

  return (
    <button
      type="button"
      data-seat-id={id}
      tabIndex={tabIndex}
      // aria-disabled instead of disabled so sold/held seats stay reachable and can explain themselves on click
      onClick={onToggle}
      title={isUnavailable ? UNAVAILABLE_TITLE[status] : undefined}
      aria-disabled={isUnavailable || undefined}
      aria-pressed={isUnavailable ? undefined : isSelected}
      aria-label={label}
      className={`flex flex-col items-center gap-[2px] rounded-md transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
        isUnavailable ? 'cursor-not-allowed' : 'cursor-pointer hover:opacity-80 active:scale-95'
      }`}
    >
      <SeatImage
        type={type}
        state={isUnavailable ? status : isSelected ? 'selected' : 'available'}
        className={`h-7 md:h-9 lg:h-[44px] ${isCouple ? 'w-[60px] md:w-[76px] lg:w-[92px]' : 'w-7 md:w-9 lg:w-[44px]'}`}
      />
      <span className="text-[9px] text-gray-500 leading-none font-medium" aria-hidden="true">
        {id}
      </span>
    </button>
  );
}
