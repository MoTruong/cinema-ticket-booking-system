# `services/api/src/repositories`

Tầng truy vấn PostgreSQL 17 qua Knex 3 cho dịch vụ `@ctbs/api`:

- `seat-holds-showtimes.ts`:
  - `getShowtimeSeatMap`: truy vấn trạng thái ghế theo thời gian thực (`available`, `held`, `booked`) bằng 1 câu SQL `LEFT JOIN` có index và tính giá VND từ `pricing_rules` + `holidays`.
  - `holdSeats`: khóa ghế atomic trong transaction (`SELECT ... FOR UPDATE` trên suất chiếu + `INSERT ... ON CONFLICT (showtime_id, seat_id) DO UPDATE ... WHERE expires_at <= now OR hold_token = EXCLUDED.hold_token`), kiểm tra quy tắc ghép đôi & chống để trống ghế lẻ (`422`), và giới hạn giữ ghế ảo theo tài khoản/IP (`429`).
  - `releaseSeatHolds`: giải phóng ghế theo `holdToken`.
  - `createShowtime`: kiểm tra tồn tại phim/rạp/phòng, định dạng hỗ trợ, trùng lịch phòng chiếu (`409` / PostgreSQL `23P01` exclusion constraint).
  - `updateShowtimeStatus`: kiểm tra máy trạng thái suất chiếu hợp lệ trong transaction và xóa `seat_holds` khi chuyển sang `cancelled`.
