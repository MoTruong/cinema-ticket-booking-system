# Báo cáo Đo Truy vấn DB & Hiệu năng API (`S3-30`)

> **Task:** `S3-30` · **Nhánh:** `docs/db-performance` · **Reviewer:** TV1 (Trường)  
> **Đối chiếu yêu cầu:** Mục 3.3 Hiệu năng & 4.1 Sản phẩm nộp trong [đề bài đồ án](web-project-short.md), tiêu chí chung trong [kế hoạch Sprint 3](sprint-3-plan.md), thiết kế CSDL tại [database-erd.md](database-erd.md).

---

## 1. Mục tiêu hiệu năng & Thiết lập tầng dữ liệu

| Hạng mục | Ngưỡng mục tiêu / Cấu hình áp dụng | Nguồn tham chiếu |
| --- | --- | --- |
| API danh sách, tìm kiếm, đặt chỗ, báo cáo | Thời gian phản hồi `< 200 ms` với dữ liệu mẫu | `docs/web-project-short.md` §3.3, `docs/sprint-3-plan.md` §4 |
| API sơ đồ trạng thái ghế (`GET /api/v1/showtimes/:showtimeId/seats`) | Thời gian phản hồi `< 100 ms` | `docs/web-project-short.md` §3.3, `docs/sprint-3-plan.md` §4 |
| Chống truy vấn N+1 | Số câu SQL trên đường đọc là hằng số `O(1)`, tải con và bảng giá theo lô | `services/api/src/repositories/*.ts` |
| Connection pool Knex 3 (`@ctbs/api`) | `DB_POOL_MIN=2`, `DB_POOL_MAX=10`, `acquireConnectionTimeout=5000 ms`, `DB_STATEMENT_TIMEOUT_MS=5000 ms`, `TIME ZONE 'UTC'` | `services/api/src/db/config.ts` |
| Nén phản hồi HTTP | Express `compression()` (tự động nén `gzip` cho payload `>= 1 KB` khi client gửi `Accept-Encoding: gzip`) | `services/api/src/app.ts` |

---

## 2. Môi trường & Điều kiện đo

Toàn bộ số liệu được đo trên cụm Docker Compose cô lập (`COMPOSE_PROJECT_NAME=cinema-perf`) kết nối CSDL thử `cinema_api_test` ở local, **không** chạy thử hay tác động tới CSDL PostgreSQL đang vận hành trên Render.

| Thông số | Giá trị ghi nhận |
| --- | --- |
| Commit gốc | `1a30e99be88d888866bdca52426a4f587a07e40d` (`origin/main`, đã gồm `S3-14` và `S3-16`) |
| Thời điểm thực hiện | `2026-12-27 11:29–11:35 Asia/Ho_Chi_Minh` |
| Phần cứng máy chủ đo | `12th Gen Intel(R) Core(TM) i7-1255U` (`x86_64`, 10 cores / 12 threads), RAM `14 GiB`, Swap `36 GiB` |
| Hệ quản trị CSDL | `PostgreSQL 17.12 (Debian 17.12-1.pgdg13+1) on x86_64-pc-linux-gnu` (container `cinema-perf-postgres-1`) |
| Runtime dịch vụ API | `Node.js v22.15.0` chạy `@ctbs/api` (`NODE_ENV=test`, `TZ=Asia/Ho_Chi_Minh`, `API_PORT=13000`, `cinema-perf-api-1`) |

---

## 3. Tập dữ liệu thử & Danh mục chỉ mục

### 3.1. Tập dữ liệu mẫu và dữ liệu vận hành bổ sung

Các file seed mặc định (`01`–`05`) khởi tạo cấu trúc chuỗi rạp (5 rạp, 10 phòng, 960 ghế, 7 phim, 32 suất chiếu, 29 quy tắc giá, 10 combo, 13 tài khoản) và để trống các bảng giao dịch (`bookings`, `booking_seats`, `booking_concessions`, `seat_holds`). Để đo được truy vấn báo cáo, danh sách đặt chỗ và giữ ghế trên dữ liệu có thật, nhóm nạp bổ sung tập dữ liệu vận hành hợp lệ vào `cinema_api_test` qua SQL tuân thủ toàn bộ FK, Composite FK và partial unique index, sau đó chạy `ANALYZE`:

| Bảng (`cinema_api_test`) | Seed mặc định | Tập dữ liệu đo (sau `ANALYZE`) | Ghi chú phân bố |
| --- | ---: | ---: | --- |
| `cinemas` | 5 | 5 | 5 cụm rạp AURA |
| `screens` | 10 | 10 | 2 phòng mỗi rạp (`Phòng 01`, `Phòng IMAX`) |
| `seats` | 960 | 960 | 96 ghế/phòng (`standard`, `vip`, `couple`) |
| `users` | 13 | 13 | Đủ 4 vai trò (`admin`, 5 `manager`, 5 `staff`, 2 `customer`) |
| `genres` / `movies` / `movie_genres` | 10 / 7 / 16 | 10 / 7 / 16 | Tìm kiếm tiếng Việt có/không dấu |
| `pricing_rules` / `holidays` | 29 / 10 | 29 / 10 | Bảng giá toàn chuỗi và danh sách ngày lễ VN |
| `concession_items` | 10 | 10 | Danh mục bắp nước |
| `showtimes` | 32 | 32 | Suất `on_sale` rải đều ngày `2026-12-27`..`2026-12-30` (giờ VN) |
| `bookings` | 0 | 80 | `60` `confirmed` (`23.980.000 ₫`), `10` `cancelled`, `5` `pending_payment`, `5` `expired`; chia cho `customer`, `customer2`, `guest` |
| `booking_seats` | 0 | 202 | `153` `confirmed`, `24` `cancelled`, `13` `expired`, `12` `pending_payment`; riêng suất `...7701` có `18` `confirmed` (`8` đã check-in), `2` `pending_payment`, `4` `cancelled` |
| `booking_concessions` | 0 | 45 | Gắn vào 45 đơn `CNM-PRF00001`..`CNM-PRF00045` |
| `seat_holds` | 0 | 16 | `12` giữ ghế còn hạn (`6` ở suất `...7701`, `6` ở suất `...7702`) + `4` giữ ghế đã hết hạn trên suất `...7701` |

### 3.2. Danh mục chỉ mục thực tế từ `pg_indexes` (`cinema_api_test`)

Toàn bộ `cinema_api_test` có **70** chỉ mục thuộc `public` schema sau migration `202612260007`. Các bảng trực tiếp phục vụ truy vấn lịch chiếu, ghế, báo cáo, đặt chỗ và tìm kiếm phim gồm:

