# Kiến trúc Route Tree (React Router 8 Data Router) & Phân bổ State Front-end

Tài liệu thiết kế định tuyến, danh sách màn hình cho **5 vai trò** (`guest`, `customer`, `staff`, `manager`, `admin`), trang **SSR chia sẻ**, và kiến trúc đặt **State** (Server State, URL State, Context + `useReducer`, Local State) cho ứng dụng `@ctbs/web`.

- **Task Jira:** `SCRUM-22` (Epic `SCRUM-10 [Mốc 1] Kiến trúc Frontend`)
- **Tham chiếu bắt buộc:** [AGENT.md](../AGENT.md) & [web-project-short.md](./web-project-short.md)

---

## 1. Nguyên tắc định tuyến: CSR SPA vs SSR Share Page

Theo ràng buộc kiến trúc tại [AGENT.md](../AGENT.md):

1. **Ứng dụng chính (`apps/web`) là SPA render phía client (CSR):**
   - Sử dụng **React Router 8 Data Router** (`createBrowserRouter` + `RouterProvider`) với route object lồng nhau, `loader`, `action`, `ErrorBoundary`, và tách bundle theo route bằng `lazy`.
   - **KHÔNG** dùng Next.js hoặc chế độ full-stack / SSR framework của React Router cho giao diện chính.
2. **Trang SSR chỉ dùng cho đường dẫn chia sẻ:**
   - Phục vụ trực tiếp từ **Dịch vụ lõi (`services/api`)** trên Express 5 (ví dụ `GET /share/movies/:movieId` và `GET /share/showtimes/:showtimeId`).
   - Mục đích: cung cấp HTML hoàn chỉnh ngay từ server để các nền tảng mạng xã hội / công cụ đọc trước liên kết hiển thị thẻ Open Graph (`og:title`, `og:description`, `og:image`), thông tin phim/suất chiếu cơ bản (tiền VND, giờ `Asia/Ho_Chi_Minh`) và nút điều hướng sang trang tương ứng trên SPA (`/movies/:movieId` hoặc `/booking/:showtimeId/seats`).
   - Toàn bộ dữ liệu động nhúng vào HTML SSR phải được **escape** để chống XSS.
3. **Bảo vệ truy cập đa lớp (Chống IDOR):**
   - Route `loader` trên SPA chỉ làm nhiệm vụ **UX guard** (chuyển hướng `/login` hoặc `/forbidden` khi chưa đăng nhập / sai vai trò).
   - Quyền thực thi và kiểm tra sở hữu (`authorize`, `scopeToCinema`, kiểm tra chủ sở hữu đặt chỗ trả `404`) luôn do `services/api` thực thi ở server.

---

## 2. Cây Route lồng nhau (React Router 8 Data Router)

### 2.1. Sơ đồ tổng quan

