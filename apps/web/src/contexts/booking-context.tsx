import { createContext, useContext, useReducer, type Dispatch, type ReactNode } from 'react';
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

/** Hosted by BookingLayout (`/booking/:showtimeId`) so the cart lives only inside the booking flow. */
export function BookingProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(bookingReducer, initialBookingState);
  return <BookingContext value={{ state, dispatch }}>{children}</BookingContext>;
}

export function useBooking(): BookingContextValue {
  const ctx = useContext(BookingContext);
  if (!ctx) throw new Error('useBooking must be used inside <BookingProvider>');
  return ctx;
}
