# Bằng chứng Kiến trúc & Chất lượng Web (`SCRUM-82` / `S3-32`)

Tài liệu tổng hợp bằng chứng kiến trúc Frontend, đo đạc kích thước bundle, đối chiếu CSR vs SSR, khả năng truy cập (WCAG AA), biểu mẫu và đáp ứng đa màn hình của ứng dụng `@ctbs/web` trên nhánh `main` (`eb10375`).

---

## 1. Chốt Kiến trúc Route, Component, Flux & State

Chi tiết đầy đủ được cập nhật đồng bộ tại:
- [`docs/frontend-route-tree.md`](./frontend-route-tree.md)
- [`docs/csr-vs-ssr-boundary.md`](./csr-vs-ssr-boundary.md)

Tóm tắt phân bổ 4 tầng state trên `@ctbs/web`:
1. **Server State (`TanStack Query 5`):** Danh sách/chi tiết phim, lịch chiếu, sơ đồ ghế (polling), combo, chi tiết đơn hàng, báo cáo và danh sách quản trị (`staff`/`manager`/`admin`).
2. **URL State (`React Router 8 Data Router`):** `:movieId`, `:showtimeId`, `:bookingCode`, `:cinemaId`, và query params lọc/phân trang (`q`, `cinemaId`, `showtimeId`, `date`, `format`, `timeSlot`, `status`, `page`, `pageSize`, `code`, `token`, `?auth=...`).
3. **Global / Flow Context (`useReducer`):**
   - `AuthContext`: giữ `accessToken` **thuần in-memory** (`auth-token-store.ts`), tuyệt đối không ghi vào `localStorage`/`sessionStorage`; khôi phục phiên qua cookie `HttpOnly` (`POST /auth/refresh`, single-flight lock).
   - `BookingContext` (`booking-reducer.ts`): quản lý giỏ vé theo luồng Flux (`INIT_SHOWTIME`, `TOGGLE_SEAT`, `SEATS_HELD`, `SYNC_SEAT_CONFLICT`, `SET_COMBO_QUANTITY`, `SET_GUEST_CONTACT`, `SET_PENDING_BOOKING`, `RESET_BOOKING`) và đồng bộ `sessionStorage` theo `ctbs.booking:<showtimeId>` để giữ nguyên trạng thái khi `F5` trên `/booking/:showtimeId/*`, tự xóa qua `clearPersistedBookingState(showtimeId)` khi hoàn tất hoặc hủy rời luồng.
4. **Local State & Biểu mẫu (`useState` + `React Hook Form` + `Zod`):** Toàn bộ form đăng nhập, đăng ký, thông tin khách đặt vé (`CheckoutPage`), tra cứu vé (`TicketLookupPage`), hồ sơ & đổi mật khẩu (`ProfilePage`), và CRUD quản trị (`AdminMoviesPage`, `AdminPricingPage`, `AdminCombosPage`, `AdminGenresPage`, `AdminCinemasPage`, `RoomsPage`, `UsersPage`, `ShowtimesPage`) đều dùng `react-hook-form` + `@hookform/resolvers/zod` (`useFormMutation`).

---

## 2. Kết quả Build & Dung lượng JS/CSS Tải lần đầu

### Phương pháp đo
Chạy build production trên `@ctbs/web` (`tsc -p tsconfig.json --noEmit && vite build`, Vite v8.4.1 / Rolldown) trực tiếp trên `main`:

```bash
npm --prefix apps/web run build
```

### Kết quả đo thực tế (`apps/web/dist/`)

| Tài nguyên tải lần đầu (Initial Load) | Kích thước Raw | Kích thước Gzip | Ngưỡng mục tiêu | Kết luận |
| --- | --- | --- | --- | --- |
| `dist/index.html` | `0,63 kB` | `0,40 kB` | — | — |
| `dist/assets/index-PNBw6-Wd.js` | `601,14 kB` | `185,00 kB` | — | — |
| `dist/assets/rolldown-runtime-BLXQ4ufn.js` | `0,77 kB` | `0,44 kB` | — | — |
| `dist/assets/index-XKKislh2.css` | `66,54 kB` | `12,36 kB` | — | — |
| **Tổng JS + CSS tải lần đầu** | **`668,45 kB`** | **`197,80 kB`** | **`<= 250 KB` gzip** | **Đạt** |

