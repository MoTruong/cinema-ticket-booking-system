# `services/api` — Database Module (`cinema_api`)

## Chức năng

Quản lý kết nối Knex 3, migration khởi tạo 19 bảng lõi trên PostgreSQL 17 và bộ dữ liệu mẫu (seed) idempotent cho dịch vụ lõi (`services/api`): 8 cụm rạp AURA, 20 phòng chiếu (`2D`/`3D`/`IMAX`), 1.920 ghế (`standard`/`vip`/`couple`), 29 tài khoản cho đủ 5 vai trò (`guest` + `customer`/`staff`/`manager`/`admin` trên cả 8 cụm rạp, bao gồm cả 1 tài khoản chưa xác thực và 1 tài khoản bị khóa), 14 thể loại, 21 phim (`10 now_showing`, `7 coming_soon`, `4 ended` — đều có poster trong `/posters/`), 33 quy tắc giá + 18 ngày lễ VN, 14 combo bắp nước, ~195 suất chiếu (`on_sale`, `completed`, `draft`, `cancelled`) và 100 đơn đặt vé mẫu (`confirmed`, `cancelled`, `expired`, `refunded`).

## Bảng dữ liệu sở hữu (19 bảng)

- **Rạp & Ghế**: `cinemas`, `screens`, `seats`
- **Người dùng & Bảo mật**: `users`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`
- **Phim**: `genres`, `movies`, `movie_genres`
- **Bảng giá & Combo**: `pricing_rules`, `holidays`, `concession_items`
- **Suất chiếu & Giữ ghế**: `showtimes`, `seat_holds`
- **Đặt chỗ, Vé & Webhook**: `bookings`, `booking_seats`, `booking_concessions`, `processed_webhook_events`

Migration bổ sung (`202612260007_add_unaccent_movie_search.js`): bật extension `unaccent`, tạo hàm `immutable_unaccent(text)` và chỉ mục GIN `idx_movies_title_unaccent_trgm` phục vụ tìm kiếm tên phim tiếng Việt không dấu (PR #73; tổng số bảng vẫn là 19).

## Biến môi trường bắt buộc

- `API_DATABASE_URL` (hoặc `API_TEST_DATABASE_URL` khi chạy `NODE_ENV=test`)
- `DB_POOL_MIN` (mặc định `2`), `DB_POOL_MAX` (mặc định `10`)
- `DB_STATEMENT_TIMEOUT_MS` (mặc định `5000`)
- `SEED_DEMO_PASSWORD` (mật khẩu tài khoản demo khi seed)

## Cách chạy Migration, Seed & Kiểm thử

```bash
# Từ thư mục services/api
npx knex --knexfile ./knexfile.js migrate:latest
npx knex --knexfile ./knexfile.js seed:run
npx knex --knexfile ./knexfile.js migrate:rollback

# Chạy kiểm thử hợp đồng cấu hình, seed và tích hợp PostgreSQL
npm test -w @ctbs/api
```
