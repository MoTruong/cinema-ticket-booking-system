# Thiết kế Cơ sở Dữ liệu & ERD — Cinema Ticket Booking System (PostgreSQL 17)

> **Nhánh**: `docs/erd-database-design`  
> **Hệ quản trị CSDL**: PostgreSQL 17 + Knex 3 (migration & seed)  
> **Kiến trúc**: SOA — Cô lập dữ liệu nghiêm ngặt theo 3 dịch vụ độc lập (`cinema_api`, `cinema_payment`, `cinema_notification`).

---

## 1. Mục tiêu & Quyết định Kiến trúc

### 1.1. Ràng buộc từ đặc tả hệ thống
- **Cô lập dữ liệu theo dịch vụ**: 1 PostgreSQL 17 instance trong Docker Compose chứa **3 database độc lập** với **3 DB user riêng biệt** (`api_user`, `payment_user`, `notification_user`). Mỗi dịch vụ chỉ được kết nối và đọc/ghi trên CSDL của chính nó; **không có Foreign Key xuyên CSDL**, chỉ lưu ID logic (UUID).
- **Quy ước đặt tên**: Toàn bộ tên bảng, cột, chỉ mục, ràng buộc dùng **tiếng Anh (`snake_case`)**.
- **Khóa chính**: Dùng `UUID` (`gen_random_uuid()`) trên toàn hệ thống nhằm tránh lộ thứ tự ID và hỗ trợ chống IDOR (tra cứu vé công khai dùng thêm `booking_code` thân thiện).
- **Tiền tệ & Thời gian**:
  - Tiền tệ VND lưu bằng số nguyên (`INTEGER`, đơn vị đồng, không dùng số thực).
  - Mọi mốc thời gian dùng `TIMESTAMPTZ` (lưu UTC, hiển thị theo `Asia/Ho_Chi_Minh` qua `Intl`).
- **Bảo mật & Chống DoS mức CSDL**:
  - Cấu hình `statement_timeout` (ví dụ `5000ms`) cho kết nối PostgreSQL.
  - Tuyệt đối không lưu token dạng plain-text (`password_hash`, `token_hash` đều là chuỗi băm).
  - Bắt buộc phân trang `pageSize <= 100` và đánh chỉ mục cho mọi cột lọc, sắp xếp, nối bảng.

### 1.2. Các phương án thiết kế đã chốt
1. **Bảng giá vé — Phương án A (Pricing Rules Matrix)**:
   - Quản trị viên cấu hình bảng giá theo tổ hợp: cụm rạp (tùy chọn mặc định toàn chuỗi hoặc ghi đè theo rạp), định dạng chiếu (`2D`/`3D`/`IMAX`), loại ghế (`standard`/`vip`/`couple`), loại ngày (`weekday`/`weekend`/`holiday`) và khung giờ.
   - Khi đặt vé, hệ thống chụp lại giá tại thời điểm mua (`unit_price_vnd`) vào `booking_seats` và `booking_concessions` để không bị ảnh hưởng khi bảng giá thay đổi về sau.
2. **Trạng thái ghế & Giữ ghế — Cách 1 (`seat_holds` + Partial Unique Index trên `booking_seats`)**:
   - Không cần sinh sẵn hàng trăm dòng `showtime_seats` mỗi khi tạo suất chiếu.
   - `seat_holds` lưu khóa tạm thời có `expires_at`, dùng `UNIQUE (showtime_id, seat_id)` kết hợp upsert có điều kiện `WHERE seat_holds.expires_at <= NOW()` để khóa atomic.
   - `booking_seats` áp dụng **Partial Unique Index** `UNIQUE (showtime_id, seat_id) WHERE status IN ('pending_payment', 'confirmed')` để PostgreSQL chặn tuyệt đối trùng ghế (double-booking).
   - Truy vấn sơ đồ ghế (`GET /api/v1/showtimes/:id/seats`) dùng 1 câu SQL `LEFT JOIN` cho trạng thái ghế/giữ ghế kết hợp 1 truy vấn header `showtimes JOIN screens` và 2 truy vấn ngữ cảnh giá song song (`pricing_rules`, `holidays`) — tổng 4 câu SQL (`O(1)`, 2 vòng tuần tự DB), đáp ứng mục tiêu `< 100 ms` (đo thực tế trung vị `5,07 ms`, lớn nhất `7,53 ms`).

---

## 2. Sơ đồ ERD tổng thể (3 CSDL độc lập)

### 2.1. Core API Database (`cinema_api`)

