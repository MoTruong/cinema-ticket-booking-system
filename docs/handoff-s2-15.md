# Tài liệu bàn giao Task [S2-15] — AuthContext, Data Router Lazy + Loaders & Tích hợp API Auth / Tài khoản

- **Nhánh Git:** `feat/web-auth-router-integration` (tách từ `origin/main`)
- **Người thực hiện:** TV2 (Vân)
- **Reviewer PR:** TV3 (Phong), TV4 (Tuấn)

---

## 1. Tổng quan những gì đã triển khai

### 1.1. Quản lý phiên đăng nhập In-Memory (`AuthContext` + Silent Refresh)
- **Lưu trữ token:** Access token chỉ lưu trong biến bộ nhớ tại `apps/web/src/lib/auth-token-store.ts`, **không** dùng `localStorage` hoặc `sessionStorage`.
- **Single-flight bootstrap (`apps/web/src/lib/auth-session.ts`):**
  - Khi người dùng F5 / mở trực tiếp SPA, `bootstrapAuthSession()` gọi `POST /api/v1/auth/refresh` (kèm cookie `HttpOnly`) để lấy `accessToken` mới, sau đó gọi `GET /api/v1/auth/me` để khôi phục thông tin `AuthUser`.
  - Các lời gọi đồng thời dùng chung 1 promise (single-flight).
  - Nếu chưa đăng nhập (`401` / không có cookie), trạng thái chuyển sạch về `unauthenticated` (`role = 'guest'`) và **không** chặn các route công khai.
- **React Context (`apps/web/src/contexts/auth-context.tsx`):**
  - Đồng bộ với `auth-session.ts` qua `useSyncExternalStore` nên `loader` (chạy ngoài React) và component (`useAuth()`) luôn nhất quán.
  - Bọc toàn ứng dụng tại `apps/web/src/app/providers.tsx`.

### 1.2. Data Router `lazy` + Loaders & Role Guards (`apps/web/src/routes/`)
- `rootAuthLoader` (`root`): khôi phục phiên in-memory khi khởi động SPA.
- `guestOnlyLoader` (`/login`, `/register`, `/forgot-password`, `/reset-password`): nếu đã đăng nhập thì tự chuyển hướng theo vai trò (`customer` → `/`, `staff` → `/staff`, `manager` → `/manager`, `admin` → `/admin`) hoặc `?redirectTo=...` (đã chặn open redirect). Riêng `/verify-email` vẫn mở cho cả user vừa đăng ký.
- `requireAuthLoader(roles)`:
  - `/account/*`: `['customer', 'staff', 'manager', 'admin']`
  - `/staff/*`: `['staff', 'manager', 'admin']`
  - `/manager/*`: `['manager', 'admin']`
  - `/admin/*`: `['admin']`
  - Chưa đăng nhập → `redirect('/login?redirectTo=...')`; sai vai trò → `redirect('/forbidden')`.
- `bookingShowtimeLoader` (`/booking/:showtimeId`): prefetch suất chiếu qua `queryClient.ensureQueryData`, kiểm tra `status === 'on_sale'` (nếu không mở bán ném `Response` `409`, không tồn tại ném `404` cho `RouteErrorPage`).
- Tách bundle theo route bằng `lazy: () => import(...)` trong `apps/web/src/routes/router.tsx`.

### 1.3. Tích hợp API, Zod Validation & Form (5 màn hình Auth + 3 màn hình Tài khoản)
- **API & Schemas:** `apps/web/src/lib/auth-api.ts`, `apps/web/src/lib/auth-types.ts`, `apps/web/src/lib/form-errors.ts`.
- **TanStack Query Hooks/Mutations:** `apps/web/src/hooks/use-auth-mutations.ts`, `apps/web/src/hooks/use-account.ts`.
  - `applyApiFormErrors()` ánh xạ lỗi validation từ server (`400`/`422`) vào đúng trường nhập của `react-hook-form` + hiển thị lỗi tổng ở alert.
  - Đổi mật khẩu (`useChangePasswordMutation`) tự động xóa phiên in-memory (`clearSession()`), xóa cache `['account']` và điều hướng về `/login?passwordChanged=1`.
- **8 Container Pages:**
  - Auth (`apps/web/src/layouts/AuthLayout.tsx`): `LoginPage.tsx`, `RegisterPage.tsx`, `VerifyEmailPage.tsx`, `ForgotPasswordPage.tsx`, `ResetPasswordPage.tsx`.
  - Account (`apps/web/src/layouts/AccountLayout.tsx`): `AccountProfilePage.tsx`, `AccountBookingsPage.tsx`, `AccountBookingDetailPage.tsx` (có hộp thoại xác nhận hủy vé).

---

## 2. Hướng dẫn bàn giao & Phối hợp với TV3 (`S2-11`) và TV4 (`S2-05`)

### Dành cho TV3 (Phong — `S2-11` UI Auth & Account)
- Các container page (`LoginPage.tsx`, `RegisterPage.tsx`, `VerifyEmailPage.tsx`, `ForgotPasswordPage.tsx`, `ResetPasswordPage.tsx`, `AccountProfilePage.tsx`, `AccountBookingsPage.tsx`, `AccountBookingDetailPage.tsx`) và layout (`AuthLayout.tsx`, `AccountLayout.tsx`) đã nối sẵn toàn bộ logic form, validation và API.
- Khi ghép giao diện `shadcn/ui` từ `S2-11`:
  - Giữ nguyên export `Component` trong các `*Page.tsx` và `*Layout.tsx` (chuẩn React Router 8 `lazy`).
  - Có thể tách phần JSX trình bày sang `*View.tsx` và nhận props (`register`, `errors`, `isSubmitting`, `serverError`, `onSubmit`, `data`, v.v.) từ các `*Page.tsx` hiện có mà không cần sửa `router.tsx`, `loaders.ts` hay `auth-context.tsx`.

### Dành cho TV4 (Tuấn — `S2-05` Auth API)
- Các endpoint FE đang gọi khớp OpenAPI 3.1 (`packages/shared/src/openapi/registry.ts`):
  - `POST /api/v1/auth/register`, `POST /api/v1/auth/verify-email`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, `POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/reset-password`, `GET /api/v1/auth/me`, `PATCH /api/v1/auth/me`, `POST /api/v1/auth/change-password`.
  - `GET /api/v1/bookings`, `GET /api/v1/bookings/:bookingCode`, `POST /api/v1/bookings/:bookingCode/cancel`.

---

## 3. Kết quả kiểm thử (đã chạy trên nhánh `feat/web-auth-router-integration`)

- `npm --workspace=@ctbs/web run typecheck` → **Pass** (0 lỗi TypeScript).
- `npm --workspace=@ctbs/web test` → **Pass** (**7 test files, 52/52 test cases** pass, gồm các test mới tại `tests/auth-session.test.ts`, `tests/route-loaders.test.ts`, `tests/form-errors.test.ts`).
- `npm --workspace=@ctbs/web run build` → **Pass** (initial chunk `index-*.js` đạt `124.76 kB` gzip, dưới ngưỡng `250 KB` gzip).
