# Kiến trúc Route Tree (React Router 8 Data Router) & Phân bổ State Front-end

Tài liệu thiết kế định tuyến, danh sách màn hình cho **5 vai trò** (`guest`, `customer`, `staff`, `manager`, `admin`), trang **SSR chia sẻ**, và kiến trúc đặt **State** (Server State, URL State, Context + `useReducer`, Local State) cho ứng dụng `@ctbs/web`.

- **Task Jira:** `SCRUM-22` (Epic `SCRUM-10`), cập nhật nghiệm thu tại `SCRUM-82` (`S3-32`)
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
│   │   ├── /policies                          (Chính sách & điều khoản đặt/hủy vé)
│   │   │
│   │   └── /account                           (requireRole: customer|staff|manager|admin — AccountLayout)
│   │       ├── index -> redirect ./profile
│   │       ├── /account/profile               (Hồ sơ cá nhân & đổi mật khẩu)
│   │       ├── /account/bookings              (Lịch sử đặt vé của customer)
│   │       └── /account/bookings/:bookingCode (Chi tiết vé QR & hủy vé theo chính sách)
│   │
│   ├── AuthModal / AuthRedirect (`?auth=login|register|forgot-password|reset-password|verify-email`)
│   │   ├── /login                             (Điều hướng về `/?auth=login`)
│   │   ├── /register                          (Điều hướng về `/?auth=register`)
│   │   ├── /verify-email                      (Xác thực email qua `?token=...`)
│   │   ├── /forgot-password                   (Điều hướng về `/?auth=forgot-password`)
│   │   └── /reset-password                    (Đặt lại mật khẩu qua `?token=...`)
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

- Mọi route nhánh con dùng `lazy: () => import(...)` của React Router 8 để Vite tách chunk tự động (đo thực tế trên `main` qua `npm --prefix apps/web run build`):
  - **Initial bundle (tải lần đầu):** `index.js` (`185,00 KB` gzip) + `rolldown-runtime.js` (`0,44 KB` gzip) + `index.css` (`12,36 KB` gzip) = **`197,80 KB` gzip** → **đạt ngưỡng `<= 250 KB` (gzip)**.
  - Nhóm trang đặt vé (`SeatSelectionPage` `4,44 KB`, `ComboSelectionPage` `3,34 KB`, `CheckoutPage` `3,41 KB`, `PaymentPage` `3,75 KB` gzip) tải riêng khi vào `/booking/:showtimeId`.
  - Nhóm `Staff`, `Manager`, `Admin` và thư viện biểu đồ `Recharts` (`ReportsPage` `141,20 KB` gzip) chỉ tải khi người dùng có vai trò tương ứng truy cập.
- Tất cả ảnh poster dùng `loading="lazy"` và giữ cố định `aspect-[2/3]` để tránh CLS (Cumulative Layout Shift).

---

## 4. Danh sách màn hình theo 5 vai trò & trang SSR

> Quy ước hiển thị chung trên mọi màn hình (theo [AGENT.md](../AGENT.md)): UI tiếng Việt có dấu; định dạng qua `Intl` theo múi giờ `Asia/Ho_Chi_Minh` (`95.000 ₫`, `20/12/2026`, `19:30`); trang khách hàng thiết kế **mobile-first** chuẩn tại `360px`, `768px`, `1280px`; trang vận hành/quản trị dùng tốt từ `768px` trở lên.

### 4.1. Nhóm Public & Guest (Khách vãng lai — `guest` và mọi vai trò)