| Bảng | Chỉ mục (`indexname`) | Định nghĩa (`pg_indexes.indexdef`) |
| --- | --- | --- |
| `showtimes` | `showtimes_pkey` | `CREATE UNIQUE INDEX showtimes_pkey ON public.showtimes USING btree (id)` |
| `showtimes` | `uq_showtimes_id_cinema` | `CREATE UNIQUE INDEX uq_showtimes_id_cinema ON public.showtimes USING btree (id, cinema_id)` |
| `showtimes` | `idx_showtimes_cinema_search` | `CREATE INDEX idx_showtimes_cinema_search ON public.showtimes USING btree (status, cinema_id, format, starts_at)` |
| `showtimes` | `idx_showtimes_movie_search` | `CREATE INDEX idx_showtimes_movie_search ON public.showtimes USING btree (status, movie_id, format, starts_at)` |
| `showtimes` | `idx_showtimes_cinema_starts` | `CREATE INDEX idx_showtimes_cinema_starts ON public.showtimes USING btree (cinema_id, starts_at DESC)` |
| `showtimes` | `idx_showtimes_movie_starts` | `CREATE INDEX idx_showtimes_movie_starts ON public.showtimes USING btree (movie_id, starts_at)` |
| `showtimes` | `excl_showtimes_screen_overlap` | `CREATE INDEX excl_showtimes_screen_overlap ON public.showtimes USING gist (screen_id, tstzrange(starts_at, ends_at, '[)'::text)) WHERE ((status)::text <> 'cancelled'::text)` |
| `seats` | `seats_pkey`, `uq_seats_screen_code`, `uq_seats_screen_grid` | PK `(id)`, unique `(screen_id, seat_code)`, unique `(screen_id, grid_row, grid_col)` |
| `seats` | `idx_seats_screen_active` | `CREATE INDEX idx_seats_screen_active ON public.seats USING btree (screen_id, is_active)` |
| `seat_holds` | `seat_holds_pkey`, `uq_seat_holds_showtime_seat` | PK `(id)`, unique `(showtime_id, seat_id)` |
| `seat_holds` | `idx_seat_holds_showtime_expires` | `CREATE INDEX idx_seat_holds_showtime_expires ON public.seat_holds USING btree (showtime_id, expires_at)` |
| `seat_holds` | `idx_seat_holds_hold_token`, `idx_seat_holds_expires_at`, `idx_seat_holds_user_expires`, `idx_seat_holds_ip_expires` | B-tree cho `hold_token`, `expires_at`, và partial index cho `user_id` / `ip_address` |
| `bookings` | `bookings_pkey`, `bookings_booking_code_unique`, `uq_bookings_id_showtime` | PK `(id)`, unique `(booking_code)`, unique `(id, showtime_id)` |
| `bookings` | `idx_bookings_user_created` | `CREATE INDEX idx_bookings_user_created ON public.bookings USING btree (user_id, created_at DESC) WHERE (user_id IS NOT NULL)` |
| `bookings` | `idx_bookings_cinema_status_confirmed` | `CREATE INDEX idx_bookings_cinema_status_confirmed ON public.bookings USING btree (cinema_id, status, confirmed_at)` |
| `bookings` | `idx_bookings_showtime_status` | `CREATE INDEX idx_bookings_showtime_status ON public.bookings USING btree (showtime_id, status)` |
| `bookings` | `idx_bookings_pending_expires` | `CREATE INDEX idx_bookings_pending_expires ON public.bookings USING btree (payment_expires_at) WHERE ((status)::text = 'pending_payment'::text)` |
| `booking_seats` | `booking_seats_pkey`, `booking_seats_ticket_qr_code_unique` | PK `(id)`, unique `(ticket_qr_code)` |
| `booking_seats` | `idx_booking_seats_booking_id` | `CREATE INDEX idx_booking_seats_booking_id ON public.booking_seats USING btree (booking_id)` |
| `booking_seats` | `idx_booking_seats_showtime_status` | `CREATE INDEX idx_booking_seats_showtime_status ON public.booking_seats USING btree (showtime_id, status)` |
| `booking_seats` | `uq_booking_seats_active` | `CREATE UNIQUE INDEX uq_booking_seats_active ON public.booking_seats USING btree (showtime_id, seat_id) WHERE ((status)::text = ANY ((ARRAY['pending_payment'::character varying, 'confirmed'::character varying])::text[]))` |
| `booking_concessions` | `booking_concessions_pkey`, `idx_booking_concessions_booking_id` | PK `(id)`, B-tree `(booking_id)` |
| `pricing_rules` | `pricing_rules_pkey`, `idx_pricing_rules_lookup` | PK `(id)`, B-tree `(format, seat_type, day_type, time_slot, is_active, cinema_id)` |
| `movies` | `movies_pkey`, `movies_slug_unique`, `idx_movies_status_release`, `idx_movies_title_trgm`, `idx_movies_title_unaccent_trgm` | B-tree `(status, release_date DESC)`, GIN `gin_trgm_ops` trên `title` và `immutable_unaccent(title)` |

---

## 4. Kết quả đo thời gian phản hồi API (10 lần/API)

### Phương pháp đo
- Đo bằng script Node.js (`node:http`, `keepAlive: true`, `Accept-Encoding: gzip`, đo qua loopback `127.0.0.1:13000` không đi qua proxy).
- Mỗi kịch bản thực hiện **1 lần warm-up** (không tính vào thống kê, dùng để làm ấm JIT và HTTP connection pool; được tách riêng để tham chiếu), sau đó chạy **10 lần tuần tự** và kiểm tra `HTTP 200` + payload không rỗng.
- Với 10 mẫu đã sắp xếp `s[0..9]`:
  - **Trung vị (`P50`)** `= (s[4] + s[5]) / 2`
  - **`P95`** nội suy tuyến tính tại chỉ số `0,95 × (10 − 1) = 8,55`: `s[8] + 0,55 × (s[9] − s[8])`
  - **Lớn nhất (`Max`)** `= s[9]`
- Đo **trước** khi bật `log_statement = 'all'` trên PostgreSQL để tránh nhiễu I/O ghi log.

### Bảng tổng hợp kết quả 13 kịch bản

| ID | Kịch bản API | Vai trò | Số câu SQL | Warm-up (ms) | Min (ms) | Trung vị P50 (ms) | P95 (ms) | Lớn nhất Max (ms) | Wire / Raw (bytes) | Mục tiêu | Đánh giá |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| 1 | `GET /api/v1/showtimes?status=on_sale&cinemaId=...&format=2D&date=2026-12-28&page=1&pageSize=20` | Guest | 4 | 6,21 | 4,79 | **5,55** | 7,58 | **8,12** | 404 / 1.094 (`gzip`) | `< 200 ms` | Đạt |
| 2 | `GET /api/v1/showtimes?status=on_sale&movieId=...&date=2026-12-28&page=1&pageSize=20` | Guest | 4 | 5,57 | 4,53 | **5,60** | 6,59 | **6,67** | 439 / 1.594 (`gzip`) | `< 200 ms` | Đạt |
| 3 | `GET /api/v1/showtimes?status=on_sale&date=2026-12-28&timeSlot=evening&page=1&pageSize=20` | Guest | 4 | 5,91 | 4,93 | **5,48** | 6,56 | **6,65** | 574 / 2.594 (`gzip`) | `< 200 ms` | Đạt |
| 4 | `GET /api/v1/showtimes/:id/seats` (`...7701`, 96 ghế) | Guest | 4 | 9,22 | 4,39 | **5,07** | 7,00 | **7,53** | 3.475 / 22.035 (`gzip`) | `< 100 ms` | Đạt |
| 5 | `GET /api/v1/reports/revenue?from=2026-12-27&to=2026-12-30&groupBy=day` | Admin | 1 | 10,43 | 3,25 | **3,84** | 4,70 | **4,85** | 863 / 863 (`identity`) | `< 200 ms` | Đạt |
| 6 | `GET /api/v1/reports/revenue?from=2026-12-27&to=2026-12-30&groupBy=movie&cinemaId=...` | Manager | 1 | 3,97 | 2,95 | **3,73** | 4,56 | **4,97** | 1.012 / 1.012 (`identity`) | `< 200 ms` | Đạt |
| 7 | `GET /api/v1/reports/occupancy?from=2026-12-27&to=2026-12-30` (32 suất) | Admin | 1 | 6,24 | 4,13 | **4,99** | 5,63 | **5,66** | 902 / 12.632 (`gzip`) | `< 200 ms` | Đạt |
| 8 | `GET /api/v1/reports/occupancy?from=2026-12-27&to=2026-12-30&cinemaId=...` (11 suất) | Manager | 1 | 4,24 | 3,47 | **4,47** | 5,33 | **5,70** | 540 / 4.485 (`gzip`) | `< 200 ms` | Đạt |
| 9 | `GET /api/v1/bookings?page=1&pageSize=20` (`S3-16`) | Customer | 5 | 8,06 | 5,07 | **5,93** | 6,79 | **7,24** | 5.144 / 33.812 (`gzip`) | `< 200 ms` | Đạt |
| 10 | `GET /api/v1/bookings?page=1&pageSize=20` (`S3-16`, lọc rạp) | Manager | 5 | 5,28 | 4,54 | **5,31** | 7,33 | **7,65** | 4.296 / 33.104 (`gzip`) | `< 200 ms` | Đạt |
| 11 | `GET /api/v1/showtimes/:id/attendees?page=1&pageSize=20` | Manager | 4 | 6,61 | 4,82 | **5,48** | 6,44 | **6,57** | 1.800 / 10.000 (`gzip`) | `< 200 ms` | Đạt |
| 12a | `GET /api/v1/movies?status=now_showing&q=trai&page=1&pageSize=20` | Guest | 3 | 10,73 | 4,25 | **5,24** | 6,18 | **6,21** | 751 / 1.285 (`gzip`) | `< 200 ms` | Đạt |
| 12b | `GET /api/v1/movies/autocomplete?q=trai` | Guest | 1 | 6,35 | 2,03 | **2,26** | 3,11 | **3,50** | 208 / 208 (`identity`) | `< 200 ms` | Đạt |