```text
SPA (@ctbs/web — createBrowserRouter)
│
├── RootLayout (AuthBootstrap + GlobalErrorBoundary + Toast)
│   │
│   ├── MainLayout (Header + MobileNav + Outlet + Footer)
│   │   ├── /                                  (index — Trang chủ: phim đang chiếu / sắp chiếu, tìm nhanh)
│   │   ├── /movies                            (Danh sách phim + autocomplete + bộ lọc URL)
│   │   ├── /movies/:movieId                   (Chi tiết phim + lịch chiếu theo rạp/ngày + nút chia sẻ SSR)
│   │   ├── /showtimes                         (Lịch chiếu tổng hợp theo rạp, ngày, 2D/3D/IMAX, khung giờ)
│   │   ├── /tickets/lookup                    (Tra cứu & hủy vé theo mã đặt chỗ — dành cho guest & nhanh)
│   │   │
│   │   ├── /booking/:showtimeId               (BookingLayout: BookingContext + kiểm tra suất chiếu on_sale)
│   │   │   ├── index -> redirect ./seats
│   │   │   ├── /booking/:showtimeId/seats     (Chọn ghế trực quan + đồng bộ trạng thái ghế liên tục)
│   │   │   ├── /booking/:showtimeId/combos    (Chọn combo bắp nước)
│   │   │   ├── /booking/:showtimeId/checkout  (Kiểm tra thông tin; điền sẵn nếu customer, nhập nếu guest)
│   │   │   └── /booking/:showtimeId/payment   (Thanh toán giả lập qua services/payment)
│   │   │
│   │   ├── /bookings/result/:bookingCode      (Kết quả đặt vé & hiển thị vé điện tử QR)
│   │   │
│   │   └── /account                           (requireRole: customer|staff|manager|admin — AccountLayout)
│   │       ├── index -> redirect ./profile
│   │       ├── /account/profile               (Hồ sơ cá nhân & đổi mật khẩu)
│   │       ├── /account/bookings              (Lịch sử đặt vé của customer)
│   │       └── /account/bookings/:bookingCode (Chi tiết vé QR & hủy vé theo chính sách)
│   │
│   ├── AuthLayout (guestOnlyLoader — redirect nếu đã đăng nhập)
│   │   ├── /login                             (Đăng nhập)
│   │   ├── /register                          (Đăng ký tài khoản)
│   │   ├── /verify-email                      (Xác thực email qua ?token=...)
│   │   ├── /forgot-password                   (Yêu cầu đặt lại mật khẩu)
│   │   └── /reset-password                    (Đặt lại mật khẩu qua ?token=...)
│   │
│   ├── /staff                                 (OpsLayout — requireRole: staff|manager|admin)
│   │   ├── index -> redirect ./check-in
│   │   ├── /staff/check-in                    (Soát vé / quét mã QR tại cụm rạp được gán)
│   │   ├── /staff/showtimes                   (Danh sách suất chiếu thuộc cụm rạp của staff)
│   │   └── /staff/showtimes/:showtimeId/attendees (Danh sách khán giả & trạng thái soát vé)
│   │
│   ├── /manager                               (OpsLayout — requireRole: manager|admin)
│   │   ├── index -> redirect ./showtimes
│   │   ├── /manager/showtimes                 (Quản lý suất chiếu: tạo, gán phòng, đổi trạng thái)
│   │   ├── /manager/bookings                  (Quản lý đặt chỗ thuộc cụm rạp mình)
│   │   └── /manager/reports                   (Báo cáo doanh thu, số vé, tỉ lệ lấp đầy cụm rạp)
│   │
│   ├── /admin                                 (OpsLayout — requireRole: admin)
│   │   ├── index -> redirect ./dashboard
│   │   ├── /admin/dashboard                   (Tổng quan & báo cáo toàn chuỗi rạp)
│   │   ├── /admin/cinemas                     (Quản lý cụm rạp)
│   │   ├── /admin/cinemas/:cinemaId/rooms     (Quản lý phòng chiếu & thiết kế sơ đồ ghế)
│   │   ├── /admin/genres                      (Quản lý thể loại phim)
│   │   ├── /admin/movies                      (Quản lý phim)
│   │   ├── /admin/pricing                     (Cấu hình bảng giá vé)
│   │   ├── /admin/combos                      (Quản lý combo bắp nước)
│   │   ├── /admin/showtimes                   (Quản lý suất chiếu toàn hệ thống)
│   │   ├── /admin/bookings                    (Quản lý đặt chỗ toàn hệ thống)
│   │   └── /admin/users                       (Quản lý người dùng & gán vai trò/cụm rạp)
│   │
│   ├── /forbidden                             (403 — Không có quyền truy cập)
│   └── *                                      (404 — Không tìm thấy trang)

SSR (services/api — nằm ngoài SPA bundle)
├── GET /share/movies/:movieId                 (Trang SSR chia sẻ phim + thẻ OG + link mở SPA)
└── GET /share/showtimes/:showtimeId           (Trang SSR chia sẻ suất chiếu + thẻ OG + link đặt vé SPA)
```

### 2.2. Cấu trúc Route Object chuẩn Data Router

