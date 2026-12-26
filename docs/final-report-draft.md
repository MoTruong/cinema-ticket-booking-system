# Báo cáo đồ án môn học — Aura Cinema (Cinema Ticket Booking System)

> **Trạng thái tài liệu:** **BẢN NHÁP S3-36** (khởi tạo tại commit `origin/main` `776e46e`, ngày 26/12/2026)
> **Người tổng hợp:** Phạm Minh Trường (`TV1 · MoTruong`)
> **Kho mã nguồn:** `https://github.com/MoTruong/cinema-ticket-booking-system`
> **Lưu ý trung thực dữ liệu:** Mọi số liệu đo đạc chưa chốt từ đồng đội (coverage cuối, Lighthouse/CLS cuối, `EXPLAIN ANALYZE`, so sánh CSR/SSR, ma trận bảo mật đầy đủ, ảnh chụp màn hình và link video demo) đều được đánh dấu rõ bằng thẻ **`[CHỜ ĐỒNG ĐỘI — S3-XX]`**. Không điền số ước đoán hay giả định.

---

## Mục lục

1. [Giới thiệu & Phân tích yêu cầu](#1-giới-thiệu--phân-tích-yêu-cầu)
2. [Kiến trúc hệ thống (SOA, Triển khai & CSR vs SSR)](#2-kiến-trúc-hệ-thống-soa-triển-khai--csr-vs-ssr)
3. [Thiết kế API & Thiết kế Cơ sở dữ liệu](#3-thiết-kế-api--thiết-kế-cơ-sở-dữ-liệu)
4. [Kiến trúc Front-end](#4-kiến-trúc-front-end)
5. [Mô tả các chức năng chính & Checklist ảnh chụp màn hình](#5-mô-tả-các-chức-năng-chính--checklist-ảnh-chụp-màn-hình)
6. [Bảo mật, Kiểm thử & Hiệu năng](#6-bảo-mật-kiểm-thử--hiệu-năng)
7. [Quy trình làm việc, Thống kê Git/PR, Khó khăn & Sản phẩm nộp Mốc 4](#7-quy-trình-làm-việc-thống-kê-gitpr-khó-khăn--sản-phẩm-nộp-mốc-4)

---

## 1. Giới thiệu & Phân tích yêu cầu

### 1.1. Bối cảnh & Mục tiêu

**Aura Cinema (Cinema Ticket Booking System)** là nền tảng đặt vé xem phim trực tuyến cho một chuỗi rạp chiếu phim tại Việt Nam, thực hiện bởi nhóm 5 sinh viên với tổng quỹ thời gian kế hoạch **160 giờ** (chia thành 3 sprint). Hệ thống đáp ứng đồng thời:

- Giao diện khách hàng **responsive** trên di động, máy tính bảng và desktop (`360 px`, `768 px`, `1280 px`), hiển thị tiền bằng **VND** và thời gian theo múi giờ **`Asia/Ho_Chi_Minh`**.
- **Kiến trúc hướng dịch vụ (SOA):** 1 Front-end SPA React 19 và 3 dịch vụ Express 5 độc lập (Core API, Payment, Notification), mỗi dịch vụ sở hữu 1 cơ sở dữ liệu PostgreSQL 17 riêng biệt.
- Bảo mật xác thực/phân quyền (`JWT` ngắn hạn in-memory, `Refresh Token` xoay vòng trong cookie `HttpOnly`, bảo mật server-to-server đa lớp), kiểm thử tự động đa tầng và triển khai hoàn chỉnh trên **Docker Compose** lẫn **Cloud (Vercel + Render)**.
- Ngôn ngữ: giao diện người dùng tiếng Việt có dấu; mã nguồn, tên bảng, cột, endpoint và trường JSON dùng tiếng Anh.

### 1.2. Phân tích 5 vai trò người dùng

| Vai trò        | Mã vai trò | Mô tả                                      | Quyền chính & Phạm vi dữ liệu                                                                                                                                                                                           |
| -------------- | ---------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Khách vãng lai | `guest`    | Người dùng chưa đăng nhập                  | Xem phim, lịch chiếu, tìm kiếm không dấu có autocomplete; đặt vé không cần tài khoản; tra cứu và hủy vé qua `booking_code` + quyền quản lý gửi trong email.                                                             |
| Khách hàng     | `customer` | Người dùng đã đăng ký & xác thực email     | Toàn bộ quyền `guest`; quản lý hồ sơ, đổi mật khẩu; xem lịch sử đặt vé & chi tiết vé QR; điền sẵn thông tin liên hệ khi đặt vé.                                                                                         |
| Nhân viên rạp  | `staff`    | Nhân viên được gán 1 cụm rạp (`cinema_id`) | Xem suất chiếu, danh sách khán giả (`GET /showtimes/{id}/attendees`) và soát vé (`POST /tickets/check-in`) trong **đúng cụm rạp của mình**. _(Xem ghi chú quyết định mở A4 ở mục 6.1 về quyền `GET /api/v1/bookings`.)_ |
| Quản lý rạp    | `manager`  | Người quản lý 1 cụm rạp (`cinema_id`)      | Quyền của `staff`; tạo và vận hành vòng đời suất chiếu (`draft → on_sale → started → completed`), xem đặt chỗ và báo cáo doanh thu / tỷ lệ lấp đầy của **đúng cụm rạp của mình**.                                       |
| Quản trị viên  | `admin`    | Quản trị toàn chuỗi (`cinema_id = null`)   | Toàn quyền: cụm rạp, phòng chiếu, sơ đồ ghế, thể loại, phim, bảng giá, combo bắp nước, suất chiếu, đặt chỗ, người dùng (tạo, đổi vai trò, gán rạp, khóa/mở khóa) và báo cáo toàn hệ thống.                              |

### 1.3. User Stories tiêu biểu

| Mã    | Vai trò              | User Story                                                                                                                        | Tiêu chí chấp nhận chính                                                                                                                        |
| ----- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| US-01 | `guest` / `customer` | Là khán giả, tôi muốn tìm phim và lọc suất chiếu theo rạp, ngày, định dạng (`2D`, `3D`, `IMAX`) để nhanh chóng chọn suất phù hợp. | Autocomplete gợi ý không dấu (tiếng Việt), chỉ hiển thị suất `on_sale` còn hạn.                                                                 |
| US-02 | `guest` / `customer` | Là khán giả, tôi muốn chọn ghế trực quan (thường, VIP, đôi) và combo bắp nước với bộ đếm giữ ghế rõ ràng.                         | Tối đa 8 ghế/lần giữ, chặn ghế lẻ, tự đồng bộ xung đột khi người khác giữ trước.                                                                |
| US-03 | `customer`           | Là khách hàng đã xác thực email, tôi muốn đặt vé với thông tin điền sẵn và xem lại vé QR trong lịch sử.                           | Mật khẩu/token không lưu `localStorage`; QR từng ghế khớp giữa web và email; giờ hiển thị đúng `Asia/Ho_Chi_Minh`.                              |
| US-04 | `guest`              | Là khách vãng lai, tôi muốn đặt vé không cần tài khoản, nhận email vé QR và hủy vé từ trình duyệt mới nếu đổi kế hoạch.           | Tra cứu công khai bằng `CNM-*` che PII và **không** lộ QR vào rạp; hủy từ phiên mới bắt buộc token quản lý từ email.                            |
| US-05 | `staff`              | Là nhân viên soát vé, tôi muốn nhập hoặc quét mã vé theo suất đang chọn để đảm bảo mỗi vé chỉ vào rạp đúng 1 lần.                 | Chấp nhận quét từ bàn phím/máy quét USB bằng `Enter`; hai lần soát đồng thời đúng 1 `200` và 1 `409`; chặn sai rạp (`404`) và sai suất (`422`). |
| US-06 | `manager`            | Là quản lý rạp, tôi muốn lập lịch suất chiếu, mở bán/bắt đầu/kết thúc và xem doanh thu, tỷ lệ lấp đầy của cụm rạp mình.           | Chống trùng giờ cùng phòng; không cho truy cập dữ liệu rạp khác (`404`/`403`); tách riêng tiền vé và tiền combo.                                |
| US-07 | `admin`              | Là quản trị viên, tôi muốn thiết lập cụm rạp, phòng, sơ đồ ghế, phim, bảng giá, combo và quản lý tài khoản nhân sự.               | Thay sơ đồ có xác nhận; `staff`/`manager` bắt buộc gắn `cinema_id`; khóa tài khoản thu hồi ngay toàn bộ refresh token.                          |

### 1.4. Năm luồng nghiệp vụ chính (L1–L5)

```mermaid
flowchart LR
  subgraph L1["L1 · Thiết lập hệ thống (Admin)"]
    A1["Đăng nhập Admin"] --> A2["Tạo rạp & phòng + sơ đồ ghế"] --> A3["Nhập thể loại, phim, giá, combo"] --> A4["Lập lịch suất chiếu"]
  end
  subgraph L2["L2 · Đăng ký tài khoản (Customer)"]
    B1["Đăng ký"] --> B2["Xác thực email (Mailpit/Mailtrap)"] --> B3["Đăng nhập & F5 giữ phiên"] --> B4["Mở lịch sử đặt vé"]
  end
  subgraph L3["L3 · Đặt vé thành viên (Customer)"]
    C1["Tìm phim/suất"] --> C2["Giữ ghế + combo"] --> C3["Kiểm tra (điền sẵn)"] --> C4["Thanh toán giả lập"] --> C5["Nhận vé QR & lịch sử"]
  end
  subgraph L4["L4 · Đặt vé khách vãng lai (Guest)"]
    D1["Tìm phim/suất"] --> D2["Giữ ghế + combo"] --> D3["Nhập thông tin (không ĐK)"] --> D4["Thanh toán giả lập"] --> D5["Tra cứu CNM- / Hủy từ phiên mới"]
  end
  subgraph L5["L5 · Vận hành suất chiếu (Manager + Staff)"]
    E1["Manager tạo & mở bán (on_sale)"] --> E2["Khán giả đặt vé"] --> E3["Staff soát vé từng ghế"] --> E4["started → completed & báo cáo"]
  end
```

### 1.5. Phạm vi bắt buộc và phạm vi mở rộng

| Nhóm               | Hạng mục                                                                                                             | Trạng thái tại `origin/main` (`776e46e`)                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Bắt buộc**       | 1 SPA React 19 + 3 Express 5 services + 3 PG17 DB cô lập                                                             | Đã hoàn thành trên `main`                                                                                           |
| **Bắt buộc**       | Đặc tả OpenAPI 3.1 tự sinh từ Zod 4 & Swagger UI `/docs`                                                             | Core `51/51`, Payment `4/4` đã trên `main`; Notification `2/2` chờ merge PR `#74`                                   |
| **Bắt buộc**       | Tìm phim không dấu (`unaccent` + `pg_trgm`), autocomplete, lọc suất                                                  | Đã hoàn thành trên `main` (PR `#73`); lọc bỏ suất đã qua chờ PR `#76`                                               |
| **Bắt buộc**       | Giữ ghế atomic, chặn ghế lẻ, thanh toán giả lập, webhook HMAC, email QR                                              | Đã hoàn thành trên `main` (PR `#33`, `#35`, `#37`, `#53`, `#58`, `#61`)                                             |
| **Bắt buộc**       | Biểu mẫu dùng `react-hook-form` + `zod` (`@hookform/resolvers`)                                                      | **Đang mở PR `#75`** (cần ưu tiên merge trước Mốc 4)                                                                |
| **Bắt buộc**       | Màn hình vận hành: `OpsLayout`, `AdminTable`, rạp/phòng/sơ đồ, phim/giá/combo, suất chiếu, soát vé                   | Đã hoàn thành trên `main` (PR `#44`, `#46`, `#50`, `#52`, `#56`, `#57`, `#70`)                                      |
| **Bắt buộc**       | Màn hình báo cáo Recharts, đặt chỗ Manager/Admin, quản lý người dùng Web                                             | **Đang mở PR** (`#78` báo cáo, `#69` users; **chưa thấy PR `S3-28` đặt chỗ** và `S3-23` hủy thanh toán trên `main`) |
| **Bắt buộc**       | Tra cứu & hủy vé khách vãng lai từ phiên mới (`S3-20`)                                                               | **Đang mở PR `#72`** (đang có `CHANGES_REQUESTED`, cần sửa & rebase)                                                |
| **Bắt buộc**       | Kiểm thử Playwright L1–L5 trên Docker Compose                                                                        | L2 đã trên `main`; L3/L4 PR `#79`; L5 PR `#77`; **L1 (`S3-25`) chưa nộp**                                           |
| **Bắt buộc**       | Đóng gói `docker compose up` & triển khai Cloud (Vercel + Render)                                                    | Docker Compose đã trên `main`; Cloud Preview PR `#54` + Docs PR `#80` chờ merge                                     |
| **Mở rộng (hoãn)** | WebSocket đồng bộ ghế thời gian thực, cổng thanh toán thật, trợ lý ảo LLM, đăng nhập Google, xuất Excel, quét camera | Hoãn ngoài phạm vi Sprint 3 để đảm bảo chất lượng yêu cầu bắt buộc                                                  |

---

## 2. Kiến trúc hệ thống (SOA, Triển khai & CSR vs SSR)

### 2.1. Sơ đồ kiến trúc SOA & Cô lập dữ liệu

```mermaid
flowchart LR
  SPA["apps/web (@ctbs/web)\nReact 19 SPA (CSR)\nVite · Tailwind 4 · TanStack Query 5"]
  API["services/api (@ctbs/api)\nExpress 5 · Port 3000\nCore API + SSR /share + /docs"]
  PAY["services/payment (@ctbs/payment)\nExpress 5 · Port 3001\nMock Gateway + Webhook Outbox"]
  NOTI["services/notification (@ctbs/notification)\nExpress 5 · Port 3002\nEmail Templates + QR PNG"]
  MAIL["Mailpit (local :1025/:8025)\nMailtrap Sandbox HTTPS (cloud :443)"]

  DB_API[("PostgreSQL 17\ncinema_api (19 bảng)\nrole: api_user")]
  DB_PAY[("PostgreSQL 17\ncinema_payment (2 bảng)\nrole: payment_user")]
  DB_NOTI[("PostgreSQL 17\ncinema_notification (1 bảng)\nrole: notification_user")]

  SPA -- "REST JSON + Bearer JWT\nHttpOnly Refresh Cookie" --> API
  SPA -- "POST /payments/sessions/:id/checkout\nBearer checkoutToken" --> PAY

  API -- "X-API-Key + Idempotency-Key\nPOST/GET /payments/sessions" --> PAY
  PAY -- "HMAC-SHA256 + Timestamp + Event ID\nPOST /api/v1/internal/webhooks/payment" --> API
  API -- "Ed25519 JWT (<= 60s, aud, scope)\nPOST /api/v1/notifications/send" --> NOTI
  NOTI -- "SMTP / HTTPS API" --> MAIL

  API --> DB_API
  PAY --> DB_PAY
  NOTI --> DB_NOTI
```

### 2.2. Lý do chọn SOA & Ràng buộc cô lập dữ liệu

- **Tách bạch miền nghiệp vụ và bảo mật:** Thanh toán (`@ctbs/payment`) và gửi thông báo (`@ctbs/notification`) được tách khỏi dịch vụ lõi (`@ctbs/api`) để giới hạn phạm vi lỗi, dùng bí mật xác thực riêng theo từng ranh giới tin cậy và dễ thay thế mock gateway hoặc SMTP sandbox trong tương lai.
- **Cô lập cơ sở dữ liệu tuyệt đối:** 3 database PostgreSQL riêng biệt với 3 role riêng (`api_user`, `payment_user`, `notification_user`), thu hồi quyền `PUBLIC` trên cả runtime và test DB (`docker/postgres/init-databases.sh`). **Không tồn tại khóa ngoại xuyên CSDL**; các dịch vụ chỉ liên kết bằng ID logic (`booking_id`, `booking_code`).
- **Truy vết xuyên dịch vụ:** Cả 3 dịch vụ kiểm tra/sinh header `X-Request-Id` và ghi log JSON có cấu trúc qua `pino` / `pino-http` kèm che giấu tự động (`redaction`) các trường `authorization`, `cookie`, `x-api-key`, `password`, `token`, `secret`.
- **Chi tiết triển khai Docker Compose & Cloud:**
  - Local: `docker compose up --build -d --wait` chạy **6 container dịch vụ** (`postgres`, `mailpit`, `api`, `payment`, `notification`, `web`) + **3 init job** migration/seed (`api-db-init`, `payment-db-init`, `notification-db-init`).
  - Cloud (chi tiết tại [`docs/deployment-cloud-architecture.md`](./deployment-cloud-architecture.md) và PR `#54` / `#80`): **Vercel** (SPA tĩnh + rewrite same-site proxy `/api/*`, `/share/*` giúp giữ `AUTH_COOKIE_SAME_SITE=strict`) + **Render** (3 Docker Web Services tại region `singapore` + Managed PostgreSQL 17) + **Mailtrap Email Testing Sandbox HTTPS API (cổng 443)** do Render gói miễn phí chặn SMTP outbound.

### 2.3. Ranh giới CSR vs SSR & So sánh đo đạc

Tham chiếu thiết kế đầy đủ tại [`docs/csr-vs-ssr-boundary.md`](./csr-vs-ssr-boundary.md):

| Tiêu chí                                            | CSR (`apps/web` — React 19 SPA)                                                                                                                | SSR (`services/api` — Express 5)                                                                                                                                                                                |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phạm vi route**                                   | Toàn bộ ứng dụng nghiệp vụ (`/`, `/movies`, `/showtimes`, `/booking/*`, `/tickets/lookup`, `/account/*`, `/staff/*`, `/manager/*`, `/admin/*`) | **Chỉ 2 route chia sẻ:** `GET /share/movies/:idOrSlug` và `GET /share/showtimes/:showtimeId`                                                                                                                    |
| **Cơ chế render**                                   | Client tải bundle tĩnh (Vite + React Router 8 `createBrowserRouter`) rồi gọi JSON API                                                          | Server render HTML5 đầy đủ kèm thẻ Open Graph (`og:title`, `og:description`, `og:image`, `og:url`) và CTA trỏ về SPA                                                                                            |
| **Bảo mật & Cache**                                 | `accessToken` thuần trong RAM (`in-memory`); `lazy` split bundle                                                                               | Escape toàn bộ dữ liệu động (`escapeHtml`), kiểm tra giao thức URL (`sanitizeHttpUrl`), CSP `script-src 'none'`, `X-Content-Type-Options: nosniff`; `Cache-Control: public, max-age=60` khi có `API_PUBLIC_URL` |
| **TTFB / FCP / Kích thước HTML đo được**            | `[CHỜ ĐỒNG ĐỘI — S3-32 — Vân]`                                                                                                                 | `[CHỜ ĐỒNG ĐỘI — S3-32 — Vân]`                                                                                                                                                                                  |
| **Tối ưu bot mạng xã hội (Facebook/Zalo/Telegram)** | Không đọc được meta động nếu crawler không chạy JS                                                                                             | Đọc trực tiếp thẻ OG ngay trong HTML phản hồi đầu tiên                                                                                                                                                          |

> **`[CHỜ ĐỒNG ĐỘI — S3-32 — Vân]`:** Bổ sung bảng số liệu so sánh CSR vs SSR **trên cùng 1 phim và cùng điều kiện mạng** (kích thước HTML đầu, TTFB, FCP, dung lượng JS/CSS tải lần đầu, phương pháp đo Chrome DevTools/curl).

---

## 3. Thiết kế API & Thiết kế Cơ sở dữ liệu

### 3.1. Quy ước RESTful API & Tự động hóa OpenAPI 3.1

- **Single source of truth:** Toàn bộ schema kiểm chứng đầu vào/đầu ra viết bằng **Zod 4** trong `@ctbs/shared` (`packages/shared/src/schemas/`), đăng ký qua `@asteasolutions/zod-to-openapi` để tự sinh `packages/shared/openapi.json` và `services/api/openapi.yaml` (`npm run generate:openapi`).
- **Kiểm tra lệch hợp đồng tự động:** CI chạy `npm run generate:openapi && git diff --exit-code packages/shared/openapi.json services/api/openapi.yaml && npm run lint:openapi` (Redocly CLI kiểm tra cả 4 đặc tả trong `redocly.yaml`).
- **Quy ước chung:** Phương thức HTTP chuẩn (`GET`/`POST`/`PATCH`/`PUT`/`DELETE`); mã trạng thái nhất quán (`200`, `201`, `400`, `401`, `403`, `404`, `409`, `413`, `422`, `429`, `500`); phân trang bắt buộc với `pageSize <= 100`; cột `sort` kiểm tra theo allowlist; lỗi chuẩn hóa qua `ErrorResponse` không lộ stack trace hay SQL.
- **Tổng hợp số lượng endpoint đã kiểm chứng trong mã nguồn (`origin/main` `776e46e`):**

| Dịch vụ                      | Đặc tả OpenAPI                                            | Số lượng                     | Phân bổ theo nhóm / Trạng thái                                                                                                                                            |
| ---------------------------- | --------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@ctbs/api` (Core API)       | `packages/shared/openapi.json` (`3.1.0`, version `0.1.0`) | **37 paths / 51 operations** | `System`: 1 · `Auth`: 14 · `Cinemas`: 8 · `Movies`: 7 · `Showtimes`: 10 · `Bookings`: 8 · `Reports`: 2 · `Webhooks`: 1 (**51/51** đã triển khai)                          |
| `@ctbs/payment`              | `services/payment/openapi.yaml`                           | **4 operations**             | `GET /health`, `POST /payments/sessions`, `GET /payments/sessions/{paymentId}`, `POST /payments/sessions/{paymentId}/checkout`                                            |
| `@ctbs/notification`         | `services/notification/openapi.yaml`                      | **2 endpoint thực tế**       | `GET /health`, `POST /api/v1/notifications/send` _(Lưu ý: trên `main`, file yaml mới khai báo `/health`; PR `#74` `docs/api-evidence` bổ sung đầy đủ `sendNotification`)_ |
| Route tiện ích ngoài OpenAPI | Express routes                                            | **4 route**                  | `GET /docs`, `GET /docs/openapi.json`, `GET /share/movies/:idOrSlug`, `GET /share/showtimes/:showtimeId`                                                                  |

_Tham chiếu đầy đủ đối chiếu từng endpoint, ví dụ payload đã che PII và luồng webhook tại **`docs/api-soa-evidence.md`** (đang chờ merge tại **PR `#74` · `docs/api-evidence`**)._

#### Trích đoạn đặc tả OpenAPI 3.1 thực tế (`packages/shared/openapi.json`)

```json
{
  "/api/v1/tickets/check-in": {
    "post": {
      "operationId": "checkInTicket",
      "tags": ["Bookings"],
      "summary": "Check in an e-ticket QR code (Staff/Manager/Admin)",
      "security": [{ "BearerAuth": [] }],
      "requestBody": {
        "required": true,
        "content": {
          "application/json": {
            "schema": { "$ref": "#/components/schemas/CheckInTicketRequest" }
          }
        }
      },
      "responses": {
        "200": { "description": "Ticket checked in." },
        "400": { "description": "Invalid ticket check-in payload." },
        "401": { "description": "Authentication required." },
        "403": { "description": "Staff, Manager, or Admin role within scoped cinema required." },
        "404": { "description": "Showtime or ticket QR code not found." },
        "409": {
          "description": "Ticket already checked in, booking/seat not confirmed, or showtime outside check-in window."
        },
        "422": { "description": "Ticket does not belong to the selected showtime." },
        "429": { "description": "Too many check-in attempts." }
      }
    }
  }
}
```

### 3.2. Thiết kế Cơ sở dữ liệu (22 bảng / 3 CSDL PostgreSQL 17 cô lập)

Tham chiếu sơ đồ ERD chi tiết và định nghĩa cột/ràng buộc tại [`docs/database-erd.md`](./database-erd.md). Kiểm kê trực tiếp từ toàn bộ file Knex migration trên `origin/main`:

| Cơ sở dữ liệu             | Số bảng | Danh sách bảng thực tế                                                                                                                                                                                                                                                                                         | Migrations                                                                           |
| ------------------------- | ------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **`cinema_api`**          |  **19** | `cinemas`, `screens`, `seats`, `users`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`, `genres`, `movies`, `movie_genres`, `pricing_rules`, `holidays`, `concession_items`, `showtimes`, `seat_holds`, `bookings`, `booking_seats`, `booking_concessions`, `processed_webhook_events` | `202612010001` – `202612010006`, **`202612260007`** (`unaccent` + GIN trigram index) |
| **`cinema_payment`**      |   **2** | `payment_transactions`, `webhook_deliveries`                                                                                                                                                                                                                                                                   | `202612010001`, `202612100001`                                                       |
| **`cinema_notification`** |   **1** | `notification_logs`                                                                                                                                                                                                                                                                                            | `202612010001`                                                                       |
| **Tổng cộng**             |  **22** | **Không có khóa ngoại xuyên CSDL**                                                                                                                                                                                                                                                                             | **10 file migration**                                                                |

#### Các quyết định thiết kế CSDL nổi bật

- **Khóa chính UUID (`gen_random_uuid()`):** Tránh lộ quy mô/thứ tự bản ghi và hỗ trợ phòng chống IDOR.
- **Tiền tệ & thời gian:** Lưu giá bằng số nguyên `INTEGER` (VND, không dùng dấu phẩy động) và chụp cứng `unit_price_vnd` tại thời điểm đặt vé (`booking_seats`, `booking_concessions`); mọi mốc thời gian dùng `TIMESTAMPTZ` (lưu UTC, hiển thị `Asia/Ho_Chi_Minh`).
- **Ma trận bảng giá (`pricing_rules`):** Hỗ trợ cấu hình mặc định toàn chuỗi hoặc ghi đè theo cụm rạp, định dạng (`2D`/`3D`/`IMAX`), loại ghế (`standard`/`vip`/`couple`), loại ngày (`weekday`/`weekend`/`holiday`) và khung giờ.
- **Chống double-booking mức CSDL:** `seat_holds` giữ ghế tạm thời atomic với `UNIQUE (showtime_id, seat_id)` + upsert `WHERE expires_at <= NOW()`; `booking_seats` gắn **Partial Unique Index** `UNIQUE (showtime_id, seat_id) WHERE status IN ('pending_payment', 'confirmed')`.
- **Tìm kiếm tiếng Việt không dấu (migration `202612260007`):** Bật extension `unaccent` + `pg_trgm`, hàm `immutable_unaccent(text)` và chỉ mục `GIN` `idx_movies_title_unaccent_trgm` trên `movies.title`.
- **Bảo vệ tài nguyên & dữ liệu nhạy cảm:** `statement_timeout` (mặc định `5000 ms`), không lưu mật khẩu/token dạng thô (`password_hash`, `token_hash`, `guest_manage_token_hash`).

---

## 4. Kiến trúc Front-end

### 4.1. Công nghệ & Tổ chức Module

- **Stack (`apps/web/package.json`):** React `19.3.1`, Vite `8.4.1`, TypeScript (strict), Tailwind CSS `4.3.5`, thành phần `shadcn/ui` nội bộ, React Router `8.5.3` (Data Router), TanStack Query `5.108.4`, `react-hook-form` `7.93.0` + `@hookform/resolvers` `7.0.13` + `zod` `4.6.7`, `qrcode` `1.5.4`, `lucide-react`.
- **Ghi nhận PR mở:**
  - `react-hook-form` + `zodResolver` refactor toàn bộ form: **PR `#75`** (`refactor/forms-react-hook-form`).
  - `recharts` lazy-loaded chunk cho dashboard báo cáo: **PR `#78`** (`feat/reports-dashboard`).
  - Thiết kế chi tiết cây route & tài liệu bằng chứng FE: [`docs/frontend-route-tree.md`](./frontend-route-tree.md) — `[CHỜ ĐỒNG ĐỘI — S3-32 — Vân]` để cập nhật khớp bản build cuối.

### 4.2. Cây Route thực tế (`apps/web/src/routes/router.tsx`)

| Layout / Nhóm               | Đường dẫn                                                                               | Quyền / Loader                                              | Trạng thái trên `origin/main` (`776e46e`)                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `RootLayout` → `MainLayout` | `/` (`HomePage`), `/movies`, `/movies/:movieId`, `/showtimes`, `/tickets/lookup`        | Công khai (`rootAuthLoader` khôi phục phiên in-memory)      | Đã triển khai _(PR `#71`, `#72`, `#76` cải thiện UX, tra cứu/hủy, lọc suất)_                                |
| `BookingLayout`             | `/booking/:showtimeId/{seats,combos,checkout,payment}`, `/bookings/result/:bookingCode` | Công khai / optional Auth (`BookingProvider`)               | Đã triển khai _(lưu ý TODO gắn lại `bookingShowtimeLoader` ở `router.tsx`)_                                 |
| `AccountLayout`             | `/account/{profile,bookings,bookings/:bookingCode}`                                     | `requireAuthLoader(['customer','staff','manager','admin'])` | Đã triển khai                                                                                               |
| Auth Modal Routes           | `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`           | `guestOnlyLoader` (trừ `verify-email`)                      | Chuyển hướng về modal `?auth=...`                                                                           |
| `OpsLayout` · Staff         | `/staff/{check-in,showtimes,showtimes/:showtimeId/attendees}`                           | `requireAuthLoader(['staff','manager','admin'])`            | Đã triển khai (PR `#44`, `#52`)                                                                             |
| `OpsLayout` · Manager       | `/manager/showtimes`                                                                    | `requireAuthLoader(['manager','admin'])`                    | Đã triển khai (PR `#50`)                                                                                    |
| `OpsLayout` · Manager       | `/manager/bookings` · `/manager/reports`                                                | `requireAuthLoader(['manager','admin'])`                    | **Còn placeholder trên `main`** (`reports` ở PR `#78`; `bookings` `S3-28` chưa có PR)                       |
| `OpsLayout` · Admin         | `/admin/{cinemas,cinemas/:cinemaId/rooms,genres,movies,pricing,combos,showtimes}`       | `requireAuthLoader(['admin'])`                              | Đã triển khai (PR `#50`, `#56`, `#57`, `#70`)                                                               |
| `OpsLayout` · Admin         | `/admin/dashboard` · `/admin/bookings` · `/admin/users`                                 | `requireAuthLoader(['admin'])`                              | **Còn placeholder trên `main`** (`dashboard` ở PR `#78`; `users` ở PR `#69`; `bookings` `S3-28` chưa có PR) |
| Trang lỗi                   | `/forbidden` (`403`), `*` (`404`), `RouteErrorPage`                                     | Công khai                                                   | Đã triển khai                                                                                               |

### 4.3. Sơ đồ Component chính

- **Layouts:** `RootLayout`, `MainLayout` (Header, MobileNav, Outlet, Footer, hỗ trợ `fullBleed`), `BookingLayout`, `AccountLayout`, `OpsLayout` (menu dùng chung phân biệt phạm vi chuỗi / cụm rạp).
- **Thành phần dùng chung nổi bật:** `AdminTable` (tìm/lọc/phân trang đồng bộ URL, trạng thái tải/rỗng/lỗi), `AdminEntityFormDialog` (dialog biểu mẫu tái sử dụng cho catalog), `SeatMap` (sơ đồ ghế thường/VIP/đôi, quy tắc ghế lẻ), `MovieSearch` (autocomplete tiếng Việt an toàn IME), `AuthModal`.

### 4.4. Luồng dữ liệu Flux của luồng đặt vé (`Context + useReducer`)

Triển khai tại [`apps/web/src/contexts/booking-reducer.ts`](../apps/web/src/contexts/booking-reducer.ts) và [`booking-context.tsx`](../apps/web/src/contexts/booking-context.tsx). Toàn bộ giá hiển thị phía client (`selectSubtotal`) chỉ mang tính tạm tính — server luôn tính lại khi tạo đơn.

```mermaid
flowchart LR
  UI["View Components\n(SeatMap, ComboSelection,\nCheckout, Payment)"] -- "dispatch(action)" --> R["bookingReducer\n(pure function)"]
  R -- "new BookingState" --> C["BookingContext\n(showtimeId, selectedSeats,\nholdId, holdExpiresAt,\nselectedCombos, guestContact)"]
  C -- "re-render + selectSubtotal" --> UI
  UI -- "mutations" --> API["@ctbs/api & @ctbs/payment\n(TanStack Query / booking-api)"]
  API -- "SEATS_HELD / SYNC_SEAT_CONFLICT" --> R
```

7 action chuẩn của `BookingAction`: `INIT_SHOWTIME`, `TOGGLE_SEAT` (giới hạn `MAX_SELECTED_SEATS = 8`), `SEATS_HELD`, `SYNC_SEAT_CONFLICT`, `SET_COMBO_QUANTITY`, `SET_GUEST_CONTACT`, `RESET_BOOKING`.

### 4.5. Ma trận phân bổ State

| Loại State                      | Công cụ lưu trữ                                                                  | Ví dụ trong mã nguồn                                                                                        | Lý do                                                                            |
| ------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Server State**                | **TanStack Query 5**                                                             | Danh sách phim, chi tiết suất chiếu, sơ đồ ghế, lịch sử đặt vé, danh sách khán giả, báo cáo                 | Cache, refetch, chống gọi trùng, đồng bộ loading/error.                          |
| **URL State**                   | **React Router `useSearchParams` / params**                                      | Bộ lọc phim/suất chiếu, `page`/`pageSize`/filter của `AdminTable`, `?auth=...`, `showtimeId`, `bookingCode` | Chia sẻ liên kết được, giữ trạng thái khi F5 hoặc Back/Forward.                  |
| **Auth State (nhạy cảm)**       | **In-memory store** (`auth-session.ts` + `useSyncExternalStore` + `AuthContext`) | `accessToken` JWT (15p), `user`, `status`                                                                   | Tuyệt đối không ghi `localStorage`/`sessionStorage`; chống mất token qua XSS.    |
| **Luồng đặt vé đa bước (Flux)** | **React Context + `useReducer`** (`BookingContext`)                              | `selectedSeats`, `holdId`, `holdExpiresAt`, `selectedCombos`, `guestContact`                                | Giữ trạng thái xuyên suốt 4 route con `/seats → /combos → /checkout → /payment`. |
| **UI State cục bộ**             | **`useState` / `useRef` / `react-hook-form`**                                    | Trạng thái mở dialog xác nhận, input tìm nhanh, giá trị/lỗi biểu mẫu tạm thời                               | Phạm vi gọn trong component, giảm re-render không cần thiết.                     |

---

## 5. Mô tả các chức năng chính & Checklist ảnh chụp màn hình

### 5.1. Tóm tắt chức năng theo vai trò

- **Khách vãng lai & Khách hàng:** Khám phá phim đang chiếu/sắp chiếu (cover-flow trang chủ, trailer nhúng, tìm kiếm không dấu), lọc lịch chiếu theo rạp/ngày/định dạng, chọn ghế thường/VIP/đôi (tự chặn ghế lẻ & hiển thị đếm ngược giữ ghế), chọn combo, thanh toán giả lập, nhận vé điện tử kèm QR từng ghế qua web/email, tra cứu & hủy vé theo chính sách (trước 2 giờ, chưa soát).
- **Nhân viên rạp (`staff`):** Chọn suất thuộc cụm rạp được phân quyền, xem danh sách khán giả phân trang và bộ đếm `đã soát / tổng vé hợp lệ`, quét/nhập mã vé nhấn `Enter`, tự trả focus về ô nhập và báo lỗi rõ ràng khi trùng/sai suất/sai rạp.
- **Quản lý rạp (`manager`):** Quản lý suất chiếu (`draft → on_sale → started → completed`), chống trùng giờ phòng chiếu; màn hình báo cáo doanh thu/tỷ lệ lấp đầy (PR `#78`) và quản lý đặt chỗ cụm rạp (`S3-28` chờ làm).
- **Quản trị viên (`admin`):** CRUD cụm rạp, phòng chiếu & sơ đồ ghế (thường/VIP/đôi), thể loại, phim, bảng giá, combo bắp nước; quản lý người dùng/phân quyền (PR `#69`); dashboard toàn chuỗi (PR `#78`).

### 5.2. Checklist ảnh chụp màn hình (360 / 768 / 1280 px)

> **`[CHỜ ĐỒNG ĐỘI — S3-32 / S3-24 — Vân / Phong]`:** Chưa đính kèm ảnh chụp thực tế. Sau khi merge các PR giao diện (`#71`, `#72`, `#75`, `#78`, `#69`) và sửa responsive, chụp từ bản build cuối và xác nhận `scrollWidth <= viewport` cho từng màn hình.

| STT | Màn hình                                                 |   360 px (Mobile)   |   768 px (Tablet)   |  1280 px (Desktop)  | Ghi chú kiểm tra                                        |
| --- | -------------------------------------------------------- | :-----------------: | :-----------------: | :-----------------: | ------------------------------------------------------- |
| 1   | Trang chủ (`/`) & Tìm kiếm phim                          | `[CHỜ S3-24/S3-32]` | `[CHỜ S3-24/S3-32]` | `[CHỜ S3-29/S3-32]` | Poster cố định tỉ lệ, không nhảy bố cục (CLS)           |
| 2   | Chi tiết phim & Lịch chiếu (`/movies/:id`, `/showtimes`) | `[CHỜ S3-24/S3-32]` | `[CHỜ S3-24/S3-32]` | `[CHỜ S3-24/S3-32]` | Dải ngày cuộn trong vùng riêng, không tràn ngang        |
| 3   | Chọn ghế (`SeatMap`), Combo, Checkout & Thanh toán       |    `[CHỜ S3-32]`    |    `[CHỜ S3-32]`    |    `[CHỜ S3-32]`    | Ghế thường/VIP/đôi, đếm ngược, lỗi form cạnh trường     |
| 4   | Kết quả đặt vé QR & Chi tiết vé tài khoản                | `[CHỜ S3-24/S3-32]` | `[CHỜ S3-24/S3-32]` | `[CHỜ S3-24/S3-32]` | QR thật từng ghế, giờ `Asia/Ho_Chi_Minh`, 1 cột khi hẹp |
| 5   | Tra cứu & Hủy vé khách vãng lai (`/tickets/lookup`)      | `[CHỜ S3-20/S3-32]` | `[CHỜ S3-20/S3-32]` | `[CHỜ S3-20/S3-32]` | Che PII khi thiếu token quản lý                         |
| 6   | Email vé điện tử QR (Mailpit / Mailtrap)                 | `[CHỜ S3-34/S3-35]` |          —          | `[CHỜ S3-34/S3-35]` | Giờ VN, mã `CNM-`, số QR khớp số ghế                    |
| 7   | Staff Soát vé (`/staff/check-in`)                        |   N/A (Ops ≥ 768)   |    `[CHỜ S3-32]`    |    `[CHỜ S3-32]`    | Thao tác bàn phím, chỉ cuộn trong `AdminTable`          |
| 8   | Manager Suất chiếu & Báo cáo Recharts                    |   N/A (Ops ≥ 768)   |    `[CHỜ S3-32]`    |    `[CHỜ S3-32]`    | Nhãn biểu đồ rõ ở 768 px, khóa rạp của Manager          |
| 9   | Admin Rạp/Phòng/Sơ đồ, Phim/Giá, Người dùng              |   N/A (Ops ≥ 768)   |    `[CHỜ S3-32]`    |    `[CHỜ S3-32]`    | Xác nhận trước thao tác không hoàn tác                  |

---

## 6. Bảo mật, Kiểm thử & Hiệu năng

### 6.1. Bảo mật — 9 nhóm theo Mục 3.1

> **Nguyên tắc:** Không ghi `Đạt` cho hạng mục chưa có bằng chứng kiểm thử chốt trong ma trận `S3-33`. Bằng chứng chi tiết Nhóm 3, 6 và 8 do **Trường (`TV1`)** lập trong nhánh **`docs/security-evidence-tv1`**; tổng hợp toàn bộ 9 nhóm do **Tuấn (`TV4`)** chốt tại **`S3-33`**.

| #   | Nhóm bảo mật                           | Chủ bằng chứng                 | Biện pháp trong mã nguồn                                                                                                                                                                                                       | Kết quả kiểm thử                                             |
| --- | -------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| 1   | Xác thực bằng JWT                      | Tuấn (`TV4`)                   | `jose`, whitelist `HS256`, `JWT_SECRET >= 32 byte`, hạn ≤ `900s` (15p), kiểm tra `iss`/`aud`/`exp`, lưu in-memory                                                                                                              | `[CHỜ S3-33 — Tuấn]`                                         |
| 2   | Refresh token                          | Tuấn (`TV4`)                   | Token ngẫu nhiên băm SHA-256 trong `refresh_tokens`, cookie `HttpOnly`/`Secure`/`SameSite`/`Path`, rotation + reuse detection theo `family_id`, thu hồi khi logout/đổi MK/khóa TK                                              | `[CHỜ S3-33 — Tuấn]`                                         |
| 3   | Phân quyền & Chống IDOR                | **Trường (`TV1`)**             | `authorize`, `scopeToCinema` trên mọi endpoint bảo vệ, kiểm tra sở hữu vé/đơn trả `404`, tra cứu công khai che PII không lộ QR _(Đã chốt A4 tại `fix/staff-bookings-rbac` `0877049`)_                                          | `[ĐÃ CÓ TV1: docs/security-evidence-tv1 d219786; CHỜ S3-33]` |
| 4   | Injection & XSS                        | Tuấn (`TV4`)                   | Knex parameterized queries, allowlist `sort`, Zod 4 validation, React auto-escape, `escapeHtml` + `sanitizeHttpUrl` trong SSR `/share/*` và template email                                                                     | `[CHỜ S3-33 — Tuấn]`                                         |
| 5   | CSRF & CORS                            | Vân (`TV2`)                    | API dùng header `Authorization`; `/auth/refresh` & `/auth/logout` kiểm tra `Origin` (`verifyCookieOrigin` → `403`); CORS allowlist không dùng `*` kèm `credentials`                                                            | `[CHỜ S3-33 — Vân/Tuấn]`                                     |
| 6   | Chống DoS & Giới hạn tài nguyên        | **Trường (`TV1`)**             | Global + per-route `express-rate-limit` (login, forgot-password, lookup, seat-holds, check-in → `429`), giới hạn body (`413`), `pageSize <= 100`, PG `statement_timeout = 5000ms`, timeout HTTP S2S, trần `MAX_HOLD_SEATS = 8` | `[ĐÃ CÓ TV1: docs/security-evidence-tv1 d219786; CHỜ S3-33]` |
| 7   | Bảo mật server-to-server               | Cường (`TV5`)                  | So sánh 3 kỹ thuật ở bảng dưới (`X-API-Key` timing-safe, `HMAC-SHA256` webhook + timestamp + event ID, `Ed25519` JWT `aud`/`scope`/`exp <= 60s`)                                                                               | `[CHỜ S3-33 — Cường/Tuấn]`                                   |
| 8   | Dữ liệu server → client & HTTP headers | Trường (`TV1`) / Phong (`TV3`) | DTO chỉ trả trường cho phép (không `password_hash`/`token_hash`), che PII, error handler ẩn stack/SQL, `helmet` (CSP, HSTS, `nosniff`), HTTPS, `Cache-Control: no-store` cho dữ liệu cá nhân                                   | `[ĐÃ CÓ TV1: docs/security-evidence-tv1 d219786; CHỜ S3-33]` |
| 9   | Bí mật cấu hình & Thư viện             | Cường (`TV5`)                  | Kiểm chứng env fail-fast khi khởi động, `.env` không commit, Pino log redaction, `npm audit --audit-level=high --include=dev` trong CI, rà soát `apps/web/dist`                                                                | `[TV1 baseline: 0 high/critical; CHỜ S3-33 — Cường/Tuấn]`    |

> **Quyết định A4 — ĐÃ CHỐT (Phương án 1: siết chặt):** Theo `docs/web-project-short.md` §2.1, `staff` chỉ soát vé và xem danh sách khán giả theo suất (`GET /api/v1/showtimes/:showtimeId/attendees`), trong khi `manager`/`admin` xem đặt chỗ toàn rạp. Đã triển khai siết chặt trên nhánh **`fix/staff-bookings-rbac`** (commit `0877049`, chờ review/merge): `staff` chỉ xem đơn của chính mình (`user_id = actorUserId`, trả `404` với đơn người khác), giữ nguyên `manager` theo `cinema_id`, `admin` toàn hệ thống, và giữ nguyên 100% `/attendees` & `/tickets/check-in`. Đã đồng bộ trong `docs/security-evidence-tv1.md` (`d219786`). _(Ghi chú cải tiến tùy chọn riêng: cân nhắc che `customerEmail`, `customerPhone`, `ticketQrCode` trong `/attendees`.)_

#### So sánh 3 kỹ thuật xác thực Server-to-Server đang sử dụng

| Hướng giao tiếp             | Kỹ thuật                                   | Cơ chế chống giả mạo / phát lại                                                                                  | Phạm vi                                         |
| --------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `api` → `payment`           | **`X-API-Key`** (`crypto.timingSafeEqual`) | Khóa riêng biệt theo môi trường + `Idempotency-Key` chống tạo phiên trùng                                        | Giao tiếp tin cậy nội bộ 1-1                    |
| `payment` → `api` (webhook) | **`HMAC-SHA256`** trên raw body            | Chữ ký + `timestamp` (cửa sổ 5 phút) + bảng `processed_webhook_events` chống phát lại                            | Callback bất đồng bộ, xác minh toàn vẹn payload |
| `api` → `notification`      | **`Ed25519` JWT** bất đối xứng             | Khóa riêng tại `api`, khóa công khai tại `notification`, kiểm tra `aud`, `scope: notification:send`, hạn ≤ `60s` | Phân quyền chi tiết, không cần chia sẻ khóa ký  |

### 6.2. Kiểm thử tự động (Mục 3.2)

#### Kiểm kê thực tế tệp kiểm thử trên `origin/main` (`776e46e`)

| Workspace / Thành phần  | Công cụ                        | Số tệp kiểm thử | Ghi chú                                                                                                             |
| ----------------------- | ------------------------------ | --------------: | ------------------------------------------------------------------------------------------------------------------- |
| `apps/web`              | Vitest + React Testing Library |          **24** | Reducer, helpers, `api-client`, `auth-session`, `SeatMap`, `AdminTable`, `MovieSearch`, `LoginPage`, trang vận hành |
| `packages/shared`       | Vitest                         |           **5** | Zod schemas, contracts nội bộ, kiểm tra sinh OpenAPI                                                                |
| `services/api`          | Vitest + Supertest             |          **32** | Gồm **23** unit/route test + **9** file `*.db.test.ts` chạy với PostgreSQL 17 thật                                  |
| `services/payment`      | Vitest + Supertest             |           **8** | `api-key`, `hmac`, `replay-store`, `webhook-dispatcher`, `payment-flow`, `db-config`                                |
| `services/notification` | Vitest + Supertest             |           **6** | `service-auth` (Ed25519), `qr`, `mail`, `send-notification`, `health`, `db-config`                                  |
| **Tổng cộng (Vitest)**  | —                              |          **75** | Chưa tính các file E2E Playwright                                                                                   |

> **Phát hiện quan trọng ở CI (đang khắc phục):** Workflow `.github/workflows/ci.yml` trên `origin/main` (dòng 113–117) mới chạy **5/9** file `services/api/tests/*.db.test.ts`, còn bỏ sót 4 file (`admin-users.db.test.ts`, `reports.db.test.ts`, `ssr-share.db.test.ts`, `ticket-check-in.db.test.ts`). Nhánh **`ci/api-db-tests-and-e2e-login-limit`** đang sửa để chạy đủ 9/9 file trên CI.

#### Trạng thái kiểm thử End-to-End (Playwright trên Docker Compose)

| Luồng                         | Tệp spec                        | Chủ trì          | Trạng thái tại `origin/main` (`776e46e`)                                    |
| ----------------------------- | ------------------------------- | ---------------- | --------------------------------------------------------------------------- |
| L1 · Thiết lập hệ thống       | `e2e/admin-setup.spec.ts`       | Tuấn (`S3-25`)   | `[CHỜ ĐỒNG ĐỘI — S3-25]` (chưa có PR)                                       |
| L2 · Đăng ký & xác thực email | `e2e/auth-registration.spec.ts` | Cường (`S3-05`)  | Đã có trên `main` (PR `#48`), kèm `e2e/movie-search.spec.ts` (PR `#73`)     |
| L3 · Đặt vé thành viên        | `e2e/customer.spec.ts`          | Cường (`S3-21`)  | Đang mở **PR `#79`** (chờ merge sau khi giải quyết trùng fixture với `#77`) |
| L4 · Đặt vé khách vãng lai    | `e2e/guest.spec.ts`             | Cường (`S3-21`)  | Đang mở **PR `#79`**                                                        |
| L5 · Vận hành suất chiếu      | `e2e/operations.spec.ts`        | Trường (`S3-22`) | Đang mở **PR `#77`** (đang đổi fixture sang `operations-booking.ts`)        |

#### Chỉ số độ bao phủ & kết quả đo baseline TV1 (tại `origin/main` `776e46e`, chưa phải bản đóng băng cuối)

- **Số ca Vitest (baseline TV1 `776e46e`):** `58 passed | 9 DB skipped (67)`, `659 passed | 45 DB skipped (704)` _(lưu ý: 10 file `jsdom` `apps/web` lỗi worker trên Node cục bộ `v22.14.0` vs `jsdom@31.0.1` yêu cầu `>= 22.22.2`)_ — `[CHỜ ĐỒNG ĐỘI — S3-31 / S3-33 — Cường / Tuấn chốt từ CI Node .nvmrc sau merge hết PR]`.
- **Độ bao phủ `services/api/src` (`v8`, baseline TV1 `776e46e`, yêu cầu `>= 60%`):**
  - Statements: **`81.05%`**
  - Branches: **`72.78%`**
  - Functions: **`86.36%`**
  - Lines: **`81.00%`**
  - _(Chờ chốt lại từ CI sau khi merge đủ PR & 9/9 DB test `[CHỜ S3-33 — Tuấn]`.)_
- **Kết quả `npm audit --audit-level=high --include=dev` (baseline TV1 `776e46e`):** exit `0`, **`0` high/critical**, **`1 low`** (`minimatch 11.0.6 - 11.0.9`, `GHSA-3924-r96c-gp9w`, chỉ trong `devDependencies`).
- **Quét bí mật `apps/web/dist` (9 mẫu, baseline TV1 `776e46e`):** **`0` matches (`NO_SECRET_MATCHES`)**; không có `zod-to-openapi` / `OpenAPIRegistry` trong bundle client.
- **Kết quả Playwright L1–L5 trên CI Compose:** `[CHỜ S3-31 — Cường]` _(PR `#81` `ci/full-e2e` đang ở trạng thái `REQUEST_CHANGES` — xem chi tiết ở `docs/team-handoff-moc3-moc4.md`)_.

### 6.3. Hiệu năng (Mục 3.3)

**Các tối ưu đã triển khai trong mã nguồn:**

- **CSDL:** Chỉ mục khóa ngoại/lọc/sắp xếp, partial unique index cho `booking_seats`, chỉ mục GIN `immutable_unaccent(title) gin_trgm_ops`, connection pool Knex (`DB_POOL_MIN`/`DB_POOL_MAX`), `pageSize <= 100`, tải theo lô (`batched showtime summary` ở `S3-16`), không tính trùng tiền combo khi join báo cáo.
- **Front-end:** Tách code theo route bằng `lazy` của React Router 8, cache & deduplicate request bằng TanStack Query 5, `loading="lazy"` cho poster, tách chunk Recharts riêng trong PR `#78`.

**Bảng theo dõi số liệu đo đạc mục tiêu:**

| Chỉ số                                       | Ngưỡng mục tiêu  | Tham chiếu đầu Sprint 3 (`e1db953`, `docs/sprint-3-plan.md`)                          | Kết quả bản chốt                                 |
| -------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Bundle JS + CSS tải lần đầu (gzip)           | `<= 250 KB`      | `~239 kB` _(đầu sprint)_ · **TV1 `776e46e`: `177.30 KB` gzip l9** (`~183.71 kB` Vite) | `[CHỜ chốt từ bản build cuối sau merge #75/#78]` |
| API danh sách (median / max, 10 lần)         | `< 200 ms`       | Chưa đo                                                                               | `[CHỜ S3-30 — Tuấn]`                             |
| API trạng thái ghế (median / max, 10 lần)    | `< 100 ms`       | Chưa đo                                                                               | `[CHỜ S3-30 — Tuấn]`                             |
| `EXPLAIN ANALYZE` (lịch chiếu, ghế, báo cáo) | Đính kèm báo cáo | Chưa đo                                                                               | `[CHỜ S3-30 — Tuấn]`                             |
| Lighthouse Performance (desktop, 3 lần)      | `>= 80`          | `78/100` cả 3 lần _(tham chiếu cũ)_                                                   | `[CHỜ S3-29 — Phong]`                            |
| CLS trang chủ                                | Tối ưu ổn định   | `0.58` _(tham chiếu cũ)_                                                              | `[CHỜ S3-29 — Phong]`                            |

---

## 7. Quy trình làm việc, Thống kê Git/PR, Khó khăn & Sản phẩm nộp Mốc 4

### 7.1. Quy trình làm việc & CI/CD

- **Quản lý mã nguồn:** Monorepo npm workspaces, cấm push trực tiếp lên `main`, mỗi task trên một nhánh riêng theo [`CONTRIBUTING.md`](../CONTRIBUTING.md), **Conventional Commits** kèm mã task (`[SCRUM-*]`, `[S3-*]`).
- **Cặp review chéo:** `TV1 (Trường) ↔ TV4 (Tuấn) / TV5 (Cường)`; `TV2 (Vân) ↔ TV3 (Phong)`. PR đổi hợp đồng API cần review từ cả FE và BE.
- **GitHub Actions (`Pull Request CI`):** 7 kiểm tra song song (`format:check`, `typecheck`, `lint`, `build`, `test` kèm coverage API ≥ 60%, `generate:openapi` + `git diff --exit-code` + `lint:openapi`, `npm audit --audit-level=high`), cộng job `api-integration` (PostgreSQL 17 container) và job `e2e` (Docker Compose + Playwright).
- **Deploy SPA tự động:** Workflow `.github/workflows/deploy-vercel.yml` (External CI/CD) thay cho Git auto-deploy của Vercel (PR `#63`) để tránh lỗi đỏ `Deployment was blocked` trên tài khoản thành viên.

### 7.2. Thống kê đóng góp Git & PR thực tế của 5 thành viên

> **Nguồn số liệu:** Commit từ `origin/main` tại `776e46e` (`30/11/2026` – `26/12/2026`); thống kê Pull Request & Issue từ **GitHub API** tính đến `26/12/2026 23:12 UTC+7`.
> **Tổng toàn kho mã nguồn:** **`299` commits** trên `origin/main` (**`215` non-merge**, **`84` merge**); **`73` Pull Requests** (**`57` đã merge**, **`11` đang mở**, **`5` đã đóng chưa merge**); **`3` Issue đang mở** (`#65`, `#66`, `#68`).
> **Ánh xạ bí danh Git đã kiểm chứng:**
>
> - Trường (`MoTruong`): `MoTruong` + `Phạm Minh Trường` (`phamminhtruong011006@gmail.com`)
> - Vân (`VaninBuuKun`): `Nguyen Van` + `KidBuu` (`vanpc1906@gmail.com`)
> - Phong (`doantanphong-hcmus`): `Doan Tan Phong` + `Phong Đoàn` (`historyplus123@gmail.com`)
> - Cường (`cuongvo2607`): `Vo Ngoc Cuong` + `Võ Ngọc Cường` (`cuongvo2607@gmail.com`)
> - Tuấn (`NVTCDr`): `tuancdr` (`tuancdr@users.noreply.github.com`) + `NVTCDr` (`24120487@student.hcmus.edu.vn`)

| Thành viên                             | Vai trò chính                                                                     | Commit non-merge (S1 / S2 / S3) | Tổng non-merge | Tổng commit (gồm merge) | PR (Tổng / Merged / Open / Closed) | PR đang mở          |
| -------------------------------------- | --------------------------------------------------------------------------------- | :-----------------------------: | -------------: | ----------------------: | :--------------------------------: | ------------------- |
| **Trường** (`MoTruong` · TV1)          | Lead, API booking/check-in/ops, OpenAPI, L5, PDF                                  |          12 / 22 / 12           |         **46** |                  **77** |        **18 / 14 / 3 / 1**         | `#74`, `#76`, `#77` |
| **Vân** (`VaninBuuKun` · TV2)          | FE Router, booking flow, SSR, catalog/showtimes ops, FE evidence                  |           8 / 34 / 6            |         **48** |                  **67** |        **12 / 11 / 1 / 0**         | `#72`               |
| **Phong** (`doantanphong-hcmus` · TV3) | FE UI/UX, `AdminTable`, Staff check-in, rạp/phòng/sơ đồ, Recharts, video          |           6 / 29 / 11           |         **46** |                  **57** |        **16 / 12 / 3 / 1**         | `#71`, `#75`, `#78` |
| **Cường** (`cuongvo2607` · TV5)        | Docker, CI/CD, Payment, Notification, Compose+Playwright, Cloud                   |          20 / 12 / 11           |         **43** |                  **57** |        **14 / 11 / 3 / 0**         | `#54`, `#79`, `#80` |
| **Tuấn** (`NVTCDr` · TV4)              | ERD, DB migrations/seed, Auth/RBAC, Admin Users API+UI, Reports API, L1, Security |           14 / 11 / 7           |         **32** |                  **41** |         **13 / 9 / 1 / 3**         | `#69`               |
| **Tổng cộng**                          | —                                                                                 |        **60 / 108 / 47**        |        **215** |                 **299** |        **73 / 57 / 11 / 5**        | **11 PR mở**        |

_Ghi chú: Số PR đã merge từ GitHub API (`57` tại snapshot `776e46e`, `23:12 UTC+7`) khớp tuyệt đối với phép đếm `first-parent` `Merge pull request #N` trên `origin/main` (`14 + 11 + 12 + 11 + 9 = 57`). Sprint 1: `≤ 07/12/2026`, Sprint 2: `08–20/12/2026`, Sprint 3: `≥ 21/12/2026`. **Cập nhật sau 23:12:** PR `#54` (`cuongvo2607`) đã merge vào `main` (`1dac060`); các PR mới chuẩn bị mở (`docs/security-evidence-tv1`, `ci/api-db-tests-and-e2e-login-limit`, Draft `docs/s3-36-final-report-draft`) và PR merge tiếp theo sẽ được cộng lại khi xuất PDF cuối._

### 7.3. Tiến độ Backlog Sprint 3 (`S3-01` – `S3-36`)

Đối chiếu `tasks/todo.md` với lịch sử `origin/main` (`776e46e`) và các nhánh remote đang mở (20 PR Sprint 3 đã merge gồm `#43`–`#53`, `#56`–`#59`, `#61`–`#63`, `#70`, `#73`):

- **Đã merge vào `main` (16 task + 4 PR bổ sung):** `S3-01` (`#45`), `S3-02` (`#44`), `S3-03` (`#46`), `S3-04` (`#47`), `S3-05` (`#48`), `S3-06` (`#51`), `S3-07` (`#50`), `S3-08` (`#52`), `S3-09` (`#49`), `S3-11` (`#53`), `S3-12` (`#58`), `S3-13` (`#56`/`#57`), `S3-14` (`#62`), `S3-15` (`#61`), `S3-16` (`#59`), `S3-17` (`#70`). _(Cộng 3 PR ngoài mã S3 gồm `#43`, `#63`, `#73` — tổng 20 PR merge từ 21/12/2026 gồm cả `#57` hỗ trợ `S3-13`.)_
- **Đã mở PR chờ review/merge (7 task + 3 PR bổ sung; `#54` `S3-10` đã merge sau 23:12 tại `1dac060`):** `S3-18` (`#78`), `S3-19` (`#69`), `S3-20` (`#72`), `S3-21` (`#79`), `S3-22` (`#77`), `S3-26` (`#80`), `S3-27` (`#74`); cùng `#71` (UX + `/policies`), `#75` (`react-hook-form` + `zod`), `#76` (lọc suất sắp chiếu — sửa Issue `#65`), và **PR `#81`** (`ci/full-e2e` cho `S3-31`, đang `REQUEST_CHANGES`). _(Cập nhật TV1 mới: `ci/api-db-tests-and-e2e-login-limit` `d0e33bb`, `fix/staff-bookings-rbac` `0877049`, `docs/security-evidence-tv1` `d219786`, Draft `docs/s3-36-final-report-draft`.)_
- **Chưa có PR / đang hoàn thiện (12 task còn lại):** `S3-23` (Vân), `S3-24` (Phong), `S3-25` (Tuấn), `S3-28` (Vân), `S3-29` (Phong), `S3-30` (Tuấn), `S3-31` (Cường), `S3-32` (Vân), `S3-33` (Tuấn), `S3-34` (Cường), `S3-35` (Phong), `S3-36` (Trường — bản nháp này). _(Kiểm tổng: `16 + 1 (#54) + 7 + 12 = 36` task Sprint 3.)_

### 7.4. Khó khăn gặp phải & Bài học kinh nghiệm

1. **Giới hạn Vercel Hobby trên repo private:** Git auto-deploy của Vercel đánh dấu đỏ PR của thành viên ngoài team Hobby → Khắc phục bằng tắt auto-deploy và chuyển sang External CI/CD qua GitHub Actions (`#63`).
2. **Render gói miễn phí chặn kết nối SMTP outbound:** Không thể gửi email qua SMTP trực tiếp từ `ctbs-notification` trên cloud → Chuyển sang **Mailtrap Email Testing Sandbox HTTPS API (cổng 443)** ở PR `#54`.
3. **Cookie `SameSite=Strict` giữa 2 miền khác nhau (`*.vercel.app` vs `*.onrender.com`):** Trình duyệt Incognito/ITP chặn gửi refresh cookie cross-site → Dùng **Vercel Same-Site Proxy** rewrite `/api/*` và `/share/*` về Render API để giữ nguyên `AUTH_COOKIE_SAME_SITE=strict`.
4. **Lệch cấu hình CI & bỏ sót kiểm thử:** Job `api-integration` chỉ liệt kê thủ công 5 file thay vì toàn bộ 9 file `*.db.test.ts` → Khắc phục để chạy đủ 9/9 và giữ kiểm tra `0 skipped`.
5. **Xung đột song song giữa các nhánh E2E và PR cũ tụt xa `main`:** `#77` và `#79` cùng tạo `e2e/fixtures/booking.ts` (giải quyết bằng đổi tên fixture L5 thành `operations-booking.ts`); `#71` (behind 17) và `#72` (behind 13) tụt xa `main` làm tăng chi phí merge → Bài học: tách fixture theo luồng từ đầu và rebase hàng ngày.
6. **Quyền tra cứu nội bộ (`staff` trên `GET /api/v1/bookings` — quyết định A4 đã chốt):** Sau khi bổ sung API khán giả theo suất (`/showtimes/{id}/attendees`), nhóm rà soát lại và siết chặt RBAC tại nhánh `fix/staff-bookings-rbac` (`0877049`) theo nguyên tắc đặc quyền tối thiểu (_least privilege_).
7. **Tối ưu giao diện dưới tải API:** CLS ban đầu cao (`0.58` ở `e1db953`) do banner trang chủ chưa giữ sẵn kích thước khi chờ dữ liệu — bài học là luôn đặt `aspect-ratio`/skeleton chiều cao cố định.

### 7.5. Danh sách sản phẩm nộp Mốc 4 (`27/12/2026`)

| Sản phẩm                                       | Đường dẫn / Trạng thái                                                                                                               | Ghi chú kiểm tra trước khi nộp                         |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Kho mã nguồn (GitHub)                          | `https://github.com/MoTruong/cinema-ticket-booking-system`                                                                           | Kiểm tra đã cấp quyền đọc cho giảng viên               |
| Web SPA (Vercel Preview `S3-10`)               | `https://cinema-ticket-booking-system-woad.vercel.app`                                                                               | `[CHỜ XÁC NHẬN S3-34]` trên commit đóng băng           |
| Core API & Swagger UI (Render Preview `S3-10`) | `https://ctbs-api-wqis.onrender.com/docs/`                                                                                           | `[CHỜ XÁC NHẬN S3-34]` (`GET /health` → `200`)         |
| Payment Service (Render Preview `S3-10`)       | `https://ctbs-payment-wqis.onrender.com/health`                                                                                      | `[CHỜ XÁC NHẬN S3-34]`                                 |
| Notification Service (Render Preview `S3-10`)  | `https://ctbs-notification-wqis.onrender.com/health`                                                                                 | `[CHỜ XÁC NHẬN S3-34]`                                 |
| Tài khoản demo 5 vai trò                       | Liệt kê email mẫu trong [`README.md`](../README.md) (mật khẩu gửi riêng / qua `SEED_DEMO_PASSWORD`, **không** ghi vào PDF công khai) | Kiểm tra đăng nhập đủ 4 vai trò có tài khoản + `guest` |
| Báo cáo PDF cuối cùng                          | Xuất từ bản hoàn thiện của tài liệu này (`docs/final-report-draft.md`)                                                               | `[CHỜ S3-36]` sau khi điền đủ placeholder              |
| Video demo (≤ 15 phút, trình bày 5 luồng)      | `[CHỜ ĐỒNG ĐỘI — S3-35 — Phong]`                                                                                                     | Đề xuất 14 phút (dư 1 phút dưới trần)                  |
| Báo cáo coverage & bằng chứng CI               | `[CHỜ ĐỒNG ĐỘI — S3-31 / S3-33 — Cường / Tuấn]`                                                                                      | Đính kèm từ commit đóng băng cuối                      |