**Chuỗi 10 lần đo (ms):**
- ID 1 (`showtimes` rạp + `2D` + ngày): `[8.12, 6.51, 6.55, 6.91, 5.51, 5.06, 5.58, 5.22, 4.79, 5.34]`
- ID 2 (`showtimes` phim + ngày): `[6.67, 6.26, 5.13, 5.68, 4.53, 4.99, 5.52, 5.19, 6.11, 6.50]`
- ID 3 (`showtimes` ngày + `timeSlot=evening`): `[4.98, 5.37, 6.45, 4.93, 5.69, 4.97, 5.14, 6.65, 5.59, 5.91]`
- ID 4 (`showtimes/:id/seats`): `[4.73, 5.96, 4.81, 5.10, 5.11, 4.40, 6.35, 7.53, 4.39, 5.05]`
- ID 5 (`reports/revenue` `day`): `[4.85, 4.26, 3.64, 3.75, 4.47, 4.51, 3.25, 3.75, 3.93, 3.73]`
- ID 6 (`reports/revenue` `movie` + rạp): `[3.73, 4.97, 4.07, 3.73, 3.89, 3.80, 3.09, 3.33, 2.95, 3.08]`
- ID 7 (`reports/occupancy` toàn chuỗi): `[4.94, 5.60, 5.66, 5.10, 4.13, 4.94, 4.59, 5.02, 4.96, 5.20]`
- ID 8 (`reports/occupancy` theo rạp): `[5.70, 4.88, 4.67, 4.66, 4.39, 3.90, 4.08, 4.16, 3.47, 4.55]`
- ID 9 (`bookings` `customer`): `[7.24, 6.06, 5.89, 5.23, 6.24, 5.16, 6.01, 5.97, 5.07, 5.36]`
- ID 10 (`bookings` `manager`): `[5.17, 5.23, 4.90, 5.39, 5.60, 7.65, 6.93, 6.58, 4.54, 4.97]`
- ID 11 (`attendees`): `[6.05, 5.21, 6.07, 5.66, 5.30, 4.82, 5.06, 6.27, 5.20, 6.57]`
- ID 12a (`movies?q=trai`): `[4.86, 5.26, 4.25, 6.21, 5.21, 4.54, 4.69, 5.80, 5.41, 6.14]`
- ID 12b (`movies/autocomplete?q=trai`): `[3.50, 2.24, 2.16, 2.03, 2.64, 2.07, 2.25, 2.37, 2.26, 2.37]`

> **Nhận xét nén payload (`compression()`):** Các payload `>= 1024 bytes` (`showtimes`, `seats`, `occupancy`, `bookings`, `attendees`, `movies`) đều được nén `gzip` trên đường truyền — ví dụ `/bookings` giảm từ `33.812 B` xuống `5.144 B` (~84,8%), `/seats` giảm từ `22.035 B` xuống `3.475 B` (~84,2%). Các payload nhỏ hơn ngưỡng mặc định `1 KB` (`reports/revenue` `863 B` / `1.012 B`, `autocomplete` `208 B`) trả `identity` để tránh chi phí nén không cần thiết.

---

## 5. Phân tích `EXPLAIN (ANALYZE, BUFFERS)` theo nhóm truy vấn

> **Ghi chú về Cost-Based Optimizer với bảng dữ liệu nhỏ:** Trong tập dữ liệu thử (`showtimes`: 1 page/32 dòng, `bookings`: 5 page/80 dòng, `booking_seats`: 4 page/202 dòng, `movies`: 1 page/7 dòng, `pricing_rules`: 1 page/29 dòng, `seat_holds`: 1 page/16 dòng), đọc tuần tự 1–5 heap page rẻ hơn so với đọc 1 trang index rồi mới vào heap page, nên planner mặc định (`enable_seqscan = on`) thường chọn `Seq Scan` (ngoại trừ bảng `seats` có 960 dòng/12 page đã dùng `Bitmap Index Scan on uq_seats_screen_grid` ngay ở chế độ mặc định). Các phần kiểm tra bổ sung `BEGIN; SET LOCAL enable_seqscan = off; ...; ROLLBACK;` bên dưới chỉ nhằm xác nhận rằng các B-tree/GIN/partial index đã khai báo thực sự **khớp điều kiện WHERE/JOIN và được PostgreSQL lựa chọn đúng** khi dữ liệu tăng trưởng.

### 5.1. Nhóm truy vấn Lịch chiếu (`showtimes` & ngữ cảnh giá)

#### Q1a — Danh sách suất chiếu lọc theo rạp, định dạng `2D` và ngày VN (`Kế hoạch mặc định`)

```text
 Limit  (cost=5.21..5.21 rows=2 width=158) (actual time=0.223..0.226 rows=2 loops=1)
   Buffers: shared hit=10
   ->  Sort  (cost=5.21..5.21 rows=2 width=158) (actual time=0.221..0.223 rows=2 loops=1)
         Sort Key: showtimes.starts_at, showtimes.id
         Sort Method: quicksort  Memory: 25kB
         Buffers: shared hit=10
         ->  Hash Join  (cost=2.38..5.20 rows=2 width=158) (actual time=0.136..0.143 rows=2 loops=1)
               Hash Cond: (showtimes.screen_id = screens.id)
               Buffers: shared hit=4
               ->  Nested Loop  (cost=1.16..3.97 rows=2 width=147) (actual time=0.082..0.088 rows=2 loops=1)
                     Buffers: shared hit=3
                     ->  Seq Scan on cinemas  (cost=0.00..1.06 rows=1 width=34) (actual time=0.010..0.011 rows=1 loops=1)
                           Filter: (id = '11111111-1111-4111-8111-111111111101'::uuid)
                           Rows Removed by Filter: 4
                           Buffers: shared hit=1
                     ->  Hash Join  (cost=1.16..2.88 rows=2 width=129) (actual time=0.068..0.074 rows=2 loops=1)
                           Hash Cond: (showtimes.movie_id = movies.id)
                           Buffers: shared hit=2
                           ->  Seq Scan on showtimes  (cost=0.00..1.72 rows=2 width=107) (actual time=0.024..0.027 rows=2 loops=1)
                                 Filter: ((starts_at >= '2026-12-27 17:00:00+00'::timestamp with time zone) AND (starts_at < '2026-12-28 17:00:00+00'::timestamp with time zone) AND (cinema_id = '11111111-1111-4111-8111-111111111101'::uuid) AND ((status)::text = 'on_sale'::text) AND ((format)::text = '2D'::text))
                                 Rows Removed by Filter: 30
                                 Buffers: shared hit=1
                           ->  Hash  (cost=1.07..1.07 rows=7 width=38) (actual time=0.017..0.017 rows=7 loops=1)
                                 Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                 Buffers: shared hit=1
                                 ->  Seq Scan on movies  (cost=0.00..1.07 rows=7 width=38) (actual time=0.007..0.009 rows=7 loops=1)
                                       Buffers: shared hit=1
               ->  Hash  (cost=1.10..1.10 rows=10 width=27) (actual time=0.031..0.031 rows=10 loops=1)
                     Buckets: 1024  Batches: 1  Memory Usage: 9kB
                     Buffers: shared hit=1
                     ->  Seq Scan on screens  (cost=0.00..1.10 rows=10 width=27) (actual time=0.020..0.021 rows=10 loops=1)
                           Buffers: shared hit=1
 Planning:
   Buffers: shared hit=505
 Planning Time: 1.998 ms
 Execution Time: 0.345 ms
```

**Xác nhận bổ sung khả dụng index (`SET LOCAL enable_seqscan = off`, `ROLLBACK`):**

