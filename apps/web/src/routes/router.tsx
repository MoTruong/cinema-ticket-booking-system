import { createBrowserRouter, Navigate } from 'react-router';
import { AUTH_VIEWS, AuthRedirect } from '@/components/auth/AuthModal';
import { MainLayout } from '@/layouts/MainLayout';
import { RootLayout } from '@/layouts/RootLayout';
import { createPlaceholderComponent } from '@/pages/PlaceholderPage';
import { RouteErrorPage } from '@/pages/RouteErrorPage';
import {
  bookingShowtimeLoader,
  guestOnlyLoader,
  requireAuthLoader,
  rootAuthLoader,
} from '@/routes/loaders';

/** Application Data Router using React Router 8 nested route objects, loaders, and lazy chunks. */
export const router = createBrowserRouter([
  {
    id: 'root',
    path: '/',
    loader: rootAuthLoader,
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
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Chi tiết phim',
                'Màn hình chi tiết phim và lịch chiếu theo rạp đang được hoàn thiện ở S2-13.',
              ),
            }),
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
            loader: bookingShowtimeLoader,
            lazy: () => import('@/layouts/BookingLayout'),
            children: [
              { index: true, element: <Navigate to="seats" replace /> },
              { path: 'seats', lazy: () => import('@/pages/SeatSelectionPage') },
              {
                path: 'combos',
                lazy: async () => ({
                  Component: createPlaceholderComponent(
                    'Chọn bắp nước',
                    'Màn hình chọn combo bắp nước đang được hoàn thiện ở S2-14.',
                  ),
                }),
              },
              {
                path: 'checkout',
                lazy: async () => ({
                  Component: createPlaceholderComponent(
                    'Kiểm tra & Thông tin đặt vé',
                    'Màn hình checkout đang được hoàn thiện ở S2-14.',
                  ),
                }),
              },
              {
                path: 'payment',
                lazy: async () => ({
                  Component: createPlaceholderComponent(
                    'Thanh toán giả lập',
                    'Màn hình thanh toán đang được hoàn thiện ở S2-14.',
                  ),
                }),
              },
            ],
          },
          {
            path: 'bookings/result/:bookingCode',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Kết quả đặt vé',
                'Màn hình kết quả vé QR đang được hoàn thiện ở S2-14.',
              ),
            }),
          },
          {
            path: 'account',
            loader: requireAuthLoader(['customer', 'staff', 'manager', 'admin']),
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
            path: 'forbidden',
            lazy: () => import('@/pages/ForbiddenPage'),
          },
          {
            path: '*',
            lazy: () => import('@/pages/NotFoundPage'),
          },
        ],
      },
      {
        path: 'staff',
        loader: requireAuthLoader(['staff', 'manager', 'admin']),
        lazy: () => import('@/layouts/OpsLayout'),
        children: [
          { index: true, element: <Navigate to="check-in" replace /> },
          {
            path: 'check-in',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Soát vé QR',
                'Màn hình soát vé cho nhân viên rạp sẽ được triển khai ở Sprint 3.',
              ),
            }),
          },
          {
            path: 'showtimes',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Suất chiếu tại rạp',
                'Danh sách suất chiếu thuộc cụm rạp của nhân viên (Sprint 3).',
              ),
            }),
          },
          {
            path: 'showtimes/:showtimeId/attendees',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Danh sách khán giả',
                'Danh sách khán giả & trạng thái soát vé (Sprint 3).',
              ),
            }),
          },
        ],
      },
      {
        path: 'manager',
        loader: requireAuthLoader(['manager', 'admin']),
        lazy: () => import('@/layouts/OpsLayout'),
        children: [
          { index: true, element: <Navigate to="showtimes" replace /> },
          {
            path: 'showtimes',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Quản lý suất chiếu (Manager)',
                'Màn hình quản lý suất chiếu cụm rạp (Sprint 3).',
              ),
            }),
          },
          {
            path: 'bookings',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Quản lý đặt chỗ (Manager)',
                'Màn hình quản lý đặt chỗ cụm rạp (Sprint 3).',
              ),
            }),
          },
          {
            path: 'reports',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Báo cáo cụm rạp',
                'Báo cáo doanh thu và tỉ lệ lấp đầy cụm rạp (Sprint 3).',
              ),
            }),
          },
        ],
      },
      {
        path: 'admin',
        loader: requireAuthLoader(['admin']),
        lazy: () => import('@/layouts/OpsLayout'),
        children: [
          { index: true, element: <Navigate to="dashboard" replace /> },
          {
            path: 'dashboard',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Tổng quan chuỗi rạp (Admin)',
                'Dashboard quản trị toàn hệ thống (Sprint 3).',
              ),
            }),
          },
          {
            path: 'users',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Quản lý người dùng',
                'Quản lý người dùng và phân quyền cụm rạp (Sprint 3).',
              ),
            }),
          },
        ],
      },
      // auth screens are a modal (?auth=…); these paths keep /login and email links working
      ...AUTH_VIEWS.map((view) => ({
        path: view,
        loader: view === 'verify-email' ? undefined : guestOnlyLoader,
        element: <AuthRedirect view={view} />,
      })),
    ],
  },
]);