### Các Route Chunk Tách Riêng (`lazy`) Tiêu biểu
Nhờ tách route bằng `lazy: () => import(...)` trong `apps/web/src/routes/router.tsx`, các thành phần nặng không nằm trong initial bundle:
- `HomePage`: `14,00 kB` raw / **`4,95 kB` gzip**
- `MovieDetailPage`: `12,66 kB` raw / **`4,54 kB` gzip**
- `SeatSelectionPage`: `12,19 kB` raw / **`4,44 kB` gzip**
- `TicketLookupPage`: `16,60 kB` raw / **`5,96 kB` gzip**
- `TicketQrCode` (QR generator): `24,10 kB` raw / **`9,18 kB` gzip**
- `ReportsPage` (chứa `Recharts`): `502,58 kB` raw / **`141,20 kB` gzip** (chỉ tải khi `manager`/`admin` mở trang báo cáo/dashboard)

---

## 3. So sánh CSR vs SSR trên cùng một bộ phim

### Phương pháp đo
Đo trên cùng bộ phim `SPIDER-MAN: BEYOND THE SPIDER-VERSE` (`id = 2f38267d-3081-4955-b8af-948552e77d18`) ở môi trường Docker Compose local (`localhost:3000`, cùng điều kiện mạng loopback):

```bash
curl -s -o /tmp/ssr-movie.html -w "status=%{http_code} size=%{size_download}B ttfb=%{time_starttransfer}s total=%{time_total}s\n" "http://localhost:3000/share/movies/2f38267d-3081-4955-b8af-948552e77d18"
curl -s -o /tmp/csr-movie.json -w "status=%{http_code} size=%{size_download}B ttfb=%{time_starttransfer}s total=%{time_total}s\n" "http://localhost:3000/api/v1/movies/2f38267d-3081-4955-b8af-948552e77d18"
```

### Bảng đối chiếu

| Tiêu chí | CSR (`/movies/:id` — SPA) | SSR (`/share/movies/:id` — Express 5) |
| --- | --- | --- |
| **HTML phản hồi đầu tiên** | `630 B` (`0,40 kB` gzip) — vỏ `<div id="root"></div>`, `<title>` tĩnh | `3.846 B` HTML5 đầy đủ thông tin phim, giá từ `120.000 ₫`, nút mở SPA |
| **Open Graph / Preview Link** | Không có thẻ `og:*` động theo phim khi crawler không chạy JS | Có sẵn `<title>`, `og:type`, `og:title`, `og:description`, `og:image`, `og:url` |
| **Yêu cầu tải JS để render** | Cần `197,80 kB` gzip (initial) + `MovieDetailPage` (`4,54 kB`) + `useQuery` (`2,95 kB`) + API JSON (`1.141 B`, `3,2 ms`) | **0 KB JS** phía client; render ngay sau `43,3 ms` (`TTFB = 43,2 ms`) |
| **An toàn XSS & Cache** | React auto-escape; token giữ in-memory | `escapeHtml(...)` + `sanitizeHttpUrl(...)` + Helmet CSP (`script-src 'none'`) |

---

## 4. Kiểm thử Tự động Web (`Vitest` & `RTL`)

Chạy toàn bộ unit/component test của `@ctbs/web` trên `main`:

```bash
npm --prefix apps/web test
```

- **Kết quả:** **36/36 test files passed, 197/197 tests passed** (bao gồm `route-loaders`, `ops-routing`, `auth-session`, `form-errors`, `AdminTable`, `SeatMap`, `BookingFlowPages`, `PaymentPage`, `TicketLookupPage`, `HomeView`, `MoviesPage`, `AdminCatalogPages`, `RoomsPage`, `UsersPage`, `ReportsPage`, `ShowtimesPage`, `BookingsPage`, `CheckInPage`).
- `npm run lint`: **0 errors**.
- `npm --prefix apps/web run typecheck`: **Pass**.

---

## 5. Kiểm tra Chất lượng UI, WCAG AA, Bàn phím & Responsive