```text
 Limit  (cost=37.55..37.56 rows=2 width=142) (actual time=0.042..0.043 rows=2 loops=1)
   Buffers: shared hit=8
   ->  Sort  (cost=37.55..37.56 rows=2 width=142) (actual time=0.041..0.042 rows=2 loops=1)
         Sort Key: showtimes.starts_at, showtimes.id
         Sort Method: quicksort  Memory: 25kB
         Buffers: shared hit=8
         ->  Nested Loop  (cost=8.61..37.54 rows=2 width=142) (actual time=0.033..0.038 rows=2 loops=1)
               Buffers: shared hit=8
               ->  Nested Loop  (cost=8.47..25.19 rows=2 width=131) (actual time=0.028..0.031 rows=2 loops=1)
                     Buffers: shared hit=6
                     ->  Index Scan using cinemas_pkey on cinemas  (cost=0.13..8.15 rows=1 width=34) (actual time=0.005..0.006 rows=1 loops=1)
                           Index Cond: (id = '11111111-1111-4111-8111-111111111101'::uuid)
                           Buffers: shared hit=2
                     ->  Merge Join  (cost=8.33..17.02 rows=2 width=113) (actual time=0.021..0.023 rows=2 loops=1)
                           Merge Cond: (showtimes.movie_id = movies.id)
                           Buffers: shared hit=4
                           ->  Sort  (cost=8.20..8.21 rows=2 width=91) (actual time=0.017..0.017 rows=2 loops=1)
                                 Sort Key: showtimes.movie_id
                                 Sort Method: quicksort  Memory: 25kB
                                 Buffers: shared hit=2
                                 ->  Index Scan using idx_showtimes_cinema_search on showtimes  (cost=0.14..8.19 rows=2 width=91) (actual time=0.010..0.011 rows=2 loops=1)
                                       Index Cond: (((status)::text = 'on_sale'::text) AND (cinema_id = '11111111-1111-4111-8111-111111111101'::uuid) AND ((format)::text = '2D'::text) AND (starts_at >= '2026-12-27 17:00:00+00'::timestamp with time zone) AND (starts_at < '2026-12-28 17:00:00+00'::timestamp with time zone))
                                       Buffers: shared hit=2
                           ->  Index Scan using movies_pkey on movies  (cost=0.13..12.24 rows=7 width=38) (actual time=0.002..0.002 rows=3 loops=1)
                                 Buffers: shared hit=2
               ->  Memoize  (cost=0.15..6.16 rows=1 width=27) (actual time=0.003..0.003 rows=1 loops=2)
                     Cache Key: showtimes.screen_id
                     Cache Mode: logical
                     Hits: 1  Misses: 1  Evictions: 0  Overflows: 0  Memory Usage: 1kB
                     Buffers: shared hit=2
                     ->  Index Scan using uq_screens_id_cinema on screens  (cost=0.14..6.15 rows=1 width=27) (actual time=0.002..0.002 rows=1 loops=1)
                           Index Cond: (id = showtimes.screen_id)
                           Buffers: shared hit=2
 Planning:
   Buffers: shared hit=6
 Planning Time: 0.429 ms
 Execution Time: 0.079 ms
```

Toàn bộ điều kiện `(status, cinema_id, format, starts_at)` khớp trọn 4 cột của `idx_showtimes_cinema_search` (`0,011 ms` ở Index Scan, tổng `0,079 ms`).

#### Q1a_movie — Danh sách suất chiếu lọc theo phim và ngày VN (`Kế hoạch mặc định`)

```text
 Limit  (cost=5.15..5.15 rows=3 width=142) (actual time=0.084..0.088 rows=3 loops=1)
   Buffers: shared hit=4
   ->  Sort  (cost=5.15..5.15 rows=3 width=142) (actual time=0.082..0.085 rows=3 loops=1)
         Sort Key: showtimes.starts_at, showtimes.id
         Sort Method: quicksort  Memory: 25kB
         Buffers: shared hit=4
         ->  Hash Join  (cost=2.34..5.12 rows=3 width=142) (actual time=0.063..0.071 rows=3 loops=1)
               Hash Cond: (showtimes.screen_id = screens.id)
               Buffers: shared hit=4
               ->  Hash Join  (cost=1.11..3.89 rows=3 width=131) (actual time=0.032..0.039 rows=3 loops=1)
                     Hash Cond: (showtimes.cinema_id = cinemas.id)
                     Buffers: shared hit=3
                     ->  Nested Loop  (cost=0.00..2.76 rows=3 width=113) (actual time=0.016..0.020 rows=3 loops=1)
                           Buffers: shared hit=2
                           ->  Seq Scan on movies  (cost=0.00..1.09 rows=1 width=38) (actual time=0.008..0.008 rows=1 loops=1)
                                 Filter: (id = '55555555-5555-4555-8555-555555555501'::uuid)
                                 Rows Removed by Filter: 6
                                 Buffers: shared hit=1
                           ->  Seq Scan on showtimes  (cost=0.00..1.64 rows=3 width=91) (actual time=0.006..0.010 rows=3 loops=1)
                                 Filter: ((starts_at >= '2026-12-27 17:00:00+00'::timestamp with time zone) AND (starts_at < '2026-12-28 17:00:00+00'::timestamp with time zone) AND (movie_id = '55555555-5555-4555-8555-555555555501'::uuid) AND ((status)::text = 'on_sale'::text))
                                 Rows Removed by Filter: 29
                                 Buffers: shared hit=1
                     ->  Hash  (cost=1.05..1.05 rows=5 width=34) (actual time=0.006..0.007 rows=5 loops=1)
                           Buckets: 1024  Batches: 1  Memory Usage: 9kB
                           Buffers: shared hit=1
                           ->  Seq Scan on cinemas  (cost=0.00..1.05 rows=5 width=34) (actual time=0.004..0.005 rows=5 loops=1)
                                 Buffers: shared hit=1
               ->  Hash  (cost=1.10..1.10 rows=10 width=27) (actual time=0.022..0.022 rows=10 loops=1)
                     Buckets: 1024  Batches: 1  Memory Usage: 9kB
                     Buffers: shared hit=1
                     ->  Seq Scan on screens  (cost=0.00..1.10 rows=10 width=27) (actual time=0.015..0.016 rows=10 loops=1)
                           Buffers: shared hit=1
 Planning:
   Buffers: shared hit=10
 Planning Time: 0.721 ms
 Execution Time: 0.155 ms
```

#### Q1b — Lịch chiếu lọc theo ngày + khung giờ tối (`timeSlot=evening`) & Q1c (`loadActivePricingContext`)

```text
-- Q1b (Execution Time: 0.366 ms, Planning Time: 0.477 ms, shared hit=4)
 Limit  (cost=5.42..5.43 rows=1 width=142) (actual time=0.317..0.319 rows=5 loops=1)
   Buffers: shared hit=4
   ->  Sort  (cost=5.42..5.43 rows=1 width=142) (actual time=0.316..0.317 rows=5 loops=1)
         Sort Key: showtimes.starts_at, showtimes.id
         Sort Method: quicksort  Memory: 26kB
         Buffers: shared hit=4
         ->  Hash Join  (cost=4.26..5.41 rows=1 width=142) (actual time=0.307..0.310 rows=5 loops=1)
...
                                             ->  Seq Scan on showtimes  (cost=0.00..2.04 rows=1 width=91) (actual time=0.229..0.238 rows=5 loops=1)
                                                   Filter: ((starts_at >= '2026-12-27 17:00:00+00'::timestamp with time zone) AND (starts_at < '2026-12-28 17:00:00+00'::timestamp with time zone) AND ((status)::text = 'on_sale'::text) AND (EXTRACT(hour FROM (starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)) >= '17'::numeric) AND (EXTRACT(hour FROM (starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)) < '22'::numeric))
                                                   Rows Removed by Filter: 27
                                                   Buffers: shared hit=1

-- Q1c: loadActivePricingContext (Execution Time: 0.119 ms, Planning Time: 0.228 ms, shared hit=1)
 Seq Scan on pricing_rules  (cost=0.00..1.55 rows=11 width=188) (actual time=0.094..0.106 rows=11 loops=1)
   Filter: (is_active AND ((cinema_id IS NULL) OR (cinema_id = '11111111-1111-4111-8111-111111111101'::uuid)) AND ((format)::text = '2D'::text))
   Rows Removed by Filter: 18
   Buffers: shared hit=1
```

> **Lưu ý từ `Q1b`:** Biểu thức `EXTRACT(HOUR FROM (showtimes.starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh'))` không sargable ở mức index (cũng khiến planner ước lượng `rows=1` so với thực tế `rows=5`), nhưng khi đi kèm bộ lọc ngày sargable `starts_at >= startIso AND starts_at < endIso` thì số ứng viên mỗi ngày rất nhỏ; bổ sung index `(status, starts_at)` cho `showtimes` sẽ giúp truy vấn toàn chuỗi không bị quét toàn bảng khi dữ liệu tích lũy qua nhiều tháng.

