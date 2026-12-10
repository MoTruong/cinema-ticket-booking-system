# `services/api` — Routes Module (`src/routes`)

## Chức năng

Định nghĩa các Express 5 Router cho dịch vụ lõi `@ctbs/api`, kết nối tầng kiểm chứng Zod (`parseWithSchema`), middleware xác thực/chống CSRF (`authenticate`, `verifyCookieOrigin`) và giới hạn tần suất theo route (`createRouteRateLimiter`).

## Thành phần chính

- `health.ts`: `GET /health` kiểm tra tiến trình và PostgreSQL (`SELECT 1`).
- `share.ts`: `GET /share/movies/:idOrSlug` (SSR HTML5 + Open Graph tags + escape XSS).
- `auth.ts`: `createAuthRouter` gắn toàn bộ nhóm endpoint `/api/v1/auth/*` với `Cache-Control: no-store`.

## Danh sách Endpoint

- `POST /api/v1/auth/register` — Đăng ký tài khoản `customer` và gửi email xác thực (Ed25519 S2S).
- `POST /api/v1/auth/verify-email` — Xác thực email qua one-time token.
- `POST /api/v1/auth/login` — Đăng nhập, cấp JWT 15 phút và cookie refresh `HttpOnly/Secure/SameSite=Strict`.
- `POST /api/v1/auth/refresh` — Kiểm tra `Origin`, xoay vòng refresh token và thu hồi cả họ token khi phát hiện reuse.
- `POST /api/v1/auth/logout` — Kiểm tra `Origin`, thu hồi refresh token và xóa cookie.
- `POST /api/v1/auth/forgot-password` — Tạo reset token và gửi email đặt lại mật khẩu (anti-enumeration).
- `POST /api/v1/auth/reset-password` — Đặt lại mật khẩu và thu hồi toàn bộ refresh token đang hoạt động.
- `GET /api/v1/auth/me`, `PATCH /api/v1/auth/me` — Đọc/cập nhật hồ sơ người dùng đã xác thực.
- `POST /api/v1/auth/change-password` — Đổi mật khẩu và thu hồi toàn bộ refresh token đang hoạt động.

## Bảng dữ liệu liên quan (`cinema_api`)

- `users`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`

## Cách chạy kiểm thử

```bash
npm test -w @ctbs/api
```