### 5.1. Rà soát kỹ thuật trong mã nguồn
- **Ngữ nghĩa HTML & A11y:** Các modal dùng phần tử `<dialog>` chuẩn (`Dialog.tsx`, `AuthModal.tsx`), bảng dữ liệu dùng `<table>`/`<thead>`/`<tbody>`/`<th scope>`, form có `<label>` gắn `htmlFor`/`id`, thông báo lỗi dùng `role="alert"`, nút điều hướng có `aria-label` và `focus-visible` ring.
- **Biểu mẫu (Forms):** Kiểm tra đầu vào bằng Zod schema + `react-hook-form`, hiển thị lỗi tiếng Việt rõ ràng cạnh từng trường và chặn gửi lặp khi `isPending`.
- **Chống nhảy layout (CLS):** Ảnh poster dùng khung tỷ lệ cố định `aspect-[2/3]` với `loading="lazy"`; bảng phân trang (`AdminTable`) giữ chiều cao/độ rộng cột ổn định giữa các trang.

### 5.2. Đối chiếu Responsive, Bàn phím & Ảnh chụp màn hình thực tế

Đã kiểm tra trực tiếp bằng Playwright + Google Chrome trên bản dựng đang chạy tại `http://localhost:5173`:

| Màn hình / Kịch bản | Kích thước | `scrollWidth / clientWidth` | Trạng thái | Ảnh đính kèm |
| --- | --- | --- | --- | --- |
| Trang chủ (`/`) — Mobile | `360 × 800` | `360 / 360` | Không tràn ngang | ![Trang chủ 360px](./web/screenshots/home-360.png) |
| Trang chủ (`/`) — Tablet | `768 × 1024` | `768 / 768` | Không tràn ngang | ![Trang chủ 768px](./web/screenshots/home-768.png) |
| Trang chủ (`/`) — Desktop | `1280 × 800` | `1280 / 1280` | Không tràn ngang | ![Trang chủ 1280px](./web/screenshots/home-1280.png) |
| Chi tiết phim (`/movies/:id`) | `1280 × 800` | `1280 / 1280` | Không tràn ngang | ![Chi tiết phim 1280px](./web/screenshots/movie-detail-1280.png) |
| Chọn ghế — Mobile | `360 × 800` | `360 / 360` | Không tràn ngang | ![Chọn ghế 360px](./web/screenshots/seats-360.png) |
| Chọn ghế — Desktop | `1280 × 800` | `1280 / 1280` | Không tràn ngang | ![Chọn ghế 1280px](./web/screenshots/seats-1280.png) |
| Staff Check-in (`/staff/check-in`) | `768 × 1024` | `768 / 768` | Không tràn ngang | ![Staff 768px](./web/screenshots/ops-staff-768.png) |
| Manager Showtimes (`/manager/showtimes`) | `768 × 1024` | `768 / 768` | Không tràn ngang | ![Manager 768px](./web/screenshots/ops-manager-768.png) |
| Admin Dashboard (`/admin/dashboard`) | `1280 × 800` | `1280 / 1280` | Không tràn ngang | ![Admin 1280px](./web/screenshots/ops-admin-1280.png) |
| Điều hướng bàn phím (`/?auth=login`) | `1280 × 800` | `Tab` -> `INPUT`, `Esc` đóng modal | Đạt | — |

### 5.3. Kết quả Lighthouse (Google Chrome CLI)

Chạy `lighthouse` trực tiếp với `/usr/bin/google-chrome` (`--headless=new`) trên trang chủ `http://localhost:5173/` (chế độ dev local):

| Chế độ | Performance | Accessibility (WCAG AA) | Best Practices | SEO | FCP | CLS |
| --- | --- | --- | --- | --- | --- | --- |
| **Desktop** (`--preset=desktop`) | **73** | **97** | **96** | **83** | `0,2 s` | `0` |
| **Mobile** (mặc định) | **56** | **97** | **96** | **83** | `0,6 s` | `0,033` |

> **Nhận xét:**
> - **Accessibility đạt `97/100`** trên cả Desktop lẫn Mobile, xác nhận cấu trúc semantic HTML, độ tương phản WCAG AA, nhãn `<label>` và thuộc tính ARIA đạt chuẩn tốt; **CLS = `0`** trên Desktop (`0,033` trên Mobile) nhờ giữ cố định tỷ lệ khung ảnh poster `aspect-[2/3]`.
> - Chỉ số **Performance** (`73` Desktop / `56` Mobile, `LCP` cao) đo trên `vite dev` local do trình duyệt tải từng module ESM chưa minify và ảnh poster ngoài mạng; khi build production (`npm --prefix apps/web run build`), tổng initial bundle chỉ còn **`197,80 KB` gzip** (`<= 250 KB`).