### 5.2. Nhóm truy vấn Sơ đồ ghế (`GET /api/v1/showtimes/:showtimeId/seats`)

#### Q2a — Đọc metadata suất chiếu & phòng (`0,049 ms`)

```text
 Limit  (cost=1.41..2.55 rows=1 width=74) (actual time=0.031..0.032 rows=1 loops=1)
   Buffers: shared hit=2
   ->  Hash Join  (cost=1.41..2.55 rows=1 width=74) (actual time=0.030..0.031 rows=1 loops=1)
         Hash Cond: (screens.id = showtimes.screen_id)
         Buffers: shared hit=2
         ->  Seq Scan on screens  (cost=0.00..1.10 rows=10 width=31) (actual time=0.006..0.006 rows=1 loops=1)
               Buffers: shared hit=1
         ->  Hash  (cost=1.40..1.40 rows=1 width=59) (actual time=0.008..0.009 rows=1 loops=1)
               Buckets: 1024  Batches: 1  Memory Usage: 9kB
               Buffers: shared hit=1
               ->  Seq Scan on showtimes  (cost=0.00..1.40 rows=1 width=59) (actual time=0.005..0.006 rows=1 loops=1)
                     Filter: (id = '77777777-7777-4777-8777-777777777701'::uuid)
                     Rows Removed by Filter: 31
                     Buffers: shared hit=1
 Planning:
   Buffers: shared hit=10
 Planning Time: 0.208 ms
 Execution Time: 0.049 ms
```

#### Q2b — Truy vấn `LEFT JOIN` trạng thái ghế của phòng chiếu 96 ghế (`Kế hoạch mặc định`)

```text
 Sort  (cost=31.27..31.51 rows=96 width=80) (actual time=0.231..0.237 rows=96 loops=1)
   Sort Key: s.grid_row, s.grid_col
   Sort Method: quicksort  Memory: 31kB
   Buffers: shared hit=12
   ->  Hash Left Join  (cost=13.68..28.11 rows=96 width=80) (actual time=0.128..0.167 rows=96 loops=1)
         Hash Cond: (s.id = bs.seat_id)
         Buffers: shared hit=9
         ->  Hash Left Join  (cost=6.40..19.85 rows=96 width=54) (actual time=0.065..0.091 rows=96 loops=1)
               Hash Cond: (s.id = sh.seat_id)
               Buffers: shared hit=5
               ->  Bitmap Heap Scan on seats s  (cost=5.02..18.22 rows=96 width=38) (actual time=0.033..0.046 rows=96 loops=1)
                     Recheck Cond: (screen_id = '22222222-2222-4222-8222-222222222201'::uuid)
                     Filter: is_active
                     Heap Blocks: exact=2
                     Buffers: shared hit=4
                     ->  Bitmap Index Scan on uq_seats_screen_grid  (cost=0.00..5.00 rows=96 width=0) (actual time=0.019..0.019 rows=96 loops=1)
                           Index Cond: (screen_id = '22222222-2222-4222-8222-222222222201'::uuid)
                           Buffers: shared hit=2
               ->  Hash  (cost=1.28..1.28 rows=8 width=32) (actual time=0.026..0.026 rows=6 loops=1)
                     Buckets: 1024  Batches: 1  Memory Usage: 9kB
                     Buffers: shared hit=1
                     ->  Seq Scan on seat_holds sh  (cost=0.00..1.28 rows=8 width=32) (actual time=0.019..0.021 rows=6 loops=1)
                           Filter: ((showtime_id = '77777777-7777-4777-8777-777777777701'::uuid) AND (expires_at > now()))
                           Rows Removed by Filter: 10
                           Buffers: shared hit=1
         ->  Hash  (cost=7.03..7.03 rows=20 width=42) (actual time=0.054..0.054 rows=20 loops=1)
               Buckets: 1024  Batches: 1  Memory Usage: 10kB
               Buffers: shared hit=4
               ->  Seq Scan on booking_seats bs  (cost=0.00..7.03 rows=20 width=42) (actual time=0.017..0.051 rows=20 loops=1)
                     Filter: (((status)::text = ANY ('{pending_payment,confirmed}'::text[])) AND (showtime_id = '77777777-7777-4777-8777-777777777701'::uuid))
                     Rows Removed by Filter: 182
                     Buffers: shared hit=4
 Planning:
   Buffers: shared hit=381
 Planning Time: 1.185 ms
 Execution Time: 0.291 ms
```

**Xác nhận bổ sung khả dụng index (`SET LOCAL enable_seqscan = off`, `ROLLBACK`):**

```text
 Sort  (cost=39.86..40.10 rows=96 width=65) (actual time=0.121..0.126 rows=96 loops=1)
   Sort Key: s.grid_row, s.grid_col
   Sort Method: quicksort  Memory: 29kB
   Buffers: shared hit=9
   ->  Hash Left Join  (cost=22.27..36.70 rows=96 width=65) (actual time=0.063..0.098 rows=96 loops=1)
         Hash Cond: (s.id = bs.seat_id)
         Buffers: shared hit=9
         ->  Hash Left Join  (cost=13.42..26.87 rows=96 width=39) (actual time=0.043..0.067 rows=96 loops=1)
               Hash Cond: (s.id = sh.seat_id)
               Buffers: shared hit=6
               ->  Bitmap Heap Scan on seats s  (cost=5.02..18.22 rows=96 width=23) (actual time=0.018..0.029 rows=96 loops=1)
                     Recheck Cond: (screen_id = '22222222-2222-4222-8222-222222222201'::uuid)
                     Filter: is_active
                     Heap Blocks: exact=2
                     Buffers: shared hit=4
                     ->  Bitmap Index Scan on uq_seats_screen_grid  (cost=0.00..5.00 rows=96 width=0) (actual time=0.010..0.010 rows=96 loops=1)
                           Index Cond: (screen_id = '22222222-2222-4222-8222-222222222201'::uuid)
                           Buffers: shared hit=2
               ->  Hash  (cost=8.30..8.30 rows=8 width=32) (actual time=0.021..0.022 rows=6 loops=1)
                     Buckets: 1024  Batches: 1  Memory Usage: 9kB
                     Buffers: shared hit=2
                     ->  Index Scan using idx_seat_holds_showtime_expires on seat_holds sh  (cost=0.14..8.30 rows=8 width=32) (actual time=0.017..0.019 rows=6 loops=1)
                           Index Cond: ((showtime_id = '77777777-7777-4777-8777-777777777701'::uuid) AND (expires_at > now()))
                           Buffers: shared hit=2
         ->  Hash  (cost=8.60..8.60 rows=20 width=42) (actual time=0.017..0.017 rows=20 loops=1)
               Buckets: 1024  Batches: 1  Memory Usage: 10kB
               Buffers: shared hit=3
               ->  Bitmap Heap Scan on booking_seats bs  (cost=4.30..8.60 rows=20 width=42) (actual time=0.009..0.014 rows=20 loops=1)
                     Recheck Cond: ((showtime_id = '77777777-7777-4777-8777-777777777701'::uuid) AND ((status)::text = ANY ('{pending_payment,confirmed}'::text[])))
                     Heap Blocks: exact=2
                     Buffers: shared hit=3
                     ->  Bitmap Index Scan on uq_booking_seats_active  (cost=0.00..4.29 rows=20 width=0) (actual time=0.005..0.005 rows=20 loops=1)
                           Index Cond: (showtime_id = '77777777-7777-4777-8777-777777777701'::uuid)
                           Buffers: shared hit=1
 Planning Time: 0.373 ms
 Execution Time: 0.161 ms
```

Cả 3 bảng tham gia `LEFT JOIN` đều dùng đúng index thiết kế (`uq_seats_screen_grid`, `idx_seat_holds_showtime_expires`, và **Partial Unique Index** `uq_booking_seats_active`); loại sạch `4` hold hết hạn (`10 -> 6` dòng) và `4` ghế `cancelled` (`24 -> 20` dòng) ngay tại bước scan index. Thời gian thực thi DB chỉ `0,291 ms` mặc định (`0,161 ms` qua index), đưa tổng API về trung vị `5,07 ms` / max `7,53 ms` (`< 100 ms`).

### 5.3. Nhóm truy vấn Báo cáo Doanh thu & Tỷ lệ lấp đầy (`S3-09`, `S3-14`)