| Mã | Tên màn hình | Route | Chức năng & Thành phần chính | Responsive |
| --- | --- | --- | --- | --- |
| `SCR-01` | Trang chủ | `/` | Banner phim nổi bật, tab Phim đang chiếu / Sắp chiếu, thanh tìm nhanh (autocomplete). | 360 / 768 / 1280 |
| `SCR-02` | Danh sách & Tìm kiếm phim | `/movies` | Tìm kiếm autocomplete, bộ lọc theo cụm rạp, ngày chiếu, định dạng (`2D`, `3D`, `IMAX`), khung giờ; phân trang. | 360 / 768 / 1280 |
| `SCR-03` | Chi tiết phim & Lịch chiếu | `/movies/:movieId` | Poster (`loading="lazy"`, kích thước cố định), thông tin phim, trailer, chọn ngày/rạp để xem suất chiếu, nút chia sẻ (link SSR). | 360 / 768 / 1280 |
| `SCR-04` | Lịch chiếu tổng hợp | `/showtimes` | Xem suất chiếu theo rạp, ngày, định dạng và khung giờ; chọn nhanh để vào đặt vé. | 360 / 768 / 1280 |
| `SCR-05` | Chọn ghế | `/booking/:showtimeId/seats` | `SeatMap` (ghế thường, VIP, ghế đôi), đồng bộ trạng thái ghế liên tục, kiểm tra quy tắc không để trống ghế lẻ, đếm ngược giữ ghế. | 360 / 768 / 1280 |
| `SCR-06` | Chọn bắp nước | `/booking/:showtimeId/combos` | Danh sách combo bắp nước, tăng/giảm số lượng, tóm tắt tạm tính bên cạnh. | 360 / 768 / 1280 |
| `SCR-07` | Kiểm tra & Thông tin đặt vé | `/booking/:showtimeId/checkout` | Rà soát ghế/combo/tổng tiền; `guest` nhập họ tên, email, SĐT; `customer` được điền sẵn từ hồ sơ; đồng ý chính sách trước khi thanh toán. | 360 / 768 / 1280 |
| `SCR-08` | Thanh toán giả lập | `/booking/:showtimeId/payment` | Chuyển hướng/xác nhận qua dịch vụ thanh toán giả lập (`services/payment`), xử lý thành công/thất bại/hết giờ giữ ghế. | 360 / 768 / 1280 |
| `SCR-09` | Kết quả đặt vé & Vé điện tử | `/bookings/result/:bookingCode` | Trạng thái thanh toán, mã đặt chỗ, mã QR vé điện tử, hướng dẫn nhận email từ Mailpit. | 360 / 768 / 1280 |
| `SCR-10` | Tra cứu & Hủy vé (Guest) | `/tickets/lookup` | Nhập mã đặt chỗ + email/SĐT xác minh, xem thông tin vé đã **che bớt (mask)** dữ liệu cá nhân, hủy vé (có hộp thoại xác nhận). | 360 / 768 / 1280 |

### 4.2. Nhóm Xác thực (`guest` chưa đăng nhập)

| Mã | Tên màn hình | Route | Chức năng & Thành phần chính | Responsive |
| --- | --- | --- | --- | --- |
| `SCR-11` | Đăng nhập | `/login` | Form `react-hook-form` + `zod`, hiển thị lỗi từ server cạnh trường nhập/alert, link quên mật khẩu & đăng ký. | 360 / 768 / 1280 |
| `SCR-12` | Đăng ký tài khoản | `/register` | Đăng ký `customer` mới, kiểm tra mật khẩu mạnh, thông báo kiểm tra email xác thực. | 360 / 768 / 1280 |
| `SCR-13` | Xác thực email | `/verify-email` | Đọc `token` từ URL, tự động gửi xác thực và hiển thị kết quả + nút đăng nhập. | 360 / 768 / 1280 |
| `SCR-14` | Quên mật khẩu | `/forgot-password` | Nhập email nhận liên kết đặt lại mật khẩu. | 360 / 768 / 1280 |
| `SCR-15` | Đặt lại mật khẩu | `/reset-password` | Đọc `token` từ URL, nhập mật khẩu mới và xác nhận. | 360 / 768 / 1280 |

### 4.3. Nhóm Khách hàng (`customer`)

> Bao gồm toàn bộ màn hình `guest` (`SCR-01` → `SCR-10`) cộng thêm các màn hình tài khoản riêng tư:

| Mã | Tên màn hình | Route | Chức năng & Thành phần chính | Responsive |
| --- | --- | --- | --- | --- |
| `SCR-16` | Hồ sơ cá nhân & Đổi mật khẩu | `/account/profile` | Xem/cập nhật họ tên, SĐT; đổi mật khẩu (thu hồi toàn bộ refresh token cũ ở server). | 360 / 768 / 1280 |
| `SCR-17` | Lịch sử đặt vé | `/account/bookings` | Danh sách đặt vé phân trang, lọc trạng thái (`pending`, `paid`, `cancelled`, `checked_in`). | 360 / 768 / 1280 |
| `SCR-18` | Chi tiết vé & Hủy vé | `/account/bookings/:bookingCode` | Xem chi tiết ghế, combo, mã QR vé điện tử, thao tác hủy vé theo chính sách (có xác nhận). | 360 / 768 / 1280 |

### 4.4. Nhóm Nhân viên rạp (`staff` — giới hạn trong 1 cụm rạp được gán)

| Mã | Tên màn hình | Route | Chức năng & Thành phần chính | Responsive |
| --- | --- | --- | --- | --- |
| `SCR-19` | Soát vé (Check-in) | `/staff/check-in` | Nhập hoặc quét mã vé/mã QR, đối chiếu suất chiếu thuộc cụm rạp của nhân viên, xác nhận check-in (xử lý lỗi vé đã dùng / sai rạp / chưa thanh toán). | ≥ 768 (hỗ trợ 360 cho máy quét cầm tay) |
| `SCR-20` | Suất chiếu cụm rạp (Staff) | `/staff/showtimes` | Danh sách suất chiếu thuộc cụm rạp mình theo ngày, tìm kiếm & lọc, đi tới danh sách khán giả. | ≥ 768 |
| `SCR-21` | Danh sách khán giả suất chiếu | `/staff/showtimes/:showtimeId/attendees` | `DataTable` danh sách người đặt vé, số ghế, trạng thái check-in theo suất chiếu. | ≥ 768 |

### 4.5. Nhóm Quản lý rạp (`manager` — giới hạn trong 1 cụm rạp được gán)

> `manager` có thể truy cập các màn hình nghiệp vụ của `staff` (`SCR-19` → `SCR-21`) và các màn hình quản lý cụm rạp:

| Mã | Tên màn hình | Route | Chức năng & Thành phần chính | Responsive |
| --- | --- | --- | --- | --- |
| `SCR-22` | Quản lý & Vận hành suất chiếu | `/manager/showtimes` | Tạo suất chiếu thuộc cụm rạp mình, gán phòng chiếu, chuyển trạng thái vòng đời (`draft` → `on_sale` → `started` → `completed` / `cancelled`). | ≥ 768 |
| `SCR-23` | Quản lý đặt chỗ cụm rạp | `/manager/bookings` | `DataTable` tra cứu đặt chỗ của cụm rạp mình, lọc theo ngày/phim/trạng thái, phân trang. | ≥ 768 |
| `SCR-24` | Báo cáo cụm rạp | `/manager/reports` | Biểu đồ `Recharts` doanh thu, số vé bán, tỉ lệ lấp đầy theo phim và theo thời gian thuộc cụm rạp mình. | ≥ 768 |

### 4.6. Nhóm Quản trị viên (`admin` — toàn hệ thống)

