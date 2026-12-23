import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { AUTH_VIEWS, AuthRedirect } from '@/components/auth/AuthModal';
import { MainLayout, type FullBleedHandle } from '@/layouts/MainLayout';
import { RootLayout } from '@/layouts/RootLayout';
import { createPlaceholderComponent } from '@/pages/PlaceholderPage';
import { RouteErrorPage } from '@/pages/RouteErrorPage';
import { guestOnlyLoader, requireAuthLoader, rootAuthLoader } from '@/routes/loaders';

/** Application route tree shared by createBrowserRouter and memory-router tests. */
export const routes: RouteObject[] = [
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
            // the poster cover-flow spans the whole viewport; HomeView pads the rest itself
            handle: { fullBleed: true } satisfies FullBleedHandle,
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
            // shortcut: loader tạm gỡ vì ShowtimesPage còn dùng id mock (API trả 400);
            // gắn lại bookingShowtimeLoader khi lịch chiếu chuyển sang GET /showtimes thật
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
          { path: 'cinemas', lazy: () => import('@/pages/admin/AdminCinemasPage') },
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
            path: 'cinemas',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Quản lý cụm rạp',
                'Danh sách và cấu hình cụm rạp toàn hệ thống (Sprint 3).',
              ),
            }),
          },
          {
            path: 'cinemas/:cinemaId/rooms',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Phòng chiếu & Sơ đồ ghế',
                'Quản lý phòng chiếu và sơ đồ ghế theo cụm rạp (Sprint 3).',
              ),
            }),
          },
          {
            path: 'genres',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Quản lý thể loại phim',
                'Danh mục thể loại phim toàn hệ thống (Sprint 3).',
              ),
            }),
          },
          {
            path: 'movies',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Quản lý phim',
                'Danh sách và cấu hình phim chiếu rạp (Sprint 3).',
              ),
            }),
          },
          {
            path: 'pricing',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Cấu hình bảng giá vé',
                'Thiết lập giá vé theo loại ghế và định dạng (Sprint 3).',
              ),
            }),
          },
          {
            path: 'combos',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Quản lý combo bắp nước',
                'Danh mục combo bắp nước bán kèm (Sprint 3).',
              ),
            }),
          },
          {
            path: 'showtimes',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Quản lý suất chiếu (Admin)',
                'Quản lý suất chiếu toàn hệ thống (Sprint 3).',
              ),
            }),
          },
          {
            path: 'bookings',
            lazy: async () => ({
              Component: createPlaceholderComponent(
                'Quản lý đặt chỗ (Admin)',
                'Quản lý đặt chỗ toàn hệ thống (Sprint 3).',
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
];

/** Application Data Router using React Router 8 nested route objects, loaders, and lazy chunks. */
export const router = createBrowserRouter(routes);
