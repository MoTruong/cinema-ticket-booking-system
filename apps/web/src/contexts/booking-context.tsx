import {
  createContext,
  useContext,
  useEffect,
  useReducer,
  type Dispatch,
  type ReactNode,
} from 'react';
import {
  bookingReducer,
  initialBookingState,
  type BookingAction,
  type BookingState,
} from './booking-reducer';

interface BookingContextValue {
  state: BookingState;
  dispatch: Dispatch<BookingAction>;
}

const BookingContext = createContext<BookingContextValue | null>(null);

const BOOKING_STORAGE_PREFIX = 'ctbs.booking:';

function getBookingStorageKey(showtimeId: string): string {
  return `${BOOKING_STORAGE_PREFIX}${showtimeId}`;
}

export function clearPersistedBookingState(showtimeId?: string): void {
  if (!showtimeId || typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(getBookingStorageKey(showtimeId));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function readPersistedBookingState(showtimeId?: string): BookingState {
  if (!showtimeId || typeof window === 'undefined') return initialBookingState;
  try {
    const raw = window.sessionStorage.getItem(getBookingStorageKey(showtimeId));
    if (!raw) return initialBookingState;
    const parsed = JSON.parse(raw) as Partial<BookingState> | null;
    if (!parsed || parsed.showtimeId !== showtimeId) return initialBookingState;
    return { ...initialBookingState, ...parsed };
  } catch {
    return initialBookingState;
  }
}

/** Hosted by BookingLayout (`/booking/:showtimeId`) so the cart survives page reloads in the same tab. */
export function BookingProvider({
  children,
  showtimeId,
}: {
  children: ReactNode;
  showtimeId?: string;
}) {
  const [state, dispatch] = useReducer(bookingReducer, showtimeId, readPersistedBookingState);

  useEffect(() => {
    const targetShowtimeId = state.showtimeId ?? showtimeId;
    if (!targetShowtimeId || typeof window === 'undefined') return;
    try {
      const key = getBookingStorageKey(targetShowtimeId);
      if (state.holdExpiresAt && state.selectedSeats.length > 0) {
        window.sessionStorage.setItem(key, JSON.stringify(state));
      } else {
        window.sessionStorage.removeItem(key);
      }
    } catch {
      // Ignore storage quota / private mode errors
    }
  }, [state, showtimeId]);

  return <BookingContext value={{ state, dispatch }}>{children}</BookingContext>;
}

export function useBooking(): BookingContextValue {
  const ctx = useContext(BookingContext);
  if (!ctx) throw new Error('useBooking must be used inside <BookingProvider>');
  return ctx;
}