| Mã | Tên màn hình | Route | Chức năng & Thành phần chính | Responsive |
| --- | --- | --- | --- | --- |
| `SCR-25` | Bảng điều khiển & Báo cáo hệ thống | `/admin/dashboard` | Thống kê tổng doanh thu, số vé bán, tỉ lệ lấp đầy theo phim, theo cụm rạp và theo khoảng thời gian (`Recharts`). | ≥ 768 |
| `SCR-26` | Quản lý cụm rạp | `/admin/cinemas` | CRUD cụm rạp (tên, địa chỉ, thành phố, trạng thái hoạt động). | ≥ 768 |
| `SCR-27` | Quản lý phòng chiếu & Sơ đồ ghế | `/admin/cinemas/:cinemaId/rooms` | CRUD phòng chiếu (`2D`, `3D`, `IMAX`), trình thiết kế/chỉnh sửa sơ đồ ghế (thường, VIP, ghế đôi, lối đi). | ≥ 768 |
| `SCR-28` | Quản lý thể loại phim | `/admin/genres` | CRUD danh mục thể loại phim. | ≥ 768 |
| `SCR-29` | Quản lý phim | `/admin/movies` | CRUD phim (tiêu đề, thời lượng, phân loại độ tuổi, ngày khởi chiếu, poster, trạng thái). | ≥ 768 |
| `SCR-30` | Cấu hình bảng giá vé | `/admin/pricing` | Cấu hình giá vé theo loại ghế (`standard`, `vip`, `couple`), định dạng phòng chiếu, ngày thường/cuối tuần/khung giờ. | ≥ 768 |
| `SCR-31` | Quản lý combo bắp nước | `/admin/combos` | CRUD combo bắp nước (tên, mô tả, đơn giá VND, trạng thái mở bán). | ≥ 768 |
| `SCR-32` | Quản lý suất chiếu toàn hệ thống | `/admin/showtimes` | Xem, tạo, cập nhật trạng thái suất chiếu trên tất cả cụm rạp. | ≥ 768 |
| `SCR-33` | Quản lý đặt chỗ toàn hệ thống | `/admin/bookings` | `DataTable` tìm kiếm, lọc và xem chi tiết đặt chỗ toàn chuỗi rạp. | ≥ 768 |
| `SCR-34` | Quản lý người dùng & Phân quyền | `/admin/users` | CRUD/khóa tài khoản, gán vai trò (`customer`, `staff`, `manager`, `admin`) và gán cụm rạp cho `staff`/`manager`. | ≥ 768 |

### 4.7. Nhóm Trang lỗi & Trang SSR chia sẻ

| Mã | Tên màn hình | Route | Vị trí phục vụ | Chức năng chính |
| --- | --- | --- | --- | --- |
| `SCR-35` | Không có quyền truy cập (403) | `/forbidden` | SPA (`apps/web`) | Thông báo thiếu quyền và nút quay về trang phù hợp vai trò. |
| `SCR-36` | Không tìm thấy trang (404) | `*` | SPA (`apps/web`) | Thông báo đường dẫn không tồn tại và nút về trang chủ `/`. |
| `SCR-SSR-01` | Trang chia sẻ phim / suất chiếu | `/share/movies/:movieId`, `/share/showtimes/:showtimeId` | **SSR (`services/api`)** | Render HTML từ server có thẻ Open Graph (`og:*`), thoát chuỗi chống XSS, kèm nút CTA mở sang trang chi tiết/đặt vé trên SPA. |

---

## 5. Kiến trúc đặt State (Server State, URL, Context, Local)

Mọi dữ liệu trên Front-end được phân tách nghiêm ngặt thành **4 lớp** theo đúng yêu cầu kiến trúc trong [web-project-short.md](./web-project-short.md) và [AGENT.md](../AGENT.md).

### 5.1. Nguyên tắc phân loại 4 nơi lưu State

