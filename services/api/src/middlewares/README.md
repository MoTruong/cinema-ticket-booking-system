# `services/api` — RBAC & Security Middlewares (`src/middlewares`)

## Chức năng

Bộ middleware Express 5 thực thi xác thực JWT, phân quyền theo vai trò RBAC, giới hạn phạm vi cụm rạp (`scopeToCinema`) và kiểm tra `Origin` chống CSRF trên các endpoint dùng cookie.

## Thành phần chính

- `authenticate.ts` (`createAuthenticateMiddleware`): Xác minh `Authorization: Bearer <token>`, gắn `req.auth` và đặt `Cache-Control: no-store`; hỗ trợ chế độ `optional` cho route dùng chung với `guest`.
- `authorize.ts` (`authorize`): Kiểm tra `req.auth.role` thuộc danh sách vai trò cho phép (`401` nếu chưa đăng nhập, `403` nếu sai quyền).
- `scope-to-cinema.ts` (`scopeToCinema`): Khóa `staff` và `manager` vào đúng `req.auth.cinemaId` (kiểm tra từ `params`, `query`, `body` hoặc hàm `resolveCinemaId` bất đồng bộ; chặn xung đột và truy cập rạp khác với `403`), tự gán `req.scopedCinemaId`; `admin` được phép truy cập đa rạp; `customer` bị từ chối fail-closed (`403`).
  - **Lưu ý khi `resolveCinemaId` trả về `null`**: Nếu không bật `requireTargetForScopedRoles: true`, middleware vẫn cho request đi tiếp với `req.scopedCinemaId = req.auth.cinemaId`. Khi đó controller **bắt buộc** tiếp tục lọc truy vấn theo `req.scopedCinemaId` (đối với API danh sách) hoặc trả `404 Not Found` khi bản ghi đích không tồn tại (đối với API chi tiết/cập nhật).
- `verify-cookie-origin.ts` (`createVerifyCookieOriginMiddleware`): Kiểm tra header `Origin` đối chiếu `CORS_ORIGIN` cho `/api/v1/auth/refresh` và `/api/v1/auth/logout` (`403` nếu thiếu/sai origin).

## Bảng dữ liệu & Endpoint liên quan

- Bảng: `users`, `cinemas`, `screens`, `showtimes`, `bookings`.
- Endpoint bảo vệ mẫu: `/api/v1/showtimes/*`, `/api/v1/tickets/check-in`, `/api/v1/reports/*`, `/api/v1/auth/refresh`, `/api/v1/auth/logout`.

## Cách chạy kiểm thử

```bash
npm test -w @ctbs/api
```

Xem đặc tả đầy đủ tại [`docs/auth-rbac-architecture.md`](../../../../docs/auth-rbac-architecture.md).
