import { createBrowserRouter } from 'react-router';
import { AUTH_VIEWS, AuthRedirect } from '@/components/auth/AuthModal';
import { MainLayout } from '@/layouts/MainLayout';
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
            children: [{ path: 'seats', lazy: () => import('@/pages/SeatSelectionPage') }],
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