| Loại State | Công cụ lưu trữ | Dữ liệu thuộc phạm vi | Lý do kỹ thuật & Ràng buộc |
| --- | --- | --- | --- |
| **1. Server State** | **TanStack Query 5** (`useQuery`, `useMutation`, `queryClient`) | Danh sách phim, chi tiết phim, gợi ý autocomplete, cụm rạp, lịch chiếu, sơ đồ ghế & trạng thái ghế (`available`/`held`/`booked`), danh sách combo, kết quả tra cứu vé, lịch sử đặt vé, danh sách khán giả, dữ liệu quản trị & báo cáo. | Cache tự động, dedupe request, tránh gọi API dư thừa. Riêng màn hình chọn ghế dùng `refetchInterval` (ví dụ 5–10 giây) + `refetchOnWindowFocus` để đồng bộ trạng thái ghế liên tục. Sau mutation (`holdSeats`, `createBooking`, `cancelBooking`, `checkIn`) thực hiện `invalidateQueries` đúng `queryKey`. |
| **2. URL State** | **React Router 8** (`useParams`, `useSearchParams`) | Path params: `movieId`, `showtimeId`, `bookingCode`, `cinemaId`.<br>Query params: `q`, `cinemaId`, `date`, `format` (`2D`/`3D`/`IMAX`), `timeSlot`, `status`, `page`, `pageSize` (luôn `<= 100`), `sort`, `redirectTo`, `token` (verify/reset). | Giữ nguyên trạng thái tìm kiếm/lọc khi tải lại trang (F5), hỗ trợ nút Back/Forward của trình duyệt và chia sẻ đường dẫn. |
| **3. Context + `useReducer` (Mẫu Flux)** | **React Context API + `useReducer`** | **a) `AuthContext`**: `accessToken` (**chỉ lưu in-memory**), `user` (`id`, `fullName`, `email`, `role`, `cinemaId`), `status` (`idle` / `authenticated` / `unauthenticated`).<br>**b) `BookingContext`**: `showtimeId`, `holdId`, `holdExpiresAt`, `selectedSeats[]`, `selectedCombos[]`, `guestContact`, `step` (`seats` / `combos` / `checkout` / `payment`). | **Bảo mật bắt buộc**: `accessToken` (hạn 15 phút) tuyệt đối **không** lưu `localStorage`/`sessionStorage`; khi F5 sẽ gọi `/auth/refresh` (cookie `HttpOnly`, `SameSite=Strict`).<br>`BookingContext` dùng reducer thuần khiết theo mẫu Flux để tách logic tính tạm tính / đồng bộ giữ ghế và dễ viết unit test Vitest (`>= 8` test cases). |
| **4. Local State** | **`useState`**, **`useRef`**, **`react-hook-form` + `zod`** | Đóng/mở `Sheet` mobile nav, trạng thái mở `Dialog` xác nhận hủy vé/xóa bản ghi, hover/focus ghế trên `SeatMap`, bộ đếm ngược UI từng giây (`countdown` tính từ `holdExpiresAt`), giá trị các trường form trước khi submit. | Phạm vi cục bộ trong 1 component/form, không gây re-render toàn cây ứng dụng. |

### 5.2. Chi tiết luồng dữ liệu cho 2 Context trọng tâm

#### A. `AuthContext` (`apps/web/src/contexts/auth-context.tsx`)
- **State:**
  - `accessToken: string | null` (in-memory only)
  - `user: AuthUser | null` (`id`, `email`, `fullName`, `phone`, `role`, `cinemaId`)
  - `isBootstrapped: boolean`
- **Actions:** `SESSION_RESTORED`, `LOGIN_SUCCESS`, `TOKEN_REFRESHED`, `PROFILE_UPDATED`, `LOGOUT`.
- **Cơ chế hoạt động:**
  - Khi app khởi chạy (`rootAuthLoader` hoặc `AuthProvider`), gọi `POST /auth/refresh` với `credentials: 'include'`. Nếu hợp lệ → lưu `accessToken` mới vào state in-memory.
  - Mọi API client request đính kèm header `Authorization: Bearer <accessToken>`. Nếu nhận `401`, interceptor tự động thử `POST /auth/refresh` 1 lần (single-flight lock tránh gọi trùng) trước khi chuyển `LOGOUT`.

#### B. `BookingContext` (`apps/web/src/contexts/booking-context.tsx`)
- **Lưu trữ theo phiên tab (`sessionStorage`):** Đồng bộ theo khóa `ctbs.booking:<showtimeId>` để thao tác `F5` trên `/booking/:showtimeId/*` giữ nguyên ghế đang giữ, combo, thông tin liên hệ và phiên chờ thanh toán; tự xóa qua `clearPersistedBookingState(showtimeId)` khi hoàn tất hoặc hủy rời luồng.
- **State:**
  - `showtimeId: string | null`
  - `selectedSeats: SelectedSeat[]` (`seatId`, `code`, `type`, `unitPrice`)
  - `holdId: string | null`
  - `holdExpiresAt: string | null` (ISO timestamp từ server)
  - `selectedCombos: Record<string, { comboId: string; name: string; unitPrice: number; quantity: number }>`
  - `guestContact: { fullName: string; email: string; phone: string } | null`
  - `pendingBooking: { bookingCode: string; paymentUrl: string | null; paymentCheckoutToken: string | null; guestManageToken: string | null } | null`
