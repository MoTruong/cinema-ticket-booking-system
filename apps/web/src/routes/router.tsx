import { createBrowserRouter, Navigate } from 'react-router';
import { AUTH_VIEWS, AuthRedirect } from '@/components/auth/AuthModal';
import { MainLayout, type FullBleedHandle } from '@/layouts/MainLayout';
import { RootLayout } from '@/layouts/RootLayout';
import { RouteErrorPage } from '@/pages/RouteErrorPage';

/** Application Data Router using React Router 8 nested route objects and lazy chunks. */
export const router = createBrowserRouter([
  {
    id: 'root',
    path: '/',
    element: <RootLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      {
        element: <MainLayout />,
        children: [
          {
            index: true,
            lazy: () => import('@/pages/HomePage'),
          },
          {
            path: 'movies',
            lazy: () => import('@/pages/MoviesPage'),
          },
          {
            path: 'movies/:movieId',
            lazy: () => import('@/pages/MovieDetailPage'),
          },
          {
            path: 'showtimes',
            lazy: () => import('@/pages/ShowtimesPage'),
          },
          {
            path: 'tickets/lookup',
            lazy: () => import('@/pages/TicketLookupPage'),
          },
          {
            path: 'booking/:showtimeId',
            lazy: () => import('@/layouts/BookingLayout'),
            handle: { fullBleed: true } satisfies FullBleedHandle,
            children: [
              { index: true, element: <Navigate to="seats" replace /> },
              { path: 'seats', lazy: () => import('@/pages/SeatSelectionPage') },
              { path: 'combos', lazy: () => import('@/pages/booking/ComboSelectionPage') },
              { path: 'checkout', lazy: () => import('@/pages/booking/CheckoutPage') },
              { path: 'payment', lazy: () => import('@/pages/booking/PaymentPage') },
            ],
          },
          {
            path: 'bookings/result/:bookingCode',
            lazy: () => import('@/pages/booking/BookingResultPage'),
            handle: { fullBleed: true } satisfies FullBleedHandle,
          },
          {
            path: 'account',
            lazy: () => import('@/layouts/AccountLayout'),
            children: [
              { index: true, element: <Navigate to="profile" replace /> },
              { path: 'profile', lazy: () => import('@/pages/account/ProfilePage') },
              { path: 'bookings', lazy: () => import('@/pages/account/BookingHistoryPage') },
              {
                path: 'bookings/:bookingCode',
                lazy: () => import('@/pages/account/CustomerBookingDetailPage'),
              },
            ],
          },
          {
            path: '*',
            lazy: () => import('@/pages/NotFoundPage'),
          },
        ],
      },
      // auth screens are a modal (?auth=…); these paths keep /login and email links working
      ...AUTH_VIEWS.map((view) => ({ path: view, element: <AuthRedirect view={view} /> })),
    ],
  },
]);
