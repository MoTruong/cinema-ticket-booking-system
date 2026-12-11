# `services/api/src/routes`

Các router Express 5 của `@ctbs/api`:

- `health.ts`: `GET /health` kiểm tra tiến trình và kết nối PostgreSQL (`SELECT 1`).
- `share.ts`: `GET /share/movies/:idOrSlug` render trang chia sẻ SSR HTML5 có Open Graph và escape XSS.
- `showtime-ops.ts`:
  - `GET /api/v1/showtimes/:showtimeId/seats` — sơ đồ ghế thời gian thực và giá vé VND (`Cache-Control: no-store`).
  - `POST /api/v1/showtimes` — tạo suất chiếu (`authenticate`, `authorize('manager', 'admin')`, `scopeToCinema`).
  - `PATCH /api/v1/showtimes/:showtimeId/status` — chuyển trạng thái suất chiếu (`authenticate`, `authorize('manager', 'admin')`, `scopeToCinema`).
- `seat-holds.ts`:
  - `POST /api/v1/seat-holds` — giữ ghế atomic có rate limit, kiểm tra ghép đôi và chống để trống ghế lẻ (`422`), trả HTTP `200`.
  - `DELETE /api/v1/seat-holds/:holdToken` — giải phóng ghế đang giữ.
