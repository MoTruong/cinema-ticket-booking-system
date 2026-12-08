import { Outlet } from 'react-router';
import { BookingProvider } from '@/contexts/booking-context';

/** `/booking/:showtimeId` — the booking cart lives only inside this subtree. */
export function Component() {
  return (
    <BookingProvider>
      <Outlet />
    </BookingProvider>
  );
}
