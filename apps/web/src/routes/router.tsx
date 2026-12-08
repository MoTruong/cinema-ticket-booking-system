import { createBrowserRouter } from 'react-router';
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
            path: 'login',
            lazy: () => import('@/pages/LoginPage'),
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
    ],
  },
]);