```mermaid
erDiagram
    cinemas ||--o{ screens : "has"
    cinemas ||--o{ users : "scopes staff/manager"
    cinemas ||--o{ pricing_rules : "overrides"
    cinemas ||--o{ concession_items : "offers"
    cinemas ||--o{ showtimes : "hosts"
    cinemas ||--o{ bookings : "records"

    screens ||--o{ seats : "contains"
    screens ||--o{ showtimes : "schedules"

    movies ||--o{ movie_genres : "tagged"
    genres ||--o{ movie_genres : "classifies"
    movies ||--o{ showtimes : "screened in"

    users ||--o{ email_verification_tokens : "verifies"
    users ||--o{ password_reset_tokens : "resets"
    users ||--o{ refresh_tokens : "authenticates"
    users ||--o{ seat_holds : "holds"
    users ||--o{ bookings : "places"
    users ||--o{ booking_seats : "checks in"

    showtimes ||--o{ seat_holds : "locks"
    seats ||--o{ seat_holds : "locked by"
    showtimes ||--o{ bookings : "booked for"
    showtimes ||--o{ booking_seats : "allocates"
    seats ||--o{ booking_seats : "assigned to"

    bookings ||--o{ booking_seats : "includes"
    bookings ||--o{ booking_concessions : "adds"
    concession_items ||--o{ booking_concessions : "ordered as"
    bookings ||--o{ processed_webhook_events : "updated by"

    cinemas {
        uuid id PK
        varchar name
        varchar slug UK
        varchar address
        varchar city
        varchar phone
        boolean is_active
    }

    screens {
        uuid id PK
        uuid cinema_id FK
        varchar name
        text_array supported_formats
        smallint row_count
        smallint col_count
        boolean is_active
    }

    seats {
        uuid id PK
        uuid screen_id FK
        varchar row_label
        smallint seat_number
        varchar seat_code
        smallint grid_row
        smallint grid_col
        varchar seat_type
        varchar pair_group_code
        boolean is_active
    }

    users {
        uuid id PK
        varchar email UK
        varchar password_hash
        varchar full_name
        varchar phone
        varchar role
        uuid cinema_id FK
        boolean is_email_verified
        boolean is_active
        timestamptz locked_at
    }

    refresh_tokens {
        uuid id PK
        uuid user_id FK
        uuid family_id
        varchar token_hash UK
        uuid replaced_by_token_id FK
        timestamptz expires_at
        timestamptz revoked_at
        varchar revoked_reason
    }

    email_verification_tokens {
        uuid id PK
        uuid user_id FK
        varchar token_hash UK
        timestamptz expires_at
        timestamptz used_at
    }

    password_reset_tokens {
        uuid id PK
        uuid user_id FK
        varchar token_hash UK
        timestamptz expires_at
        timestamptz used_at
    }

    movies {
        uuid id PK
        varchar title
        varchar slug UK
        smallint duration_minutes
        date release_date
        date end_date
        varchar age_rating
        varchar status
    }

    genres {
        uuid id PK
        varchar name UK
        varchar slug UK
    }

    movie_genres {
        uuid movie_id PK,FK
        uuid genre_id PK,FK
    }

    pricing_rules {
        uuid id PK
        varchar name
        uuid cinema_id FK
        varchar format
        varchar seat_type
        varchar day_type
        varchar time_slot
        integer price_vnd
        date effective_from
        date effective_to
        smallint priority
        boolean is_active
    }

    holidays {
        date holiday_date PK
        varchar name
    }

    concession_items {
        uuid id PK
        uuid cinema_id FK
        varchar name
        integer price_vnd
        boolean is_active
    }

    showtimes {
        uuid id PK
        uuid movie_id FK
        uuid cinema_id FK
        uuid screen_id FK
        varchar format
        timestamptz starts_at
        timestamptz ends_at
        varchar status
        uuid created_by FK
    }

    seat_holds {
        uuid id PK
        uuid showtime_id FK
        uuid seat_id FK
        uuid hold_token
        uuid user_id FK
        inet ip_address
        timestamptz expires_at
    }

    bookings {
        uuid id PK
        varchar booking_code UK
        uuid showtime_id FK
        uuid cinema_id FK
        uuid user_id FK
        varchar customer_name
        varchar customer_email
        varchar customer_phone
        varchar guest_manage_token_hash
        varchar status
        integer seats_total_vnd
        integer concessions_total_vnd
        integer total_amount_vnd
        uuid payment_transaction_id
        timestamptz payment_expires_at
        timestamptz confirmed_at
        timestamptz cancelled_at
    }

    booking_seats {
        uuid id PK
        uuid booking_id FK
        uuid showtime_id FK
        uuid seat_id FK
        varchar seat_code_snapshot
        varchar seat_type_snapshot
        integer unit_price_vnd
        varchar status
        varchar ticket_qr_code UK
        timestamptz checked_in_at
        uuid checked_in_by FK
    }

    booking_concessions {
        uuid id PK
        uuid booking_id FK
        uuid concession_item_id FK
        varchar item_name_snapshot
        smallint quantity
        integer unit_price_vnd
        integer line_total_vnd
    }

    processed_webhook_events {
        uuid event_id PK
        varchar source_service
        varchar event_type
        uuid booking_id FK
        timestamptz processed_at
    }
```

### 2.2. Payment Database (`cinema_payment`)

```mermaid
erDiagram
    payment_transactions ||--o{ webhook_deliveries : "emits"

    payment_transactions {
        uuid id PK
        uuid booking_id
        varchar booking_code
        varchar idempotency_key UK
        integer amount_vnd
        varchar currency
        varchar provider
        varchar status
        varchar checkout_token_hash UK
        varchar request_fingerprint
        varchar request_id
        varchar failure_reason
        timestamptz expires_at
        timestamptz paid_at
        timestamptz completed_at
        timestamptz refunded_at
    }

    webhook_deliveries {
        uuid id PK
        uuid event_id UK
        uuid transaction_id FK
        varchar event_type
        varchar target_url
        jsonb payload
        varchar status
        smallint attempt_count
        smallint last_http_status
        timestamptz next_retry_at
        timestamptz delivered_at
    }
```

### 2.3. Notification Database (`cinema_notification`)

```mermaid
erDiagram
    notification_logs {
        uuid id PK
        uuid event_id UK
        varchar request_id
        varchar notification_type
        varchar recipient_email
        varchar subject
        uuid reference_id
        varchar status
        smallint attempt_count
        varchar provider_message_id
        text error_message
        timestamptz sent_at
    }
```

---

## 3. Chi tiết Cấu trúc Bảng, Ràng buộc & Chỉ mục

### 3.1. Database `cinema_api` (`services/api`)

> **PostgreSQL 17 Extensions cần bật trên `cinema_api`**:
> - `btree_gist`: phục vụ Exclusion Constraint chống chồng lấn lịch chiếu trên cùng phòng chiếu.
> - `pg_trgm`: phục vụ tìm kiếm gợi ý tự động (autocomplete) tên phim nhanh hơn với chỉ mục GIN.
> - `unaccent`: phục vụ tìm kiếm tên phim tiếng Việt không phân biệt dấu qua hàm `immutable_unaccent(text)` (migration `202612260007`).

#### Nhóm 1: Rạp, Phòng chiếu & Sơ đồ ghế