#### Q3a — Báo cáo doanh thu toàn chuỗi theo ngày (`groupBy=day`, 2 CTE chống nhân bản combo)

```text
 Sort  (cost=27.49..27.62 rows=54 width=96) (actual time=0.377..0.380 rows=4 loops=1)
   Sort Key: (to_char((fb.starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text), 'YYYY-MM-DD'::text))
   Sort Method: quicksort  Memory: 25kB
   Buffers: shared hit=13
   CTE filtered_bookings
     ->  Hash Join  (cost=1.88..8.06 rows=60 width=68) (actual time=0.038..0.068 rows=60 loops=1)
           Hash Cond: (b.showtime_id = s.id)
           Buffers: shared hit=6
           ->  Seq Scan on bookings b  (cost=0.00..6.00 rows=60 width=60) (actual time=0.016..0.034 rows=60 loops=1)
                 Filter: ((status)::text = 'confirmed'::text)
                 Rows Removed by Filter: 20
                 Buffers: shared hit=5
           ->  Hash  (cost=1.48..1.48 rows=32 width=40) (actual time=0.012..0.013 rows=32 loops=1)
                 Buckets: 1024  Batches: 1  Memory Usage: 11kB
                 Buffers: shared hit=1
                 ->  Seq Scan on showtimes s  (cost=0.00..1.48 rows=32 width=40) (actual time=0.004..0.007 rows=32 loops=1)
                       Filter: ((starts_at >= '2026-12-26 17:00:00+00'::timestamp with time zone) AND (starts_at < '2026-12-30 17:00:00+00'::timestamp with time zone))
                       Buffers: shared hit=1
   ->  HashAggregate  (cost=16.52..17.87 rows=54 width=96) (actual time=0.353..0.355 rows=4 loops=1)
         Group Key: to_char((fb.starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text), 'YYYY-MM-DD'::text), to_char((fb.starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text), 'DD/MM/YYYY'::text)
         Batches: 1  Memory Usage: 24kB
         Buffers: shared hit=10
         ->  Hash Left Join  (cost=13.50..15.47 rows=60 width=96) (actual time=0.250..0.331 rows=60 loops=1)
               Hash Cond: (fb.booking_id = btc.booking_id)
               Buffers: shared hit=10
               ->  CTE Scan on filtered_bookings fb  (cost=0.00..1.20 rows=60 width=36) (actual time=0.040..0.046 rows=60 loops=1)
                     Buffers: shared hit=5
               ->  Hash  (cost=12.53..12.53 rows=78 width=20) (actual time=0.182..0.183 rows=60 loops=1)
                     Buckets: 1024  Batches: 1  Memory Usage: 12kB
                     Buffers: shared hit=5
                     ->  Subquery Scan on btc  (cost=10.77..12.53 rows=78 width=20) (actual time=0.161..0.172 rows=60 loops=1)
                           Buffers: shared hit=5
                           ->  HashAggregate  (cost=10.77..11.75 rows=78 width=20) (actual time=0.160..0.167 rows=60 loops=1)
                                 Group Key: bs.booking_id
                                 Batches: 1  Memory Usage: 24kB
                                 Buffers: shared hit=5
                                 ->  Hash Join  (cost=1.95..10.20 rows=115 width=16) (actual time=0.089..0.136 rows=153 loops=1)
                                       Hash Cond: (bs.booking_id = fb_1.booking_id)
                                       Buffers: shared hit=5
                                       ->  Seq Scan on booking_seats bs  (cost=0.00..6.53 rows=153 width=16) (actual time=0.006..0.032 rows=153 loops=1)
                                             Filter: ((status)::text = 'confirmed'::text)
                                             Rows Removed by Filter: 49
                                             Buffers: shared hit=4
                                       ->  Hash  (cost=1.20..1.20 rows=60 width=16) (actual time=0.069..0.070 rows=60 loops=1)
                                             Buckets: 1024  Batches: 1  Memory Usage: 11kB
                                             Buffers: shared hit=1
                                             ->  CTE Scan on filtered_bookings fb_1  (cost=0.00..1.20 rows=60 width=16) (actual time=0.001..0.045 rows=60 loops=1)
                                                   Buffers: shared hit=1
 Planning:
   Buffers: shared hit=153
 Planning Time: 0.776 ms
 Execution Time: 0.457 ms
```

#### Q3b — Báo cáo doanh thu theo phim, lọc 1 rạp (`cinemaId` Manager scope)

- Kế hoạch mặc định (`Execution Time: 0.277 ms`, `Planning Time: 0.544 ms`, `Buffers: shared hit=14`): lọc `26` đơn `confirmed` trên `11` suất chiếu của `AURA Làng Đại Học`, tổng hợp `68` vé qua CTE `booking_ticket_counts` trước khi `Hash Right Join` về `filtered_bookings` để không nhân đôi `concessions_total_vnd`.
- Xác nhận bổ sung khả dụng index (`SET LOCAL enable_seqscan = off`, `ROLLBACK`):

```text
 Sort  (cost=38.95..38.96 rows=7 width=70) (actual time=0.210..0.212 rows=4 loops=1)
   Sort Key: (COALESCE(sum(fb.total_amount_vnd), '0'::bigint)) DESC, m.title, ((fb.movie_id)::text)
   Sort Method: quicksort  Memory: 25kB
   Buffers: shared hit=19
   CTE filtered_bookings
     ->  Hash Join  (cost=12.95..18.46 rows=10 width=68) (actual time=0.037..0.049 rows=26 loops=1)
           Hash Cond: (b.showtime_id = s.id)
           Buffers: shared hit=6
           ->  Bitmap Heap Scan on bookings b  (cost=4.43..9.85 rows=28 width=60) (actual time=0.020..0.026 rows=26 loops=1)
                 Recheck Cond: ((cinema_id = '11111111-1111-4111-8111-111111111101'::uuid) AND ((status)::text = 'confirmed'::text))
                 Heap Blocks: exact=3
                 Buffers: shared hit=4
                 ->  Bitmap Index Scan on idx_bookings_cinema_status_confirmed  (cost=0.00..4.42 rows=28 width=0) (actual time=0.012..0.013 rows=26 loops=1)
                       Index Cond: ((cinema_id = '11111111-1111-4111-8111-111111111101'::uuid) AND ((status)::text = 'confirmed'::text))
                       Buffers: shared hit=1
           ->  Hash  (cost=8.38..8.38 rows=11 width=40) (actual time=0.011..0.011 rows=11 loops=1)
                 Buckets: 1024  Batches: 1  Memory Usage: 9kB
                 Buffers: shared hit=2
                 ->  Index Scan using idx_showtimes_cinema_starts on showtimes s  (cost=0.14..8.38 rows=11 width=40) (actual time=0.006..0.008 rows=11 loops=1)
                       Index Cond: ((cinema_id = '11111111-1111-4111-8111-111111111101'::uuid) AND (starts_at >= '2026-12-26 17:00:00+00'::timestamp with time zone) AND (starts_at < '2026-12-30 17:00:00+00'::timestamp with time zone))
                       Buffers: shared hit=2
...
                     ->  Memoize  (cost=0.14..1.36 rows=1 width=38) (actual time=0.001..0.001 rows=1 loops=26)
                           Cache Key: fb.movie_id
                           Cache Mode: logical
                           Hits: 22  Misses: 4  Evictions: 0  Overflows: 0  Memory Usage: 1kB
                           Buffers: shared hit=8
                           ->  Index Scan using movies_pkey on movies m  (cost=0.13..1.35 rows=1 width=38) (actual time=0.002..0.002 rows=1 loops=4)
                                 Index Cond: (id = fb.movie_id)
                                 Buffers: shared hit=8
 Planning Time: 0.426 ms
 Execution Time: 0.269 ms
```

#### Q3c & Q3d — Báo cáo tỷ lệ lấp đầy (`S3-14`: 3 CTE `filtered_showtimes`, `screen_capacities`, `sold_seat_counts`)

