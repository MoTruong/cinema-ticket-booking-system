# `services/api` — Auth Module (`src/auth`)

## Chức năng

Cung cấp các thành phần lõi cho xác thực JWT (tối đa 15 phút, thuật toán `HS256` qua `jose`), quản lý cấu hình bảo mật fail-fast (`loadAuthConfig`), thuộc tính cookie `HttpOnly`/`Secure`/`SameSite=Strict` và cơ chế xoay vòng Refresh Token kèm phát hiện tái sử dụng (`reuse_detected`).

## Thành phần chính

- `types.ts`: Kiểu vai trò RBAC (`guest`, `customer`, `staff`, `manager`, `admin`), `AuthPrincipal`, `AuthError` và ràng buộc `isValidRoleCinemaScope`.
- `config.ts`: Nạp & kiểm chứng fail-fast `JWT_SECRET` (≥ 32 byte), `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_ACCESS_TTL_SECONDS` (≤ 900s), `CORS_ORIGIN` (cấm `*`) và cấu hình cookie refresh.
- `jwt.ts`: `extractBearerToken`, `signAccessToken`, `verifyAccessToken` (từ chối `alg: none` và thuật toán ngoài whitelist).
- `refresh-token.ts`: `generateRefreshToken`, `hashRefreshToken` (SHA-256 hex), `evaluateRefreshTokenState`, `rotateRefreshToken` (thu hồi cả `family_id` khi tái sử dụng).
- `repository.ts`: `createKnexAuthRepository`, `ADMIN_USER_SORT_COLUMN_MAP` và `ResolvedAdminUserUpdate` quản lý `users`, token xác thực email/đặt lại mật khẩu, xoay vòng `refresh_tokens` trong transaction (`SELECT ... FOR UPDATE`), và truy vấn/cập nhật danh sách tài khoản quản trị (`listAdminUsers`, `findAdminUserById`, `createAdminUser`, `updateAdminUser` nhận resolver callback từ tầng service).
- `service.ts`: `createAuthService` và `toAuthUserDto` điều phối đăng ký, xác thực email, đăng nhập, xoay vòng/thu hồi token (logout, đổi mật khẩu, khóa tài khoản), hồ sơ cá nhân và gửi email qua `services/notification` (ký Ed25519).
- `admin-users.ts`: `createAdminUsersService`, `toAdminUserDto` và `resolveAdminUserUpdate` (re-export `ADMIN_USER_SORT_COLUMN_MAP` và `ResolvedAdminUserUpdate` từ `repository.ts`) xử lý danh sách, tạo tài khoản, phân vai trò/cụm rạp, cập nhật `isEmailVerified`, chống tự khóa/hạ quyền admin và thu hồi toàn bộ refresh token (`account_locked`) khi khóa tài khoản.

## Bảng dữ liệu liên quan (`cinema_api`)

- `users`, `cinemas`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`

## Endpoint (`/api/v1/auth` & `/api/v1/users`)

- `POST /api/v1/auth/register`, `POST /api/v1/auth/verify-email`, `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout` (kiểm tra `Origin` chống CSRF)
- `POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/reset-password`
- `GET /api/v1/auth/me`, `PATCH /api/v1/auth/me`, `POST /api/v1/auth/change-password` (Bearer JWT, `Cache-Control: no-store`)
- `GET /api/v1/users`, `POST /api/v1/users`, `GET /api/v1/users/:userId`, `PATCH /api/v1/users/:userId` (`admin`, `Cache-Control: no-store`)

## Cách chạy kiểm thử

```bash
npm test -w @ctbs/api
```

Xem đặc tả đầy đủ tại [`docs/auth-rbac-architecture.md`](../../../../docs/auth-rbac-architecture.md).