##### 1. `cinemas`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `name` | `VARCHAR(150)` | `NOT NULL` | Tên cụm rạp (VD: CGV Vincom Đồng Khởi) |
| `slug` | `VARCHAR(160)` | `NOT NULL UNIQUE` | Định danh URL |
| `address` | `VARCHAR(300)` | `NOT NULL` | Địa chỉ |
| `city` | `VARCHAR(100)` | `NOT NULL` | Tỉnh/Thành phố (dùng lọc rạp) |
| `phone` | `VARCHAR(20)` | `NULL` | Số điện thoại liên hệ |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Trạng thái hoạt động |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm cập nhật |

- **Indexes**: `idx_cinemas_city_active (city, is_active)`

##### 2. `screens`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `cinema_id` | `UUID` | `NOT NULL REFERENCES cinemas(id) ON DELETE CASCADE` | Cụm rạp sở hữu |
| `name` | `VARCHAR(100)` | `NOT NULL` | Tên phòng chiếu |
| `supported_formats` | `TEXT[]` | `NOT NULL DEFAULT ARRAY['2D']` | Định dạng hỗ trợ (`2D`, `3D`, `IMAX`) |
| `row_count` | `SMALLINT` | `NOT NULL CHECK (row_count BETWEEN 1 AND 30)` | Số hàng ghế trên lưới |
| `col_count` | `SMALLINT` | `NOT NULL CHECK (col_count BETWEEN 1 AND 40)` | Số cột ghế trên lưới |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Trạng thái phòng |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm cập nhật |

- **Constraints**:
  - `UNIQUE (cinema_id, name)`
  - `UNIQUE (id, cinema_id)` *(hỗ trợ Composite FK từ `showtimes`)*
  - `CHECK (supported_formats <@ ARRAY['2D', '3D', 'IMAX']::TEXT[] AND cardinality(supported_formats) >= 1)`
- **Indexes**: `idx_screens_cinema_id (cinema_id)`

##### 3. `seats`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `screen_id` | `UUID` | `NOT NULL REFERENCES screens(id) ON DELETE CASCADE` | Phòng chiếu |
| `row_label` | `VARCHAR(4)` | `NOT NULL` | Nhãn hàng (`A`, `B`, ..., `M`) |
| `seat_number` | `SMALLINT` | `NOT NULL CHECK (seat_number > 0)` | Số thứ tự ghế trong hàng |
| `seat_code` | `VARCHAR(10)` | `NOT NULL` | Mã ghế hiển thị (`A1`, `E10`, `K5`) |
| `grid_row` | `SMALLINT` | `NOT NULL CHECK (grid_row >= 0)` | Tọa độ hàng trên lưới UI (hỗ trợ lối đi) |
| `grid_col` | `SMALLINT` | `NOT NULL CHECK (grid_col >= 0)` | Tọa độ cột trên lưới UI (hỗ trợ lối đi) |
| `seat_type` | `VARCHAR(20)` | `NOT NULL CHECK (seat_type IN ('standard', 'vip', 'couple'))` | Loại ghế |
| `pair_group_code` | `VARCHAR(10)` | `NULL` | Mã nhóm ghép đôi nếu ghế đôi tách 2 ô |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | `FALSE` nếu ghế hỏng/bảo trì |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |

- **Constraints**:
  - `UNIQUE (screen_id, seat_code)`
  - `UNIQUE (screen_id, grid_row, grid_col)`
- **Indexes**: `idx_seats_screen_active (screen_id, is_active)`

---

#### Nhóm 2: Người dùng, Xác thực & Phân quyền (RBAC)

##### 4. `users`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `email` | `VARCHAR(255)` | `NOT NULL` | Email đăng nhập (duy nhất không phân biệt hoa/thường) |
| `password_hash` | `VARCHAR(255)` | `NOT NULL` | Mật khẩu băm `bcrypt` (tuyệt đối không trả qua DTO) |
| `full_name` | `VARCHAR(150)` | `NOT NULL` | Họ và tên |
| `phone` | `VARCHAR(20)` | `NULL` | Số điện thoại (tự điền khi đặt vé) |
| `role` | `VARCHAR(20)` | `NOT NULL CHECK (role IN ('customer', 'staff', 'manager', 'admin'))` | Vai trò (`guest` không lưu bảng này) |
| `cinema_id` | `UUID` | `NULL REFERENCES cinemas(id) ON DELETE RESTRICT` | Cụm rạp phụ trách (bắt buộc cho `staff`/`manager`) |
| `is_email_verified` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Đã xác thực email hay chưa |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | `FALSE` khi bị khóa tài khoản |
| `locked_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm khóa tài khoản |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm cập nhật |

- **Constraints**:
  - `CHECK ((role IN ('staff', 'manager') AND cinema_id IS NOT NULL) OR (role IN ('customer', 'admin') AND cinema_id IS NULL))`
- **Indexes**:
  - `UNIQUE INDEX uq_users_email_lower ON users (LOWER(email))`
  - `idx_users_role_cinema (role, cinema_id)`

##### 5. `refresh_tokens`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `user_id` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | Chủ sở hữu token |
| `family_id` | `UUID` | `NOT NULL` | Định danh họ phiên đăng nhập (thu hồi cả họ khi phát hiện reuse) |
| `token_hash` | `VARCHAR(64)` | `NOT NULL UNIQUE` | SHA-256 hex của refresh token ngẫu nhiên |
| `replaced_by_token_id` | `UUID` | `NULL REFERENCES refresh_tokens(id) ON DELETE SET NULL` | Token kế tiếp sau khi xoay vòng (rotation) |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm hết hạn |
| `revoked_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm thu hồi |
| `revoked_reason` | `VARCHAR(50)` | `NULL CHECK (revoked_reason IN ('logout', 'rotated', 'reuse_detected', 'password_changed', 'account_locked'))` | Lý do thu hồi |
| `user_agent` | `VARCHAR(512)` | `NULL` | Thiết bị/trình duyệt |
| `ip_address` | `INET` | `NULL` | Địa chỉ IP khởi tạo |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |

- **Indexes**:
  - `idx_refresh_tokens_family_id (family_id)`
  - `idx_refresh_tokens_user_active (user_id) WHERE revoked_at IS NULL`