```text
-- Q3c: Occupancy toàn chuỗi (Kế hoạch mặc định — Execution Time: 1.223 ms, Planning Time: 1.006 ms, shared hit=25)
 Sort  (cost=56.45..56.53 rows=32 width=131) (actual time=0.949..0.959 rows=32 loops=1)
   Sort Key: fs.starts_at, fs.showtime_id
   Sort Method: quicksort  Memory: 29kB
   Buffers: shared hit=25
   CTE filtered_showtimes
     ->  Seq Scan on showtimes s  (cost=0.00..1.60 rows=32 width=72) (actual time=0.008..0.016 rows=32 loops=1)
           Filter: ((starts_at >= '2026-12-26 17:00:00+00'::timestamp with time zone) AND (starts_at < '2026-12-30 17:00:00+00'::timestamp with time zone) AND ((status)::text = ANY ('{on_sale,started,completed}'::text[])))
           Buffers: shared hit=1
   ->  Hash Left Join  (cost=52.79..54.05 rows=32 width=131) (actual time=0.872..0.914 rows=32 loops=1)
...
               ->  HashAggregate  (cost=30.93..31.06 rows=10 width=20) (actual time=0.431..0.434 rows=10 loops=1)
                     Group Key: st.screen_id
                     ->  Hash Join  (cost=0.94..26.13 rows=960 width=16) (actual time=0.057..0.323 rows=960 loops=1)
                           ->  Seq Scan on seats st  (cost=0.00..21.60 rows=960 width=16) (actual time=0.007..0.160 rows=960 loops=1)
                                 Filter: is_active
...
         ->  Subquery Scan on ssc  (cost=16.90..17.62 rows=32 width=20) (actual time=0.253..0.259 rows=32 loops=1)
               ->  HashAggregate  (cost=16.90..17.30 rows=32 width=20) (actual time=0.252..0.256 rows=32 loops=1)
                     ->  Hash Join  (cost=7.79..16.32 rows=115 width=16) (actual time=0.123..0.224 rows=153 loops=1)
                           ->  Seq Scan on booking_seats bs  (cost=0.00..6.53 rows=153 width=32) ...
                           ->  Seq Scan on bookings b  (cost=0.00..6.00 rows=60 width=16) ...
```

- **Q3d (Occupancy lọc 1 rạp, kế hoạch mặc định):** `Planning Time: 1.433 ms`, `Execution Time: 0.725 ms`, `Buffers: shared hit=25`, trả đúng `11` suất chiếu của `AURA Làng Đại Học` và `68` ghế đã bán trên `2` phòng (`192` ghế khả dụng).
- **Xác nhận bổ sung khả dụng index cho Q3d (`SET LOCAL enable_seqscan = off`, `ROLLBACK`):** PostgreSQL dùng `Index Scan using idx_showtimes_cinema_search` trên `showtimes` (`0,026 ms`), `Nested Loop` + `Bitmap Index Scan on idx_seats_screen_active` cho `screen_capacities` (`2` phòng × `96` ghế), `Bitmap Index Scan on uq_booking_seats_active` + `idx_bookings_showtime_status`, và `Memoize` qua `cinemas_pkey`, `uq_screens_id_cinema`, `movies_pkey` — `Execution Time: 0.444 ms`, `Buffers: shared hit=31`.

### 5.4. Nhóm truy vấn Đặt chỗ (`S3-16`), Khán giả & Tìm kiếm phim không dấu

#### Q4a — Danh sách đặt chỗ của khách hàng (`GET /api/v1/bookings`) & Batch metadata suất chiếu

```text
-- Q4a: bookings WHERE user_id = $1 (Kế hoạch mặc định — Execution Time: 0.080 ms, shared hit=5)
 Limit  (cost=6.64..6.69 rows=20 width=382) (actual time=0.045..0.048 rows=20 loops=1)
   Buffers: shared hit=5
   ->  Sort  (cost=6.64..6.71 rows=27 width=382) (actual time=0.040..0.041 rows=20 loops=1)
         Sort Key: created_at DESC, id DESC
         Sort Method: quicksort  Memory: 31kB
         Buffers: shared hit=5
         ->  Seq Scan on bookings  (cost=0.00..6.00 rows=27 width=382) (actual time=0.011..0.022 rows=27 loops=1)
               Filter: (user_id = '33333333-3333-4333-8333-333333333304'::uuid)
               Rows Removed by Filter: 53
               Buffers: shared hit=5

-- SUPP Q4a (enable_seqscan = off — Execution Time: 0.047 ms, shared hit=4)
 Limit  (cost=10.33..10.38 rows=20 width=382) (actual time=0.032..0.034 rows=20 loops=1)
   Buffers: shared hit=4
   ->  Sort  (cost=10.33..10.40 rows=27 width=382) (actual time=0.031..0.032 rows=20 loops=1)
         Sort Key: created_at DESC, id DESC
         Sort Method: quicksort  Memory: 31kB
         Buffers: shared hit=4
         ->  Bitmap Heap Scan on bookings  (cost=4.35..9.69 rows=27 width=382) (actual time=0.018..0.022 rows=27 loops=1)
               Recheck Cond: (user_id = '33333333-3333-4333-8333-333333333304'::uuid)
               Heap Blocks: exact=3
               Buffers: shared hit=4
               ->  Bitmap Index Scan on idx_bookings_user_created  (cost=0.00..4.34 rows=27 width=0) (actual time=0.008..0.008 rows=27 loops=1)
                     Index Cond: (user_id = '33333333-3333-4333-8333-333333333304'::uuid)
                     Buffers: shared hit=1

-- Q4a_showtime_batch: loadShowtimeMetadataBatched S3-16 (Execution Time: 0.069 ms, shared hit=4)
 Hash Join  (cost=3.50..5.08 rows=5 width=142) (actual time=0.035..0.042 rows=5 loops=1)
   ...
   ->  Seq Scan on showtimes st  (cost=0.00..1.52 rows=5 width=91) (actual time=0.004..0.007 rows=5 loops=1)
         Filter: (id = ANY ('{...}'::uuid[]))
```

#### Danh sách khán giả (`GET /api/v1/showtimes/:showtimeId/attendees` — suất `...7701`)

```text
 Limit  (cost=23.24..23.25 rows=2 width=208) (actual time=0.200..0.203 rows=18 loops=1)
   Buffers: shared hit=74
   ->  Sort  (cost=23.24..23.25 rows=2 width=208) (actual time=0.199..0.201 rows=18 loops=1)
         Sort Key: s.grid_row, s.grid_col, bs.seat_code_snapshot, bs.id
         Sort Method: quicksort  Memory: 29kB
         Buffers: shared hit=74
         ->  Nested Loop Left Join  (cost=6.71..23.23 rows=2 width=208) (actual time=0.084..0.157 rows=18 loops=1)
               Buffers: shared hit=65
               ->  Nested Loop Left Join  (cost=6.56..21.96 rows=2 width=172) (actual time=0.073..0.136 rows=18 loops=1)
                     Buffers: shared hit=63
                     ->  Hash Join  (cost=6.29..13.36 rows=2 width=168) (actual time=0.063..0.096 rows=18 loops=1)
                           Hash Cond: (bs.booking_id = b.id)
                           Buffers: shared hit=9
                           ->  Seq Scan on booking_seats bs ... (actual time=0.013..0.038 rows=18 loops=1)
                           ->  Hash ... -> Seq Scan on bookings b ... (actual time=0.010..0.029 rows=6 loops=1)
                     ->  Index Scan using seats_pkey on seats s  (cost=0.28..4.29 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=18)
                           Index Cond: (id = bs.seat_id)
                           Buffers: shared hit=54
               ->  Memoize  (cost=0.15..0.83 rows=1 width=52) (actual time=0.001..0.001 rows=0 loops=18)
                     Cache Key: bs.checked_in_by
                     Hits: 16  Misses: 2  Buffers: shared hit=2
 Planning Time: 1.426 ms
 Execution Time: 0.285 ms
```

#### Q4b — Tìm kiếm phim không dấu tiếng Việt (`GET /api/v1/movies/autocomplete?q=trai`)

- **Kế hoạch mặc định:** `Seq Scan on movies` mất `Execution Time: 0.833 ms` (`Buffers: shared hit=28`) do phải gọi `immutable_unaccent(title)` trên cả 7 hàng.
- **Xác nhận bổ sung khả dụng index (`SET LOCAL enable_seqscan = off`, `ROLLBACK`):** dùng trực tiếp GIN trigram index `idx_movies_title_unaccent_trgm`, giảm thời gian thực thi xuống `0.235 ms` (`Buffers: shared hit=5`):