- **Actions (Flux):**
  - `INIT_SHOWTIME` — Đặt lại giỏ đặt vé nếu đổi sang `showtimeId` khác.
  - `TOGGLE_SEAT` — Thêm/bỏ ghế chọn trên UI trước hoặc sau khi giữ ghế.
  - `SEATS_HELD` — Lưu `holdId` và `holdExpiresAt` do server trả về.
  - `SYNC_SEAT_CONFLICT` — Loại bỏ ghế vừa bị người khác đặt/giữ khi server polling báo xung đột.
  - `SET_COMBO_QUANTITY` — Cập nhật số lượng bắp nước (`>= 0`).
  - `SET_GUEST_CONTACT` — Lưu thông tin liên hệ trước bước thanh toán.
  - `SET_PENDING_BOOKING` — Lưu thông tin phiên thanh toán khi tạo đơn.
  - `RESET_BOOKING` — Xóa sạch phiên đặt vé sau khi thanh toán xong hoặc hết hạn giữ ghế.

---

## 6. Ma trận đặt State theo nhóm màn hình & Luồng Flux Đặt vé

### 6.1. Ma trận đặt State theo nhóm màn hình

| Nhóm màn hình | Server State (TanStack Query) | URL State (Router) | Context (`useReducer`) | Local State (`useState` / RHF) |
| --- | --- | --- | --- | --- |
| Tìm kiếm & Lịch chiếu (`SCR-01`–`04`) | `movies`, `autocomplete`, `cinemas`, `showtimes` | `q`, `cinemaId`, `date`, `format`, `timeSlot`, `page`, `movieId` | `AuthContext` (hiển thị header) | Mở/đóng dropdown autocomplete, drawer lọc mobile |
| Luồng Đặt vé (`SCR-05`–`09`) | `showtimeDetail`, `seatMap` (polling), `combos`, `bookingResult` | `:showtimeId`, `:bookingCode` | `BookingContext` (ghế, `holdId`, combo, guest info), `AuthContext` (tự điền thông tin `customer`) | `react-hook-form` (`checkout`), modal xác nhận rời trang, timer hiển thị từng giây |
| Tra cứu & Tài khoản (`SCR-10`, `16`–`18`) | `lookupResult`, `profile`, `myBookings`, `bookingDetail` | `bookingCode`, `status`, `page`, `pageSize` | `AuthContext` (cập nhật profile / logout khi đổi mật khẩu) | `react-hook-form` (profile, đổi mật khẩu, tra cứu), dialog xác nhận hủy vé |
| Auth (`SCR-11`–`15`) | Mutation (`login`, `register`, `verify`, `reset`) | `redirectTo`, `token` | `AuthContext` (nạp session sau login) | `react-hook-form` + `zod`, hiện/ẩn mật khẩu |
| Staff / Manager / Admin (`SCR-19`–`34`) | `attendees`, `showtimes`, `bookings`, `reports`, `cinemas`, `rooms`, `movies`, `pricing`, `combos`, `users` | `cinemaId`, `showtimeId`, `date`, `status`, `q`, `page`, `pageSize`, `sort` | `AuthContext` (vai trò & `cinemaId` mặc định) | Form tạo/sửa (`react-hook-form` + `zod`), modal xác nhận xóa/đổi trạng thái, state editor sơ đồ ghế |

### 6.2. Sơ đồ luồng dữ liệu Flux của luồng Đặt vé (`SCR-05` → `SCR-09`)

```mermaid
flowchart LR
    URL["URL State (:showtimeId)"] --> Loader["bookingShowtimeLoader"]
    Loader --> TQ["TanStack Query 5 (showtime, seatMap polling, combos)"]
    TQ --> UI["UI Components (SeatMap, ComboList, CheckoutForm)"]
    UI -- "User Action (dispatch)" --> Reducer["bookingReducer (Flux)"]
    Reducer --> Ctx["BookingContext (selectedSeats, holdId, combos)"]
    Ctx --> UI
    UI -- "useMutation (holdSeats / createBooking)" --> API["services/api & services/payment"]
    API -- "Invalidate & Sync" --> TQ
    API -- "SEATS_HELD / RESET_BOOKING" --> Reducer
```