```ts
// Minh họa cấu trúc route object trong apps/web/src/routes/router.tsx
export const routes: RouteObject[] = [
  {
    id: 'root',
    element: <RootLayout />,
    loader: rootAuthLoader, // Khôi phục phiên đăng nhập in-memory qua /auth/refresh (nếu có cookie)
    errorElement: <GlobalErrorPage />,
    children: [
      {
        element: <MainLayout />,
        children: [
          { index: true, lazy: () => import('@/pages/public/HomePage') },
          { path: 'movies', lazy: () => import('@/pages/public/MoviesPage') },
          { path: 'movies/:movieId', lazy: () => import('@/pages/public/MovieDetailPage') },
          { path: 'showtimes', lazy: () => import('@/pages/public/ShowtimesPage') },
          { path: 'tickets/lookup', lazy: () => import('@/pages/public/TicketLookupPage') },
          {
            path: 'booking/:showtimeId',
            loader: bookingShowtimeLoader,
            lazy: () => import('@/layouts/BookingLayout'),
            children: [
              { index: true, element: <Navigate to="seats" replace /> },
              { path: 'seats', lazy: () => import('@/pages/booking/SeatSelectionPage') },
              { path: 'combos', lazy: () => import('@/pages/booking/ComboSelectionPage') },
              { path: 'checkout', lazy: () => import('@/pages/booking/CheckoutPage') },
              { path: 'payment', lazy: () => import('@/pages/booking/PaymentPage') },
            ],
          },
          { path: 'bookings/result/:bookingCode', lazy: () => import('@/pages/booking/BookingResultPage') },
          {
            path: 'account',
            loader: requireAuthLoader(['customer', 'staff', 'manager', 'admin']),
            lazy: () => import('@/layouts/AccountLayout'),
            children: [
              { index: true, element: <Navigate to="profile" replace /> },
              { path: 'profile', lazy: () => import('@/pages/account/ProfilePage') },
              { path: 'bookings', lazy: () => import('@/pages/account/BookingHistoryPage') },
              { path: 'bookings/:bookingCode', lazy: () => import('@/pages/account/CustomerBookingDetailPage') },
            ],
          },
        ],
      },
      {
        loader: guestOnlyLoader,
        lazy: () => import('@/layouts/AuthLayout'),
        children: [
          { path: 'login', lazy: () => import('@/pages/auth/LoginPage') },
          { path: 'register', lazy: () => import('@/pages/auth/RegisterPage') },
          { path: 'verify-email', lazy: () => import('@/pages/auth/VerifyEmailPage') },
          { path: 'forgot-password', lazy: () => import('@/pages/auth/ForgotPasswordPage') },
          { path: 'reset-password', lazy: () => import('@/pages/auth/ResetPasswordPage') },
        ],
      },
      {
        path: 'staff',
        loader: requireAuthLoader(['staff', 'manager', 'admin']),
        lazy: () => import('@/layouts/OpsLayout'),
        children: [
          { index: true, element: <Navigate to="check-in" replace /> },
          { path: 'check-in', lazy: () => import('@/pages/staff/CheckInPage') },
          { path: 'showtimes', lazy: () => import('@/pages/staff/StaffShowtimesPage') },
          { path: 'showtimes/:showtimeId/attendees', lazy: () => import('@/pages/staff/AttendeesPage') },
        ],
      },
      {
        path: 'manager',
        loader: requireAuthLoader(['manager', 'admin']),
        lazy: () => import('@/layouts/OpsLayout'),
        children: [
          { index: true, element: <Navigate to="showtimes" replace /> },
          { path: 'showtimes', lazy: () => import('@/pages/manager/ManagerShowtimesPage') },
          { path: 'bookings', lazy: () => import('@/pages/manager/ManagerBookingsPage') },
          { path: 'reports', lazy: () => import('@/pages/manager/ManagerReportsPage') },
        ],
      },
      {
        path: 'admin',
        loader: requireAuthLoader(['admin']),
        lazy: () => import('@/layouts/OpsLayout'),
        children: [
          { index: true, element: <Navigate to="dashboard" replace /> },
          { path: 'dashboard', lazy: () => import('@/pages/admin/AdminDashboardPage') },
          { path: 'cinemas', lazy: () => import('@/pages/admin/AdminCinemasPage') },
          { path: 'cinemas/:cinemaId/rooms', lazy: () => import('@/pages/admin/AdminRoomsSeatsPage') },
          { path: 'genres', lazy: () => import('@/pages/admin/AdminGenresPage') },
          { path: 'movies', lazy: () => import('@/pages/admin/AdminMoviesPage') },
          { path: 'pricing', lazy: () => import('@/pages/admin/AdminPricingPage') },
          { path: 'combos', lazy: () => import('@/pages/admin/AdminCombosPage') },
          { path: 'showtimes', lazy: () => import('@/pages/admin/AdminShowtimesPage') },
          { path: 'bookings', lazy: () => import('@/pages/admin/AdminBookingsPage') },
          { path: 'users', lazy: () => import('@/pages/admin/AdminUsersPage') },
        ],
      },
      { path: 'forbidden', lazy: () => import('@/pages/errors/ForbiddenPage') },
      { path: '*', lazy: () => import('@/pages/errors/NotFoundPage') },
    ],
  },
];
```