```text
 Limit  (cost=21.76..21.77 rows=1 width=107) (actual time=0.090..0.091 rows=1 loops=1)
   Buffers: shared hit=5
   ->  Sort  (cost=21.76..21.77 rows=1 width=107) (actual time=0.089..0.090 rows=1 loops=1)
         Sort Key: (CASE WHEN (immutable_unaccent((title)::text) ~~* 'trai%'::text) THEN 0 ELSE 1 END), (CASE status WHEN 'now_showing'::text THEN 0 WHEN 'coming_soon'::text THEN 1 ELSE 2 END), release_date DESC, title, id
         Sort Method: quicksort  Memory: 25kB
         Buffers: shared hit=5
         ->  Bitmap Heap Scan on movies  (cost=17.23..21.75 rows=1 width=107) (actual time=0.084..0.085 rows=1 loops=1)
               Recheck Cond: (immutable_unaccent((title)::text) ~~* '%trai%'::text)
               Heap Blocks: exact=1
               Buffers: shared hit=5
               ->  Bitmap Index Scan on idx_movies_title_unaccent_trgm  (cost=0.00..17.23 rows=1 width=0) (actual time=0.012..0.012 rows=1 loops=1)
                     Index Cond: (immutable_unaccent((title)::text) ~~* '%trai%'::text)
                     Buffers: shared hit=4
 Planning Time: 0.120 ms
 Execution Time: 0.235 ms
```

---

## 6. Kiểm toán truy vấn N+1 & Số lần gọi SQL

Sau khi hoàn tất các phép đo tốc độ, nhóm bật tạm `ALTER SYSTEM SET log_statement = 'all'` trên `cinema-perf-postgres-1`, gọi 1 request sạch cho từng endpoint (ngăn cách bằng marker SQL) rồi tắt lại bằng `ALTER SYSTEM RESET log_statement`. Kết quả log thực tế từ PostgreSQL xác nhận chính xác số câu SQL phát sinh cho mỗi API:

| Endpoint kiểm tra | Số câu SQL đo được | Chi tiết câu lệnh PostgreSQL phát sinh | Độ phức tạp theo N bản ghi |
| --- | ---: | --- | --- |
| `GET /api/v1/showtimes?...` | 4 | `COUNT(*)` + trang `showtimes JOIN movies JOIN cinemas JOIN screens` + song song `pricing_rules` & `holidays` | `O(1)` — Không N+1 |
| `GET /api/v1/showtimes/:id/seats` | 4 | Header `showtimes JOIN screens` + song song `seats LEFT JOIN seat_holds LEFT JOIN booking_seats`, `pricing_rules`, `holidays` | `O(1)` — Không N+1 |
| `GET /api/v1/reports/revenue` | 1 | 1 truy vấn 2 CTE (`filtered_bookings`, `booking_ticket_counts`) | `O(1)` — Không N+1 |
| `GET /api/v1/reports/occupancy` | 1 | 1 truy vấn 3 CTE (`filtered_showtimes`, `screen_capacities`, `sold_seat_counts`) | `O(1)` — Không N+1 |
| `GET /api/v1/bookings` (`customer`) | 5 | `COUNT(*)` + trang `bookings` + song song 3 truy vấn lô (`booking_seats WHERE booking_id IN (...)`, `booking_concessions WHERE booking_id IN (...)`, `showtimes JOIN ... WHERE st.id IN (...)` từ `S3-16`) | `O(1)` — Không N+1 |
| `GET /api/v1/bookings` (`manager`) | 5 | Như trên, bổ sung điều kiện `WHERE cinema_id = $1`; `loadShowtimeMetadataBatched` khử trùng chỉ còn 10 ID suất chiếu trong `IN ($1..$10)` | `O(1)` — Không N+1 |
| `GET /api/v1/showtimes/:id/attendees` | 4 (không lọc) / 5 (có lọc) | (1) `scopeToCinema` đọc `cinema_id` từ `showtimes` + (2) `listShowtimeAttendees` đọc lại `id, cinema_id` từ `showtimes` + (3) summary `COUNT` + (4) trang khán giả [+ (5) `COUNT(*)` khi có `status`/`q`] | `O(1)` — Không N+1 |
| `GET /api/v1/movies?status=...&q=...` | 3 | `COUNT(*)` + trang `movies` + 1 truy vấn lô `movie_genres JOIN genres WHERE movie_id IN (...)` | `O(1)` — Không N+1 |
| `GET /api/v1/movies/autocomplete?q=...` | 1 | 1 truy vấn `movies WHERE immutable_unaccent(title) ILIKE ... LIMIT 8` | `O(1)` — Không N+1 |

### Các điểm ghi nhận khi rà soát mã nguồn & log SQL

1. **Không phát hiện bất kỳ lỗi truy vấn N+1 nào trên toàn bộ đường đọc (`GET`).** Các quan hệ `1-N` / `N-N` (`movie_genres`, `booking_seats`, `booking_concessions`, metadata `showtimes` cho danh sách đơn `S3-16`, `pricing_rules` & `holidays`) đều đã được tải theo lô (`WHERE ... IN (...)`) hoặc gộp thẳng bằng CTE/`LEFT JOIN`.
2. **Đường ghi có vòng lặp theo số ghế (`processPaymentWebhook`, `services/api/src/repositories/bookings.ts:1261-1295`):** Khi webhook `payment.succeeded` xác nhận đơn, mã thực hiện `1 + K` câu `UPDATE booking_seats` theo từng ghế (với `K <= 8` ghế do `maxActiveSeatsPerUser = 8`) nhằm sinh `ticket_qr_code` duy nhất và thử lại tối đa 3 lần nếu đụng unique `23505`. Đây là thiết kế chủ đích trên đường ghi đơn lẻ; ở quy mô lớn hơn có thể chuyển sang batch `UPDATE` trước rồi chỉ retry các dòng va chạm.
3. **Tra cứu trùng PK `showtimes` ở `GET /api/v1/showtimes/:showtimeId/attendees`:** Middleware `scopeToCinema` gọi `getShowtimeCinemaId` rồi `listShowtimeAttendees` lại truy vấn `showtimes` thêm 1 lần theo khóa chính (`4` câu SQL thay vì `3`). Dù vẫn là `O(1)` và độ trễ không đáng kể (`< 0,1 ms`), có thể tái sử dụng kết quả kiểm tra phạm vi nếu cần tinh gọn số round-trip.

---

## 7. Khuyến nghị tối ưu khi mở rộng & Giới hạn phạm vi

### Khuyến nghị chỉ mục khi dữ liệu tăng trưởng
1. **`CREATE INDEX idx_showtimes_status_starts ON showtimes (status, starts_at);`** — Hai chỉ mục hiện có (`idx_showtimes_cinema_search` và `idx_showtimes_movie_search`) đều đặt `cinema_id` hoặc `movie_id` ngay sau `status`, nên khi khách hoặc báo cáo lọc `status` + `date`/`starts_at` toàn chuỗi (như `Q1b`, `Q3c`), PostgreSQL phải quét nhiều nhánh hơn khi số suất chiếu tích lũy lên hàng chục nghìn dòng.
2. **`CREATE INDEX idx_bookings_cinema_created ON bookings (cinema_id, created_at DESC);`** — Phục vụ màn hình danh sách đặt chỗ của `manager`/`staff` (`GET /api/v1/bookings` khi không truyền `status`), tránh sắp xếp lại toàn bộ đơn của cụm rạp theo `created_at DESC, id DESC`.
3. **Rà soát lại `idx_bookings_cinema_status_confirmed (cinema_id, status, confirmed_at)`:** `getRevenueReport` (`services/api/src/repositories/reports.ts`) hiện lọc khoảng thời gian theo **ngày chiếu** (`showtimes.starts_at`, giờ VN) thay vì `bookings.confirmed_at`. Khi số đơn `confirmed` lớn, chỉ mục `(cinema_id, status, showtime_id)` sẽ giúp phép nối `filtered_bookings` đi thẳng bằng index tốt hơn cột `confirmed_at`.

### Giới hạn phạm vi kiểm thử (`S3-30`)
- Phép đo phản ánh hiệu năng 10 lượt gọi tuần tự trên môi trường Docker Compose cục bộ với 32 suất chiếu, 960 ghế và 80 đơn đặt bổ sung; kết quả chưa bao gồm bài test chịu tải đồng thời bằng `autocannon` (hạng mục mở rộng nêu trong `docs/web-project-short.md` §3.3).
