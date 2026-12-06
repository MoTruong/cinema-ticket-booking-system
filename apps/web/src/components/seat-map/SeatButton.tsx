import type { SeatType } from '../../contexts/booking-reducer';

interface SeatButtonProps {
  id: string;
  type: SeatType;
  status: 'available' | 'sold';
  isSelected: boolean;
  /** Full screen-reader label, e.g. "Ghế D5, VIP, 65.000 ₫". */
  label: string;
  /** Roving tabindex: only one seat in the grid is reachable with Tab. */
  tabIndex: 0 | -1;
  onToggle: () => void;
}

export function SeatButton({
  id,
  type,
  status,
  isSelected,
  label,
  tabIndex,
  onToggle,
}: SeatButtonProps) {
  const isSold = status === 'sold';
  const state = isSold ? 'sold' : isSelected ? 'selected' : 'available';
  const base = `/seats/${type}-${state}`;
  const isCouple = type === 'couple';

  return (
    <button
      type="button"
      data-seat-id={id}
      tabIndex={tabIndex}
      // aria-disabled instead of disabled so sold seats stay reachable by arrow keys
      onClick={isSold ? undefined : onToggle}
      aria-disabled={isSold || undefined}
      aria-pressed={isSold ? undefined : isSelected}
      aria-label={label}
      className={`flex flex-col items-center gap-[2px] rounded-md transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
        isSold ? 'cursor-not-allowed' : 'cursor-pointer hover:opacity-80 active:scale-95'
      }`}
    >
      <img
        src={`${base}.png`}
        srcSet={`${base}.png 1x, ${base}@2x.png 2x, ${base}@3x.png 3x`}
        alt=""
        width={isCouple ? 92 : 44}
        height={44}
        className={`object-contain h-7 md:h-9 lg:h-[44px] ${isCouple ? 'w-[60px] md:w-[76px] lg:w-[92px]' : 'w-7 md:w-9 lg:w-[44px]'}`}
        draggable={false}
      />
      <span className="text-[9px] text-gray-400 leading-none font-medium" aria-hidden="true">
        {id}
      </span>
    </button>
  );
}