---

## 3. Thiết kế `loader`, `action` & Chiến lược tách Bundle

### 3.1. Danh sách `loader` & `action` chính

| Thành phần | Gắn vào Route | Nhiệm vụ | Tương tác dữ liệu |
| --- | --- | --- | --- |
| `rootAuthLoader` | `root` | Chạy một lần khi khởi động SPA để gọi `POST /auth/refresh` (cookie `HttpOnly`) nếu có phiên cũ, nạp `accessToken` vào **in-memory** của `AuthContext`. | Cập nhật `AuthContext`; không block public route nếu chưa đăng nhập (`401` coi như `guest`). |
| `guestOnlyLoader` | `/login`, `/register`, `/forgot-password` | Kiểm tra trạng thái đăng nhập hiện tại; nếu đã có phiên hợp lệ thì `redirect` theo vai trò (`/` với `customer`, `/staff` với `staff`, `/manager` với `manager`, `/admin` với `admin`). | Đọc `AuthContext` snapshot; giữ ngoại lệ cho `/verify-email` nếu user vừa đăng ký. |
| `requireAuthLoader(roles)` | `/account`, `/staff`, `/manager`, `/admin` | Nếu chưa đăng nhập → `redirect('/login?redirectTo=...')`. Nếu `role` không nằm trong `roles` → `redirect('/forbidden')`. | Đọc từ `AuthContext` / kết quả `rootAuthLoader`. |
| `movieDetailLoader` | `/movies/:movieId` | Prefetch chi tiết phim trước khi render thông qua `queryClient.ensureQueryData(...)`. Nếu API trả `404` → ném `Response` 404 để `ErrorBoundary` hiển thị trang không tìm thấy. | Đồng bộ cache vào TanStack Query 5. |
| `bookingShowtimeLoader` | `/booking/:showtimeId` | Kiểm tra suất chiếu tồn tại và đang ở trạng thái `on_sale` qua `queryClient.ensureQueryData(...)`. Nếu hết hạn hoặc không mở bán → hiển thị thông báo ở `ErrorBoundary` kèm link quay lại lịch chiếu. | Khởi tạo dữ liệu nền cho `BookingLayout`. |
| `lookupTicketLoader` | `/tickets/lookup` | Đọc `bookingCode` trên URL (`?code=...`) nếu người dùng mở từ email để điền sẵn/kích hoạt tra cứu. | Đọc URL `searchParams`. |
| `action` (Data Router) | Các form đơn hoặc tích hợp mutation | Với form có validation phức tạp (`react-hook-form` + `zod`) và optimistic/invalidation (`TanStack Query`), ưu tiên `useMutation` kết hợp `queryClient.invalidateQueries`; chỉ dùng `action` của router cho các thao tác điều hướng thuần (ví dụ logout redirect về `/`). | Tránh trùng lặp logic caching giữa Router `action` và TanStack Query. |

### 3.2. Chiến lược Code-Splitting (`lazy`) & Ngưỡng hiệu năng

- Mọi route nhánh con dùng `lazy: () => import(...)` của React Router 8 để Vite tách chunk tự động:
  - Chunk lõi ban đầu chỉ gồm: `RootLayout`, `MainLayout`, `AuthContext`, `QueryClient`, `HomePage` → đảm bảo **initial bundle ≤ 250 KB (gzip)**.
  - Nhóm trang đặt vé (`SeatSelectionPage`, `BookingLayout`) tải riêng khi vào `/booking/:showtimeId`.
  - Nhóm `Staff`, `Manager`, `Admin` và thư viện biểu đồ `Recharts` chỉ tải khi người dùng có vai trò tương ứng truy cập.
- Tất cả ảnh poster dùng `loading="lazy"` và giữ cố định `aspect-[2/3]` để tránh CLS (Cumulative Layout Shift).