##### 6. `email_verification_tokens` & 7. `password_reset_tokens`
Cả hai bảng dùng chung cấu trúc bảo mật token băm 1 lần:

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `user_id` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | Người dùng |
| `token_hash` | `VARCHAR(64)` | `NOT NULL UNIQUE` | SHA-256 hex của token gửi qua email |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm hết hạn |
| `used_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm đã sử dụng |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |

- **Indexes**: `idx_email_verification_tokens_user (user_id)`, `idx_password_reset_tokens_user (user_id)`

---

#### Nhóm 3: Phim & Thể loại

##### 8. `genres`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `name` | `VARCHAR(100)` | `NOT NULL UNIQUE` | Tên thể loại |
| `slug` | `VARCHAR(120)` | `NOT NULL UNIQUE` | Slug URL |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |

##### 9. `movies`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `title` | `VARCHAR(255)` | `NOT NULL` | Tên phim |
| `slug` | `VARCHAR(280)` | `NOT NULL UNIQUE` | Slug URL (dùng cho trang chi tiết & trang SSR chia sẻ) |
| `synopsis` | `TEXT` | `NULL` | Tóm tắt nội dung |
| `duration_minutes` | `SMALLINT` | `NOT NULL CHECK (duration_minutes > 0)` | Thời lượng (phút) |
| `release_date` | `DATE` | `NOT NULL` | Ngày khởi chiếu |
| `end_date` | `DATE` | `NULL` | Ngày kết thúc dự kiến |
| `age_rating` | `VARCHAR(10)` | `NOT NULL CHECK (age_rating IN ('P', 'K', 'T13', 'T16', 'T18', 'C'))` | Phân loại độ tuổi theo chuẩn Việt Nam |
| `language` | `VARCHAR(50)` | `NOT NULL` | Ngôn ngữ gốc |
| `subtitle` | `VARCHAR(50)` | `NULL` | Phụ đề / Lồng tiếng |
| `director` | `VARCHAR(150)` | `NULL` | Đạo diễn |
| `cast_members` | `TEXT` | `NULL` | Diễn viên chính |
| `poster_url` | `VARCHAR(500)` | `NULL` | Ảnh poster |
| `trailer_url` | `VARCHAR(500)` | `NULL` | Liên kết trailer |
| `status` | `VARCHAR(20)` | `NOT NULL CHECK (status IN ('coming_soon', 'now_showing', 'ended'))` | Trạng thái chiếu |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm cập nhật |

- **Constraints**: `CHECK (end_date IS NULL OR end_date >= release_date)`
- **Indexes**:
  - `idx_movies_status_release (status, release_date DESC)`
  - `idx_movies_title_trgm ON movies USING GIN (title gin_trgm_ops)` (tối ưu autocomplete)
  - `idx_movies_title_unaccent_trgm ON movies USING GIN (immutable_unaccent(title) gin_trgm_ops)` (tối ưu tìm kiếm tiếng Việt không dấu)

##### 10. `movie_genres`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `movie_id` | `UUID` | `NOT NULL REFERENCES movies(id) ON DELETE CASCADE` | Phim |
| `genre_id` | `UUID` | `NOT NULL REFERENCES genres(id) ON DELETE CASCADE` | Thể loại |

- **Constraints**: `PRIMARY KEY (movie_id, genre_id)`
- **Indexes**: `idx_movie_genres_genre_id (genre_id)`

---

#### Nhóm 4: Bảng giá (Phương án A) & Combo Bắp nước

##### 11. `pricing_rules`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `name` | `VARCHAR(150)` | `NOT NULL` | Tên quy tắc giá |
| `cinema_id` | `UUID` | `NULL REFERENCES cinemas(id) ON DELETE CASCADE` | `NULL` = mặc định toàn chuỗi; khác `NULL` = ghi đè cho cụm rạp |
| `format` | `VARCHAR(10)` | `NOT NULL CHECK (format IN ('2D', '3D', 'IMAX'))` | Định dạng chiếu |
| `seat_type` | `VARCHAR(20)` | `NOT NULL CHECK (seat_type IN ('standard', 'vip', 'couple'))` | Loại ghế |
| `day_type` | `VARCHAR(20)` | `NOT NULL CHECK (day_type IN ('weekday', 'weekend', 'holiday'))` | Loại ngày |
| `time_slot` | `VARCHAR(20)` | `NOT NULL CHECK (time_slot IN ('morning', 'afternoon', 'evening', 'late_night', 'all_day'))` | Khung giờ chiếu theo `Asia/Ho_Chi_Minh`: `morning` (06:00–11:59), `afternoon` (12:00–16:59), `evening` (17:00–21:59), `late_night` (22:00–05:59), `all_day` (cả ngày) |
| `price_vnd` | `INTEGER` | `NOT NULL CHECK (price_vnd >= 0)` | Giá vé (VND) |
| `effective_from` | `DATE` | `NOT NULL DEFAULT CURRENT_DATE` | Ngày bắt đầu hiệu lực |
| `effective_to` | `DATE` | `NULL` | Ngày hết hiệu lực |
| `priority` | `SMALLINT` | `NOT NULL DEFAULT 0` | Độ ưu tiên khi khớp nhiều quy tắc |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Trạng thái áp dụng |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm cập nhật |

- **Constraints**: `CHECK (effective_to IS NULL OR effective_to >= effective_from)`
- **Indexes**:
  - `idx_pricing_rules_lookup (format, seat_type, day_type, time_slot, is_active, cinema_id)`

##### 12. `holidays`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `holiday_date` | `DATE` | `PRIMARY KEY` | Ngày lễ (theo lịch Việt Nam) |
| `name` | `VARCHAR(150)` | `NOT NULL` | Tên ngày lễ |

##### 13. `concession_items`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `cinema_id` | `UUID` | `NULL REFERENCES cinemas(id) ON DELETE CASCADE` | `NULL` = áp dụng toàn hệ thống |
| `name` | `VARCHAR(150)` | `NOT NULL` | Tên combo bắp nước |
| `description` | `TEXT` | `NULL` | Mô tả chi tiết |
| `image_url` | `VARCHAR(500)` | `NULL` | Ảnh minh họa |
| `price_vnd` | `INTEGER` | `NOT NULL CHECK (price_vnd >= 0)` | Đơn giá (VND) |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Đang mở bán |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm cập nhật |

- **Indexes**: `idx_concession_items_cinema_active (cinema_id, is_active)`

---

#### Nhóm 5: Suất chiếu & Giữ ghế tạm (Cách 1)

##### 14. `showtimes`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `movie_id` | `UUID` | `NOT NULL REFERENCES movies(id) ON DELETE RESTRICT` | Phim chiếu |
| `cinema_id` | `UUID` | `NOT NULL REFERENCES cinemas(id) ON DELETE RESTRICT` | Cụm rạp (phi chuẩn hóa có kiểm soát cho `scopeToCinema` & báo cáo) |
| `screen_id` | `UUID` | `NOT NULL REFERENCES screens(id) ON DELETE RESTRICT` | Phòng chiếu |
| `format` | `VARCHAR(10)` | `NOT NULL CHECK (format IN ('2D', '3D', 'IMAX'))` | Định dạng suất chiếu |
| `starts_at` | `TIMESTAMPTZ` | `NOT NULL` | Giờ bắt đầu |
| `ends_at` | `TIMESTAMPTZ` | `NOT NULL` | Giờ kết thúc (tính gồm thời lượng phim + dọn phòng) |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'on_sale', 'started', 'completed', 'cancelled'))` | Vòng đời suất chiếu |
| `created_by` | `UUID` | `NULL REFERENCES users(id) ON DELETE SET NULL` | Người lập lịch (`manager`/`admin`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm cập nhật |

- **Constraints**:
  - `UNIQUE (id, cinema_id)` *(hỗ trợ Composite FK từ `bookings`)*
  - `FOREIGN KEY (screen_id, cinema_id) REFERENCES screens (id, cinema_id) ON DELETE RESTRICT` *(chặn lệch `cinema_id` giữa phòng chiếu và suất chiếu ở mức CSDL)*
  - `CHECK (ends_at > starts_at)`
  - **Chống trùng lịch phòng chiếu**:
    ```sql
    EXCLUDE USING gist (
      screen_id WITH =,
      tstzrange(starts_at, ends_at, '[)') WITH &&
    ) WHERE (status <> 'cancelled')
    ```
- **Indexes**:
  - `idx_showtimes_cinema_search (status, cinema_id, format, starts_at)` *(cột so sánh bằng trước cột khoảng thời gian, tối ưu lọc theo rạp `< 200 ms`)*
  - `idx_showtimes_movie_search (status, movie_id, format, starts_at)` *(tối ưu lọc lịch chiếu theo phim `< 200 ms`)*
  - `idx_showtimes_cinema_starts (cinema_id, starts_at DESC)` *(cho `manager`/`staff` & báo cáo)*
  - `idx_showtimes_movie_starts (movie_id, starts_at)`

##### 15. `seat_holds`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `showtime_id` | `UUID` | `NOT NULL REFERENCES showtimes(id) ON DELETE CASCADE` | Suất chiếu |
| `seat_id` | `UUID` | `NOT NULL REFERENCES seats(id) ON DELETE CASCADE` | Ghế đang giữ |
| `hold_token` | `UUID` | `NOT NULL` | Mã phiên giữ ghế (hỗ trợ cả `guest` và `customer`) |
| `user_id` | `UUID` | `NULL REFERENCES users(id) ON DELETE SET NULL` | ID người dùng nếu đã đăng nhập |
| `ip_address` | `INET` | `NULL` | IP phục vụ giới hạn chống giữ ghế ảo |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm hết hạn giữ ghế (VD: `NOW() + INTERVAL '10 minutes'`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm giữ |

- **Constraints**:
  - `UNIQUE (showtime_id, seat_id)` — khóa atomic bằng `INSERT ... ON CONFLICT (showtime_id, seat_id) DO UPDATE ... WHERE seat_holds.expires_at <= NOW()`.
- **Indexes**:
  - `idx_seat_holds_showtime_expires (showtime_id, expires_at)` *(cho `GET /showtimes/:id/seats` `< 100 ms`)*
  - `idx_seat_holds_hold_token (hold_token)`
  - `idx_seat_holds_expires_at (expires_at)` *(cho job dọn dẹp định kỳ)*
  - `idx_seat_holds_user_expires (user_id, expires_at) WHERE user_id IS NOT NULL` *(giới hạn số ghế giữ đồng thời theo tài khoản)*
  - `idx_seat_holds_ip_expires (ip_address, expires_at) WHERE ip_address IS NOT NULL` *(giới hạn chống giữ ghế ảo theo IP)*

---

#### Nhóm 6: Đặt chỗ, Vé điện tử, Soát vé & Webhook Idempotency

##### 16. `bookings`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `booking_code` | `VARCHAR(16)` | `NOT NULL UNIQUE` | Mã đặt chỗ công khai (VD: `CNM-8X4K2P9Q`) |
| `showtime_id` | `UUID` | `NOT NULL REFERENCES showtimes(id) ON DELETE RESTRICT` | Suất chiếu |
| `cinema_id` | `UUID` | `NOT NULL REFERENCES cinemas(id) ON DELETE RESTRICT` | Cụm rạp (phục vụ `scopeToCinema` & báo cáo doanh thu) |
| `user_id` | `UUID` | `NULL REFERENCES users(id) ON DELETE SET NULL` | `NULL` nếu đặt vé dạng `guest` |
| `customer_name` | `VARCHAR(150)` | `NOT NULL` | Tên người nhận vé (mask khi tra cứu công khai) |
| `customer_email` | `VARCHAR(255)` | `NOT NULL` | Email nhận vé điện tử (mask khi tra cứu công khai) |
| `customer_phone` | `VARCHAR(20)` | `NOT NULL` | Số điện thoại (mask khi tra cứu công khai) |
| `guest_manage_token_hash` | `VARCHAR(64)` | `NULL` | SHA-256 hex token quản lý đơn cho `guest` (gửi qua email vé, bắt buộc kèm `booking_code` khi hủy vé chống IDOR) |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment', 'confirmed', 'cancelled', 'expired', 'refunded'))` | Trạng thái đơn đặt |
| `seats_total_vnd` | `INTEGER` | `NOT NULL CHECK (seats_total_vnd >= 0)` | Tổng tiền vé |
| `concessions_total_vnd` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK (concessions_total_vnd >= 0)` | Tổng tiền bắp nước |
| `total_amount_vnd` | `INTEGER` | `NOT NULL CHECK (total_amount_vnd = seats_total_vnd + concessions_total_vnd)` | Tổng thanh toán |
| `payment_transaction_id` | `UUID` | `NULL` | ID logic tham chiếu `cinema_payment.payment_transactions.id` (không FK) |
| `payment_expires_at` | `TIMESTAMPTZ` | `NULL` | Hạn thanh toán đơn |
| `confirmed_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm xác nhận thanh toán thành công |
| `cancelled_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm hủy vé |
| `cancellation_reason` | `VARCHAR(255)` | `NULL` | Lý do hủy |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm cập nhật |

- **Constraints**:
  - `UNIQUE (id, showtime_id)` *(hỗ trợ Composite FK từ `booking_seats`)*
  - `FOREIGN KEY (showtime_id, cinema_id) REFERENCES showtimes (id, cinema_id) ON DELETE RESTRICT` *(chặn lệch `cinema_id` giữa suất chiếu và đơn đặt chỗ ở mức CSDL)*
- **Indexes**:
  - `idx_bookings_user_created (user_id, created_at DESC) WHERE user_id IS NOT NULL` (lịch sử đặt vé của `customer`)
  - `idx_bookings_cinema_status_confirmed (cinema_id, status, confirmed_at)` (báo cáo doanh thu theo rạp & thời gian)
  - `idx_bookings_showtime_status (showtime_id, status)` (danh sách khán giả cho `staff`/`manager`)
  - `idx_bookings_pending_expires (payment_expires_at) WHERE status = 'pending_payment'` (job hết hạn đơn chưa thanh toán)

##### 17. `booking_seats`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `booking_id` | `UUID` | `NOT NULL REFERENCES bookings(id) ON DELETE CASCADE` | Đơn đặt chỗ |
| `showtime_id` | `UUID` | `NOT NULL REFERENCES showtimes(id) ON DELETE RESTRICT` | Suất chiếu |
| `seat_id` | `UUID` | `NOT NULL REFERENCES seats(id) ON DELETE RESTRICT` | Ghế |
| `seat_code_snapshot` | `VARCHAR(10)` | `NOT NULL` | Chụp mã ghế tại thời điểm mua |
| `seat_type_snapshot` | `VARCHAR(20)` | `NOT NULL CHECK (seat_type_snapshot IN ('standard', 'vip', 'couple'))` | Chụp loại ghế tại thời điểm mua |
| `unit_price_vnd` | `INTEGER` | `NOT NULL CHECK (unit_price_vnd >= 0)` | Chụp giá vé tại thời điểm mua |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment', 'confirmed', 'cancelled', 'expired', 'refunded'))` | Trạng thái ghế trong đơn (khi hoàn tiền chuyển sang `refunded` để tự động nhả khóa ghế) |
| `ticket_qr_code` | `VARCHAR(64)` | `NULL UNIQUE` | Mã QR duy nhất sinh khi `confirmed` để `staff` soát vé |
| `checked_in_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm soát vé |
| `checked_in_by` | `UUID` | `NULL REFERENCES users(id) ON DELETE SET NULL` | Nhân viên thực hiện soát vé |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |

- **Constraints & Indexes**:
  - `FOREIGN KEY (booking_id, showtime_id) REFERENCES bookings (id, showtime_id) ON DELETE CASCADE` *(chặn lệch `showtime_id` giữa đơn đặt chỗ và vé ghế ở mức CSDL)*
  - **Partial Unique Index chống đặt trùng ghế tuyệt đối**:
    ```sql
    CREATE UNIQUE INDEX uq_booking_seats_active
      ON booking_seats (showtime_id, seat_id)
      WHERE status IN ('pending_payment', 'confirmed');
    ```
  - `idx_booking_seats_booking_id (booking_id)`
  - `idx_booking_seats_showtime_status (showtime_id, status)` (tính tỉ lệ lấp đầy & sơ đồ ghế)

##### 18. `booking_concessions`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `booking_id` | `UUID` | `NOT NULL REFERENCES bookings(id) ON DELETE CASCADE` | Đơn đặt chỗ |
| `concession_item_id` | `UUID` | `NOT NULL REFERENCES concession_items(id) ON DELETE RESTRICT` | Sản phẩm combo |
| `item_name_snapshot` | `VARCHAR(150)` | `NOT NULL` | Tên combo tại thời điểm mua |
| `quantity` | `SMALLINT` | `NOT NULL CHECK (quantity BETWEEN 1 AND 20)` | Số lượng |
| `unit_price_vnd` | `INTEGER` | `NOT NULL CHECK (unit_price_vnd >= 0)` | Đơn giá tại thời điểm mua |
| `line_total_vnd` | `INTEGER` | `NOT NULL CHECK (line_total_vnd = quantity * unit_price_vnd)` | Thành tiền |

- **Indexes**: `idx_booking_concessions_booking_id (booking_id)`

##### 19. `processed_webhook_events`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `event_id` | `UUID` | `PRIMARY KEY` | Mã sự kiện từ webhook (chống replay attack & xử lý trùng) |
| `source_service` | `VARCHAR(50)` | `NOT NULL` | Dịch vụ nguồn (`payment`) |
| `event_type` | `VARCHAR(80)` | `NOT NULL` | Loại sự kiện (`payment.succeeded`, `payment.failed`, `payment.refunded`) |
| `booking_id` | `UUID` | `NULL REFERENCES bookings(id) ON DELETE SET NULL` | Đơn đặt chỗ liên quan |
| `processed_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm xử lý |

---

### 3.2. Database `cinema_payment` (`services/payment`)

##### 1. `payment_transactions`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `booking_id` | `UUID` | `NOT NULL` | ID logic đơn hàng từ `services/api` |
| `booking_code` | `VARCHAR(16)` | `NOT NULL` | Mã đặt chỗ hiển thị trên trang thanh toán giả lập |
| `idempotency_key` | `VARCHAR(128)` | `NOT NULL UNIQUE` | Chống tạo giao dịch trùng khi retry |
| `amount_vnd` | `INTEGER` | `NOT NULL CHECK (amount_vnd > 0)` | Số tiền thanh toán (VND) |
| `currency` | `VARCHAR(3)` | `NOT NULL DEFAULT 'VND' CHECK (currency = 'VND')` | Đơn vị tiền tệ |
| `provider` | `VARCHAR(30)` | `NOT NULL DEFAULT 'mock_gateway' CHECK (provider IN ('mock_gateway', 'mock_vnpay', 'mock_momo', 'mock_card'))` | Phương thức giả lập |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed', 'cancelled', 'expired', 'refunded'))` | Trạng thái giao dịch (migration `202612100001` bổ sung `'cancelled'`) |
| `checkout_token_hash` | `VARCHAR(64)` | `NULL` | SHA-256 hex token phiên checkout trình duyệt (migration `202612100001`) |
| `request_fingerprint` | `VARCHAR(64)` | `NULL` | Dấu vân tay payload idempotency (migration `202612100001`) |
| `request_id` | `VARCHAR(128)` | `NULL` | Mã truy vết `X-Request-Id` (migration `202612100001`) |
| `failure_reason` | `VARCHAR(255)` | `NULL` | Lý do thất bại |
| `return_url` | `VARCHAR(500)` | `NULL` | URL chuyển hướng về SPA |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | Hạn thanh toán |
| `paid_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm thanh toán thành công |
| `completed_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm hoàn tất giao dịch trên cổng giả lập (migration `202612100001`) |
| `refunded_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm hoàn tiền |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm cập nhật |

- **Constraints & Indexes**:
  - **Partial Unique Index chống thanh toán trùng 1 đơn**:
    ```sql
    CREATE UNIQUE INDEX uq_payment_transactions_booking_succeeded
      ON payment_transactions (booking_id)
      WHERE status = 'succeeded';
    ```
  - **Partial Unique Index cho `checkout_token_hash`** (migration `202612100001`):
    ```sql
    CREATE UNIQUE INDEX uq_payment_transactions_checkout_token_hash
      ON payment_transactions (checkout_token_hash)
      WHERE checkout_token_hash IS NOT NULL;
    ```
  - `idx_payment_transactions_booking_id (booking_id)`
  - `idx_payment_transactions_status_expires (status, expires_at)`

##### 2. `webhook_deliveries`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `event_id` | `UUID` | `NOT NULL UNIQUE DEFAULT gen_random_uuid()` | Mã sự kiện duy nhất đưa vào chữ ký HMAC |
| `transaction_id` | `UUID` | `NOT NULL REFERENCES payment_transactions(id) ON DELETE CASCADE` | Giao dịch phát sinh sự kiện |
| `event_type` | `VARCHAR(80)` | `NOT NULL CHECK (event_type IN ('payment.succeeded', 'payment.failed', 'payment.cancelled', 'payment.refunded'))` | Loại sự kiện webhook (migration `202612100001` bổ sung `'payment.cancelled'`) |
| `target_url` | `VARCHAR(500)` | `NOT NULL` | Endpoint webhook của `services/api` |
| `payload` | `JSONB` | `NOT NULL` | Nội dung JSON gửi đi |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'failed'))` | Trạng thái gửi |
| `attempt_count` | `SMALLINT` | `NOT NULL DEFAULT 0 CHECK (attempt_count >= 0)` | Số lần thử gửi |
| `last_http_status` | `SMALLINT` | `NULL` | Mã HTTP phản hồi gần nhất |
| `last_error` | `TEXT` | `NULL` | Lỗi gần nhất |
| `next_retry_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm retry tiếp theo |
| `delivered_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm gửi thành công |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |

- **Indexes**:
  - `idx_webhook_deliveries_retry (status, next_retry_at) WHERE status IN ('pending', 'failed')`
  - `idx_webhook_deliveries_transaction_id (transaction_id)`

---

### 3.3. Database `cinema_notification` (`services/notification`)

##### 1. `notification_logs`
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `event_id` | `UUID` | `NOT NULL UNIQUE` | Khóa idempotency chống gửi trùng email |
| `request_id` | `VARCHAR(64)` | `NULL` | Mã truy vết `requestId` xuyên dịch vụ |
| `notification_type` | `VARCHAR(40)` | `NOT NULL CHECK (notification_type IN ('email_verification', 'password_reset', 'booking_ticket', 'booking_cancelled'))` | Loại thông báo |
| `recipient_email` | `VARCHAR(255)` | `NOT NULL` | Email người nhận (gửi qua Mailpit) |
| `subject` | `VARCHAR(255)` | `NOT NULL` | Tiêu đề email |
| `reference_id` | `UUID` | `NULL` | ID logic (`booking_id` hoặc `user_id`) |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed'))` | Trạng thái gửi |
| `attempt_count` | `SMALLINT` | `NOT NULL DEFAULT 0 CHECK (attempt_count >= 0)` | Số lần thử gửi |
| `provider_message_id` | `VARCHAR(255)` | `NULL` | Message-ID trả về từ SMTP / Mailpit |
| `error_message` | `TEXT` | `NULL` | Thông báo lỗi nếu gửi thất bại |
| `sent_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm gửi thành công |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm cập nhật |

- **Indexes**:
  - `idx_notification_logs_reference (reference_id, created_at DESC)`
  - `idx_notification_logs_status_created (status, created_at DESC)`

---

## 4. Lưu ý Triển khai & Kiểm chứng

1. **Khởi tạo 3 CSDL trong Docker Compose**: Sử dụng script SQL gắn vào `/docker-entrypoint-initdb.d/` của container PostgreSQL 17 để tạo 3 database (`cinema_api`, `cinema_payment`, `cinema_notification`), 3 user riêng với quyền tối thiểu và bật extension `btree_gist`, `pg_trgm` trên `cinema_api`.
2. **Bảo đảm toàn vẹn chéo các cột phi chuẩn hóa (`cinema_id`, `showtime_id`)**:
   - Dùng Composite FK trực tiếp ở mức PostgreSQL: `showtimes(screen_id, cinema_id) -> screens(id, cinema_id)`, `bookings(showtime_id, cinema_id) -> showtimes(id, cinema_id)` và `booking_seats(booking_id, showtime_id) -> bookings(id, showtime_id)` để DB chặn tuyệt đối dữ liệu lệch rạp hoặc lệch suất chiếu.
3. **Chống giữ ghế ảo (Anti-Ghost Holding)**:
   - Kết hợp `express-rate-limit` theo IP/user, giới hạn tối đa số ghế được giữ đồng thời trên mỗi `hold_token` / `user_id` / `ip_address`, và TTL ngắn (10 phút).
4. **Hiệu năng truy vấn sơ đồ ghế (`< 100 ms`)**:
   - Dùng 1 truy vấn `LEFT JOIN` duy nhất từ `seats WHERE screen_id = $1 AND is_active = TRUE` với `seat_holds` (`expires_at > NOW()`) và `booking_seats` (`status IN ('pending_payment', 'confirmed')`), chạy song song với `loadActivePricingContext` (`pricing_rules`, `holidays`) sau khi đọc header suất chiếu — tổng 4 câu SQL (`O(1)`).
5. **Migration & Seed (Knex 3)**:
   - Mỗi dịch vụ quản lý thư mục `migrations/` và `seeds/` độc lập, chạy tự động khi `docker compose up`.

---

## 5. Kiểm chứng Chỉ mục & Hiệu năng Truy vấn (`S3-30`)

Kết quả đo trực tiếp trên PostgreSQL `17.12` (CSDL thử `cinema_api_test` với dữ liệu seed chuẩn + 80 đơn đặt bổ sung, 202 vé ghế, 45 combo, 16 giữ ghế, chạy `ANALYZE`) và container `@ctbs/api` tại commit `1a30e99` cho thấy mọi truy vấn chính đều đạt mục tiêu đề ra và không tồn tại truy vấn N+1 trên toàn bộ đường đọc (`GET`). Chi tiết đầy đủ kế hoạch thực thi `EXPLAIN (ANALYZE, BUFFERS)` và số liệu 10 lần đo từng API xem tại [`docs/performance.md`](performance.md).

| Nhóm truy vấn / API | Chỉ mục hỗ trợ chính | Số câu SQL / request | Trung vị (ms) | Lớn nhất (ms) | Mục tiêu |
| --- | --- | ---: | ---: | ---: | --- |
| `GET /api/v1/showtimes` (rạp + `2D` + ngày) | `idx_showtimes_cinema_search` | 4 | 5,55 | 8,12 | `< 200 ms` |
| `GET /api/v1/showtimes` (phim + ngày) | `idx_showtimes_movie_search` | 4 | 5,60 | 6,67 | `< 200 ms` |
| `GET /api/v1/showtimes` (ngày + `timeSlot=evening`) | Lọc sargable `starts_at`; thiếu index dẫn `status, starts_at` cho toàn chuỗi | 4 | 5,48 | 6,65 | `< 200 ms` |
| `GET /api/v1/showtimes/:id/seats` | `uq_seats_screen_grid` / `idx_seats_screen_active`, `idx_seat_holds_showtime_expires`, `uq_booking_seats_active` | 4 | 5,07 | 7,53 | `< 100 ms` |
| `GET /api/v1/reports/revenue` (2 CTE) | `idx_bookings_cinema_status_confirmed`, `idx_showtimes_cinema_starts`, `idx_booking_seats_booking_id` | 1 | 3,73–3,84 | 4,85–4,97 | `< 200 ms` |
| `GET /api/v1/reports/occupancy` (3 CTE) | `idx_showtimes_cinema_search`, `idx_seats_screen_active`, `uq_booking_seats_active` | 1 | 4,47–4,99 | 5,66–5,70 | `< 200 ms` |
| `GET /api/v1/bookings` (`customer` & `manager`, `S3-16`) | `idx_bookings_user_created`, `bookings_pkey`, `idx_booking_seats_booking_id`, `idx_booking_concessions_booking_id` | 5 | 5,31–5,93 | 7,24–7,65 | `< 200 ms` |
| `GET /api/v1/showtimes/:id/attendees` | `showtimes_pkey`, `idx_booking_seats_showtime_status`, `seats_pkey` | 4–5 | 5,48 | 6,57 | `< 200 ms` |
| `GET /api/v1/movies` & `/autocomplete` (tìm không dấu) | `idx_movies_status_release`, `idx_movies_title_unaccent_trgm` (GIN) | 1–3 | 2,26–5,24 | 3,50–6,21 | `< 200 ms` |

### Khuyến nghị chỉ mục khi mở rộng dữ liệu
- **`showtimes (status, starts_at)`**: tối ưu truy vấn lịch chiếu và báo cáo tỷ lệ lấp đầy toàn chuỗi khi không lọc `cinemaId`/`movieId`.
- **`bookings (cinema_id, created_at DESC)`**: tối ưu trang danh sách đặt chỗ theo rạp của `manager`/`staff` (`GET /api/v1/bookings`) khi không lọc thêm `status`.
- **Rà soát `idx_bookings_cinema_status_confirmed (cinema_id, status, confirmed_at)`**: báo cáo doanh thu hiện lọc thời gian theo `showtimes.starts_at` (ngày chiếu giờ Việt Nam) chứ không lọc `bookings.confirmed_at`.
- **Lưu ý đường ghi `processPaymentWebhook`**: vòng lặp cập nhật trạng thái & sinh `ticket_qr_code` riêng cho từng ghế (`1 + K`, tối đa `K <= 8` ghế/đơn) để thử lại nếu va chạm unique `23505`, không ảnh hưởng các API đọc.
