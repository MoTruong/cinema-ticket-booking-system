# Báo cáo đồ án môn học — Aura Cinema (Cinema Ticket Booking System)

> **Trạng thái tài liệu:** **BẢN NHÁP S3-36 (Cập nhật đồng bộ `origin/main` `2863283`, ngày 28/12/2026)**
> **Người tổng hợp:** Phạm Minh Trường (`TV1 · MoTruong`)
> **Kho mã nguồn:** `https://github.com/MoTruong/cinema-ticket-booking-system`
> **Lưu ý trung thực dữ liệu:** Mọi số liệu đã kiểm chứng từ mã nguồn, GitHub API và tài liệu bằng chứng đã merge (`docs/api-soa-evidence.md`, `docs/performance.md`, `docs/security-testing-matrix.md`, `docs/release-ci-results.md`, `docs/release-acceptance.md`) đều ghi rõ mốc commit đo đạc. Các hạng mục chưa có số đo chốt từ bản đóng băng cuối (so sánh CSR/SSR, bundle gzip sau `#75`/`#78`/`#86`, Lighthouse/CLS cuối, ảnh chụp 360/768/1280 px, nghiệm thu Cloud sau `REL-01`/`REL-02`, link video demo) đều giữ thẻ **`[CHỜ ĐỒNG ĐỘI — S3-XX]`**. Không điền số ước đoán hay giả định.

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

| Vai trò        | Mã vai trò | Mô tả                                      | Quyền chính & Phạm vi dữ liệu                                                                                                                                                                                                                                                                                    |
| -------------- | ---------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Khách vãng lai | `guest`    | Người dùng chưa đăng nhập                  | Xem phim, lịch chiếu, tìm kiếm không dấu có autocomplete; đặt vé không cần tài khoản; tra cứu và hủy vé qua `booking_code` + quyền quản lý gửi trong email.                                                                                                                                                      |
| Khách hàng     | `customer` | Người dùng đã đăng ký & xác thực email     | Toàn bộ quyền `guest`; quản lý hồ sơ, đổi mật khẩu; xem lịch sử đặt vé & chi tiết vé QR; điền sẵn thông tin liên hệ khi đặt vé.                                                                                                                                                                                  |
| Nhân viên rạp  | `staff`    | Nhân viên được gán 1 cụm rạp (`cinema_id`) | Xem suất chiếu, danh sách khán giả (`GET /showtimes/{id}/attendees`) và soát vé (`POST /tickets/check-in`) trong **đúng cụm rạp của mình**. Với `GET /api/v1/bookings` & `/:bookingCode`, chỉ xem đơn của chính mình (`404` đơn người khác — **Quyết định A4 đã merge ở PR `#83`**); không được hủy đơn (`403`). |
| Quản lý rạp    | `manager`  | Người quản lý 1 cụm rạp (`cinema_id`)      | Quyền của `staff`; tạo và vận hành vòng đời suất chiếu (`draft → on_sale → started → completed`), xem đặt chỗ và báo cáo doanh thu / tỷ lệ lấp đầy của **đúng cụm rạp của mình**.                                                                                                                                |
| Quản trị viên  | `admin`    | Quản trị toàn chuỗi (`cinema_id = null`)   | Toàn quyền: cụm rạp, phòng chiếu, sơ đồ ghế, thể loại, phim, bảng giá, combo bắp nước, suất chiếu, đặt chỗ, người dùng (tạo, đổi vai trò, gán rạp, khóa/mở khóa) và báo cáo toàn hệ thống.                                                                                                                       |

### 1.3. User Stories tiêu biểu

| Mã    | Vai trò              | User Story                                                                                                                        | Tiêu chí chấp nhận chính                                                                                                                                                                                                       |
| ----- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| US-01 | `guest` / `customer` | Là khán giả, tôi muốn tìm phim và lọc suất chiếu theo rạp, ngày, định dạng (`2D`, `3D`, `IMAX`) để nhanh chóng chọn suất phù hợp. | Autocomplete gợi ý không dấu (tiếng Việt), chỉ hiển thị suất `on_sale` còn hạn (`upcomingOnly`, PR `#76`).                                                                                                                     |
| US-02 | `guest` / `customer` | Là khán giả, tôi muốn chọn ghế trực quan (thường, VIP, đôi) và combo bắp nước với bộ đếm giữ ghế rõ ràng.                         | Tối đa 8 ghế/lần giữ, chặn ghế lẻ, tự đồng bộ xung đột khi người khác giữ trước; F5 trang thanh toán giữ trạng thái phiên (`sessionStorage`, PR `#92`).                                                                        |
| US-03 | `customer`           | Là khách hàng đã xác thực email, tôi muốn đặt vé với thông tin điền sẵn và xem lại vé QR trong lịch sử.                           | Mật khẩu/token không lưu `localStorage`; QR từng ghế khớp giữa web và email; giờ hiển thị đúng `Asia/Ho_Chi_Minh`.                                                                                                             |
| US-04 | `guest`              | Là khách vãng lai, tôi muốn đặt vé không cần tài khoản, nhận email vé QR và hủy vé từ trình duyệt mới nếu đổi kế hoạch.           | Tra cứu công khai bằng `CNM-*` che PII và **không** lộ QR vào rạp; hủy từ phiên mới bắt buộc token quản lý từ email (PR `#72`).                                                                                                |
| US-05 | `staff`              | Là nhân viên soát vé, tôi muốn nhập hoặc quét mã vé theo suất đang chọn để đảm bảo mỗi vé chỉ vào rạp đúng 1 lần.                 | Chấp nhận quét từ bàn phím/máy quét USB bằng `Enter`; hai lần soát đồng thời đúng 1 `200` và 1 `409 TICKET_ALREADY_CHECKED_IN`; chặn sai rạp (`403 AUTH_CINEMA_SCOPE_FORBIDDEN`) và sai suất (`422 TICKET_SHOWTIME_MISMATCH`). |
| US-06 | `manager`            | Là quản lý rạp, tôi muốn lập lịch suất chiếu, mở bán/bắt đầu/kết thúc và xem doanh thu, tỷ lệ lấp đầy của cụm rạp mình.           | Chống trùng giờ cùng phòng; không cho truy cập dữ liệu rạp khác (`404`/`403`); tách riêng tiền vé và tiền combo.                                                                                                               |
| US-07 | `admin`              | Là quản trị viên, tôi muốn thiết lập cụm rạp, phòng, sơ đồ ghế, phim, bảng giá, combo và quản lý tài khoản nhân sự.               | Thay sơ đồ có xác nhận; `staff`/`manager` bắt buộc gắn `cinema_id`; khóa tài khoản thu hồi ngay toàn bộ refresh token (PR `#69`).                                                                                              |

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

| Nhóm               | Hạng mục                                                                                                             | Trạng thái tại `origin/main` (`2863283`)                                                                                                        |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Bắt buộc**       | 1 SPA React 19 + 3 Express 5 services + 3 PG17 DB cô lập                                                             | **Đã hoàn thành trên `main`**                                                                                                                   |
| **Bắt buộc**       | Đặc tả OpenAPI 3.1 tự sinh từ Zod 4 & Swagger UI `/docs`                                                             | **Đã hoàn thành 100%** (Core `51/51`, Payment `4/4`, Notification `2/2` sau PR `#74`, `0` lỗi Redocly)                                          |
| **Bắt buộc**       | Tìm phim không dấu (`unaccent` + `pg_trgm`), autocomplete, lọc suất còn hạn                                          | **Đã hoàn thành trên `main`** (PR `#73`, `#76`; đóng Issue `#65`)                                                                               |
| **Bắt buộc**       | Giữ ghế atomic, chặn ghế lẻ, thanh toán giả lập, webhook HMAC, email QR                                              | **Đã hoàn thành trên `main`** (PR `#33`, `#35`, `#37`, `#53`, `#58`, `#61`, `#92`; cải tiến trì hoãn tạo đơn & tự hết hạn ở PR mở `#94`, `#96`) |
| **Bắt buộc**       | Biểu mẫu dùng `react-hook-form` + `zod` (`@hookform/resolvers`)                                                      | **Đã hoàn thành trên `main`** (PR `#75`)                                                                                                        |
| **Bắt buộc**       | Màn hình vận hành: `OpsLayout`, `AdminTable`, rạp/phòng/sơ đồ, phim/giá/combo, suất chiếu, soát vé                   | **Đã hoàn thành trên `main`** (PR `#44`, `#46`, `#50`, `#52`, `#56`, `#57`, `#70`, `#91` đóng Issue `#68`)                                      |
| **Bắt buộc**       | Màn hình báo cáo Recharts, đặt chỗ Manager/Admin, quản lý người dùng Web                                             | **Đã hoàn thành trên `main`** (PR `#78` báo cáo, `#69` users, `#86` đặt chỗ — **0 route placeholder còn lại**)                                  |
| **Bắt buộc**       | Tra cứu & hủy vé khách vãng lai từ phiên mới (`S3-20`) & trang `/policies`                                           | **Đã hoàn thành trên `main`** (PR `#71`, `#72`)                                                                                                 |
| **Bắt buộc**       | Kiểm thử Playwright L1–L5 trên Docker Compose & CI 9/9 DB tests                                                      | **Đã có đủ 6 spec trên `main`** (L1 `#87`, L2 `#48`, L3/L4 `#79`, L5 `#77`, `movie-search` `#73`, CI `#81`/`#82`)                               |
| **Bắt buộc**       | Đóng gói `docker compose up` & triển khai Cloud (Vercel + Render)                                                    | Local Docker Compose **PASS**; cấu hình & tài liệu Cloud đã merge (`#54`, `#80`), **đang chờ redeploy khắc phục `REL-01`/`REL-02`**             |
| **Mở rộng (hoãn)** | WebSocket đồng bộ ghế thời gian thực, cổng thanh toán thật, trợ lý ảo LLM, đăng nhập Google, xuất Excel, quét camera | Hoãn ngoài phạm vi Sprint 3 để đảm bảo chất lượng yêu cầu bắt buộc                                                                              |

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
  - Local: `docker compose up --build -d --wait` chạy **6 container dịch vụ** (`postgres`, `mailpit`, `api`, `payment`, `notification`, `web`) + **3 init job** migration/seed (`api-db-init`, `payment-db-init`, `notification-db-init`), đã nghiệm thu **PASS** tại [`docs/release-acceptance.md`](./release-acceptance.md).
  - Cloud (chi tiết tại [`docs/deployment-cloud-architecture.md`](./deployment-cloud-architecture.md), đã merge qua PR `#54` và `#80`): **Vercel** (SPA tĩnh + rewrite same-site proxy `/api/*`, `/share/*` giúp giữ `AUTH_COOKIE_SAME_SITE=strict`) + **Render** (3 Docker Web Services tại region `singapore` + Managed PostgreSQL 17) + **Mailtrap Email Testing Sandbox HTTPS API (cổng 443, Inbox `5117096`)** do Render gói miễn phí chặn SMTP outbound. _(Lưu ý: tại biên bản `docs/release-acceptance.md` ngày 27/12, Cloud đang bị chặn bởi `REL-01` Render `502 / no-deploy` và `REL-02` Vercel `TEAM_ACCESS_REQUIRED`, cần redeploy trên commit đóng băng rồi tái kiểm `S3-34`.)_

### 2.3. Ranh giới CSR vs SSR & So sánh đo đạc

Tham chiếu thiết kế đầy đủ tại [`docs/csr-vs-ssr-boundary.md`](./csr-vs-ssr-boundary.md):

| Tiêu chí                                            | CSR (`apps/web` — React 19 SPA)                                                                                                                             | SSR (`services/api` — Express 5)                                                                                                                                                                                |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phạm vi route**                                   | Toàn bộ ứng dụng nghiệp vụ (`/`, `/movies`, `/showtimes`, `/policies`, `/booking/*`, `/tickets/lookup`, `/account/*`, `/staff/*`, `/manager/*`, `/admin/*`) | **Chỉ 2 route chia sẻ:** `GET /share/movies/:idOrSlug` và `GET /share/showtimes/:showtimeId`                                                                                                                    |
| **Cơ chế render**                                   | Client tải bundle tĩnh (Vite + React Router 8 `createBrowserRouter`) rồi gọi JSON API                                                                       | Server render HTML5 đầy đủ kèm thẻ Open Graph (`og:title`, `og:description`, `og:image`, `og:url`) và CTA trỏ về SPA                                                                                            |
| **Bảo mật & Cache**                                 | `accessToken` thuần trong RAM (`in-memory`); `lazy` split bundle                                                                                            | Escape toàn bộ dữ liệu động (`escapeHtml`), kiểm tra giao thức URL (`sanitizeHttpUrl`), CSP `script-src 'none'`, `X-Content-Type-Options: nosniff`; `Cache-Control: public, max-age=60` khi có `API_PUBLIC_URL` |
| **TTFB / FCP / Kích thước HTML đo được**            | `[CHỜ ĐỒNG ĐỘI — S3-32 — Vân]`                                                                                                                              | `[CHỜ ĐỒNG ĐỘI — S3-32 — Vân]`                                                                                                                                                                                  |
| **Tối ưu bot mạng xã hội (Facebook/Zalo/Telegram)** | Không đọc được meta động nếu crawler không chạy JS                                                                                                          | Đọc trực tiếp thẻ OG ngay trong HTML phản hồi đầu tiên                                                                                                                                                          |

> **`[CHỜ ĐỒNG ĐỘI — S3-32 — Vân]`:** `docs/csr-vs-ssr-boundary.md` hiện chưa có số liệu đo đạc thực tế. Cần bổ sung bảng so sánh CSR vs SSR **trên cùng 1 phim và cùng điều kiện mạng** (kích thước HTML đầu, TTFB, FCP, dung lượng JS/CSS tải lần đầu, phương pháp đo Chrome DevTools/`curl`).

---

## 3. Thiết kế API & Thiết kế Cơ sở dữ liệu

### 3.1. Quy ước RESTful API & Tự động hóa OpenAPI 3.1

- **Single source of truth:** Toàn bộ schema kiểm chứng đầu vào/đầu ra viết bằng **Zod 4** trong `@ctbs/shared` (`packages/shared/src/schemas/`), đăng ký qua `@asteasolutions/zod-to-openapi` để tự sinh `packages/shared/openapi.json` và `services/api/openapi.yaml` (`npm run generate:openapi`).
- **Kiểm tra lệch hợp đồng tự động:** CI chạy `npm run generate:openapi && git diff --exit-code packages/shared/openapi.json services/api/openapi.yaml && npm run lint:openapi` (Redocly CLI kiểm tra cả 4 đặc tả trong `redocly.yaml` — **0 lỗi**).
- **Quy ước chung:** Phương thức HTTP chuẩn (`GET`/`POST`/`PATCH`/`PUT`/`DELETE`); mã trạng thái nhất quán (`200`, `201`, `400`, `401`, `403`, `404`, `409`, `413`, `422`, `429`, `500`); phân trang bắt buộc với `pageSize <= 100`; cột `sort` kiểm tra theo allowlist; lỗi chuẩn hóa qua `ErrorResponse` không lộ stack trace hay SQL.
- **Tổng hợp số lượng endpoint đã kiểm chứng trong mã nguồn (`origin/main` `2863283`):**

| Dịch vụ                      | Đặc tả OpenAPI                                            | Số lượng                     | Phân bổ theo nhóm / Trạng thái                                                                                                                       |
| ---------------------------- | --------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@ctbs/api` (Core API)       | `packages/shared/openapi.json` (`3.1.0`, version `0.1.0`) | **37 paths / 51 operations** | `System`: 1 · `Auth`: 14 · `Cinemas`: 8 · `Movies`: 7 · `Showtimes`: 10 · `Bookings`: 8 · `Reports`: 2 · `Webhooks`: 1 (**51/51** đã triển khai)     |
| `@ctbs/payment`              | `services/payment/openapi.yaml`                           | **4 paths / 4 operations**   | `GET /health`, `POST /payments/sessions`, `GET /payments/sessions/{paymentId}`, `POST /payments/sessions/{paymentId}/checkout`                       |
| `@ctbs/notification`         | `services/notification/openapi.yaml` (`v0.2.0`)           | **2 paths / 2 operations**   | `GET /health` (`getNotificationHealth`), `POST /api/v1/notifications/send` (`sendNotification`, Ed25519 `EdDSA` scope `notification:send`, PR `#74`) |
| **Tổng OpenAPI (3 dịch vụ)** | 4 file spec (`redocly.yaml`)                              | **43 paths / 57 operations** | **100% đồng bộ mã nguồn**, `npm run lint:openapi` đạt **0 lỗi**                                                                                      |
| Route tiện ích ngoài OpenAPI | Express routes                                            | **4 route**                  | `GET /docs`, `GET /docs/openapi.json`, `GET /share/movies/:idOrSlug`, `GET /share/showtimes/:showtimeId`                                             |

_Tham chiếu đầy đủ đối chiếu từng endpoint, ví dụ payload đã che PII và luồng webhook tại [`docs/api-soa-evidence.md`](./api-soa-evidence.md) (đã merge ở **PR `#74`**)._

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

Tham chiếu sơ đồ ERD chi tiết và định nghĩa cột/ràng buộc tại [`docs/database-erd.md`](./database-erd.md). Kiểm kê trực tiếp từ toàn bộ file Knex migration trên `origin/main` (`2863283`):

| Cơ sở dữ liệu             | Số bảng | Danh sách bảng thực tế                                                                                                                                                                                                                                                                                         | Migrations                                                                           |
| ------------------------- | ------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **`cinema_api`**          |  **19** | `cinemas`, `screens`, `seats`, `users`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`, `genres`, `movies`, `movie_genres`, `pricing_rules`, `holidays`, `concession_items`, `showtimes`, `seat_holds`, `bookings`, `booking_seats`, `booking_concessions`, `processed_webhook_events` | `202612010001` – `202612010006`, **`202612260007`** (`unaccent` + GIN trigram index) |
| **`cinema_payment`**      |   **2** | `payment_transactions`, `webhook_deliveries`                                                                                                                                                                                                                                                                   | `202612010001`, `202612100001`                                                       |
| **`cinema_notification`** |   **1** | `notification_logs`                                                                                                                                                                                                                                                                                            | `202612010001`                                                                       |
| **Tổng cộng**             |  **22** | **Không có khóa ngoại xuyên CSDL** (**70 chỉ mục** trong schema `public` của `cinema_api`)                                                                                                                                                                                                                     | **10 file migration**                                                                |

#### Các quyết định thiết kế CSDL nổi bật

- **Khóa chính UUID (`gen_random_uuid()`):** Tránh lộ quy mô/thứ tự bản ghi và hỗ trợ phòng chống IDOR.
- **Tiền tệ & thời gian:** Lưu giá bằng số nguyên `INTEGER` (VND, không dùng dấu phẩy động) và chụp cứng `unit_price_vnd` tại thời điểm đặt vé (`booking_seats`, `booking_concessions`); mọi mốc thời gian dùng `TIMESTAMPTZ` (lưu UTC, hiển thị `Asia/Ho_Chi_Minh`).
- **Ma trận bảng giá (`pricing_rules`):** Hỗ trợ cấu hình mặc định toàn chuỗi hoặc ghi đè theo cụm rạp, định dạng (`2D`/`3D`/`IMAX`), loại ghế (`standard`/`vip`/`couple`), loại ngày (`weekday`/`weekend`/`holiday`) và khung giờ.
- **Chống double-booking mức CSDL:** `seat_holds` giữ ghế tạm thời atomic với `UNIQUE (showtime_id, seat_id)` + upsert `WHERE expires_at <= NOW()`; `booking_seats` gắn **Partial Unique Index** `uq_booking_seats_active` (`UNIQUE (showtime_id, seat_id) WHERE status IN ('pending_payment', 'confirmed')`).
- **Tìm kiếm tiếng Việt không dấu (migration `202612260007`):** Bật extension `unaccent` + `pg_trgm`, hàm `immutable_unaccent(text)` và chỉ mục `GIN` `idx_movies_title_unaccent_trgm` trên `movies.title`.
- **Bảo vệ tài nguyên & dữ liệu nhạy cảm:** `statement_timeout` (mặc định `5000 ms`), không lưu mật khẩu/token dạng thô (`password_hash`, `token_hash`, `guest_manage_token_hash`).

---

## 4. Kiến trúc Front-end

### 4.1. Công nghệ & Tổ chức Module

- **Stack (`apps/web/package.json` trên `origin/main` `2863283`):** React `^19.3.1`, Vite `^8.4.1`, TypeScript (strict), Tailwind CSS `^4.3.5`, thành phần `shadcn/ui` nội bộ, React Router `^8.5.3` (Data Router), TanStack Query `^5.108.4`, `react-hook-form` `^7.93.0` + `@hookform/resolvers` `^7.0.13` + `zod` `^4.6.7`, `recharts` `^3.11.3`, `qrcode` `^1.5.4`, `lucide-react` `^1.87.0`.
- **Trạng thái tích hợp đã merge trên `main`:**
  - `react-hook-form` + `zodResolver` (qua hook dùng chung `useFormMutation`, `form-errors.ts` và các form vận hành/tra cứu): **Đã merge ở PR `#75`** _(chỉ còn 1 ghi chú `shortcut:` nhỏ ở `form-field.tsx:14` cho `UserFormDialog` từ PR `#69`)_.
  - `recharts` (`ReportCharts.tsx`, lazy-loaded chunk dưới `ReportsPage`): **Đã merge ở PR `#78`**.
  - Thiết kế cây route: [`docs/frontend-route-tree.md`](./frontend-route-tree.md) — `[CHỜ ĐỒNG ĐỘI — S3-32 — Vân]` để cập nhật bổ sung `/policies` và đối chiếu bản build cuối.

### 4.2. Cây Route thực tế (`apps/web/src/routes/router.tsx`)

| Layout / Nhóm               | Đường dẫn                                                                                                  | Quyền / Loader                                              | Trạng thái trên `origin/main` (`2863283`)                                                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `RootLayout` → `MainLayout` | `/` (`HomePage`), `/movies`, `/movies/:movieId`, `/showtimes`, `/tickets/lookup`, `/policies`              | Công khai (`rootAuthLoader` khôi phục phiên in-memory)      | **Đã triển khai đầy đủ** (PR `#71`, `#72`, `#76`)                                                                                            |
| `BookingLayout`             | `/booking/:showtimeId/{seats,combos,checkout,payment}`, `/bookings/result/:bookingCode`                    | Công khai / optional Auth (`BookingProvider`)               | **Đã triển khai** (PR `#92` thêm `sessionStorage` giữ trạng thái F5; còn 1 `shortcut:` gắn lại `bookingShowtimeLoader` ở `router.tsx:43–46`) |
| `AccountLayout`             | `/account/{profile,bookings,bookings/:bookingCode}`                                                        | `requireAuthLoader(['customer','staff','manager','admin'])` | **Đã triển khai đầy đủ**                                                                                                                     |
| Auth Modal Routes           | `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`                              | `guestOnlyLoader` (trừ `verify-email`)                      | Chuyển hướng về modal `?auth=...`                                                                                                            |
| `OpsLayout` · Staff         | `/staff/{check-in,showtimes,showtimes/:showtimeId/attendees}`                                              | `requireAuthLoader(['staff','manager','admin'])`            | **Đã triển khai đầy đủ** (PR `#44`, `#52`, `#91`)                                                                                            |
| `OpsLayout` · Manager       | `/manager/showtimes`, `/manager/bookings`, `/manager/reports`                                              | `requireAuthLoader(['manager','admin'])`                    | **Đã triển khai đầy đủ** (PR `#50`, `#86`, `#78`)                                                                                            |
| `OpsLayout` · Admin         | `/admin/{dashboard,cinemas,cinemas/:cinemaId/rooms,genres,movies,pricing,combos,showtimes,bookings,users}` | `requireAuthLoader(['admin'])`                              | **Đã triển khai đầy đủ — 0 placeholder** (PR `#50`, `#56`, `#57`, `#69`, `#70`, `#78`, `#86`)                                                |
| Trang lỗi                   | `/forbidden` (`403`), `*` (`404`), `RouteErrorPage`                                                        | Công khai                                                   | **Đã triển khai đầy đủ**                                                                                                                     |

### 4.3. Sơ đồ Component chính

- **Layouts:** `RootLayout`, `MainLayout` (Header, MobileNav, Outlet, Footer, hỗ trợ `fullBleed`), `BookingLayout`, `AccountLayout`, `OpsLayout` (menu dùng chung phân biệt phạm vi chuỗi / cụm rạp, chuyển hướng sạch về trang đăng nhập khi logout — PR `#91`).
- **Thành phần dùng chung nổi bật:** `AdminTable` (tìm/lọc/phân trang đồng bộ URL, trạng thái tải/rỗng/lỗi), `AdminEntityFormDialog` (dialog biểu mẫu tái sử dụng cho catalog), `ReportCharts` (Recharts biểu đồ doanh thu/tỷ lệ lấp đầy/heatmap), `SeatMap` (sơ đồ ghế thường/VIP/đôi, quy tắc ghế lẻ), `MovieSearch` (autocomplete tiếng Việt an toàn IME), `AuthModal`.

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

| Loại State                      | Công cụ lưu trữ                                                                         | Ví dụ trong mã nguồn                                                                                        | Lý do                                                                                                 |
| ------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Server State**                | **TanStack Query 5**                                                                    | Danh sách phim, chi tiết suất chiếu, sơ đồ ghế, lịch sử đặt vé, danh sách khán giả, báo cáo                 | Cache, refetch, chống gọi trùng, đồng bộ loading/error.                                               |
| **URL State**                   | **React Router `useSearchParams` / params**                                             | Bộ lọc phim/suất chiếu, `page`/`pageSize`/filter của `AdminTable`, `?auth=...`, `showtimeId`, `bookingCode` | Chia sẻ liên kết được, giữ trạng thái khi F5 hoặc Back/Forward.                                       |
| **Auth State (nhạy cảm)**       | **In-memory store** (`auth-session.ts` + `useSyncExternalStore` + `AuthContext`)        | `accessToken` JWT (15p), `user`, `status`                                                                   | Tuyệt đối không ghi `localStorage`/`sessionStorage`; chống mất token qua XSS.                         |
| **Luồng đặt vé đa bước (Flux)** | **React Context + `useReducer`** (`BookingContext` + `sessionStorage` không chứa token) | `selectedSeats`, `holdId`, `holdExpiresAt`, `selectedCombos`, `guestContact`                                | Giữ trạng thái xuyên suốt 4 route con `/seats → /combos → /checkout → /payment` và khi F5 (PR `#92`). |
| **UI State cục bộ**             | **`useState` / `useRef` / `react-hook-form`**                                           | Trạng thái mở dialog xác nhận, input tìm nhanh, giá trị/lỗi biểu mẫu tạm thời                               | Phạm vi gọn trong component, giảm re-render không cần thiết.                                          |

---

## 5. Mô tả các chức năng chính & Checklist ảnh chụp màn hình

### 5.1. Tóm tắt chức năng theo vai trò

- **Khách vãng lai & Khách hàng:** Khám phá phim đang chiếu/sắp chiếu (cover-flow trang chủ, trailer nhúng, tìm kiếm không dấu), lọc lịch chiếu theo rạp/ngày/định dạng (ẩn suất đã qua), chọn ghế thường/VIP/đôi (tự chặn ghế lẻ & hiển thị đếm ngược giữ ghế), chọn combo, thanh toán giả lập, nhận vé điện tử kèm QR từng ghế qua web/email, xem điều khoản & chính sách (`/policies`), tra cứu & hủy vé theo chính sách (trước 2 giờ, chưa soát).
- **Nhân viên rạp (`staff`):** Chọn suất thuộc cụm rạp được phân quyền, xem danh sách khán giả phân trang và bộ đếm `đã soát / tổng vé hợp lệ`, quét/nhập mã vé nhấn `Enter`, tự trả focus về ô nhập và báo lỗi rõ ràng khi trùng (`409`), sai suất (`422`), sai rạp (`403`).
- **Quản lý rạp (`manager`):** Quản lý suất chiếu (`draft → on_sale → started → completed`), chống trùng giờ phòng chiếu; màn hình báo cáo doanh thu/tỷ lệ lấp đầy Recharts (PR `#78`) và quản lý đặt chỗ cụm rạp (PR `#86`).
- **Quản trị viên (`admin`):** CRUD cụm rạp, phòng chiếu & sơ đồ ghế (thường/VIP/đôi), thể loại, phim, bảng giá, combo bắp nước; quản lý người dùng/phân quyền (PR `#69`); quản lý đặt chỗ toàn chuỗi (PR `#86`); dashboard toàn chuỗi (PR `#78`).

### 5.2. Checklist ảnh chụp màn hình (360 / 768 / 1280 px)

> **`[CHỜ ĐỒNG ĐỘI — S3-32 / S3-24 — Vân / Phong]`:** Thư mục `docs/screenshots/` chưa tồn tại trên `main`. Sau khi hoàn thiện responsive và đóng băng commit cuối, chụp từ bản build cuối và xác nhận `scrollWidth <= viewport` cho từng màn hình.

| STT | Màn hình                                                 |   360 px (Mobile)   |   768 px (Tablet)   |  1280 px (Desktop)  | Ghi chú kiểm tra                                        |
| --- | -------------------------------------------------------- | :-----------------: | :-----------------: | :-----------------: | ------------------------------------------------------- |
| 1   | Trang chủ (`/`) & Tìm kiếm phim                          | `[CHỜ S3-24/S3-32]` | `[CHỜ S3-24/S3-32]` | `[CHỜ S3-29/S3-32]` | Poster cố định tỉ lệ, không nhảy bố cục (CLS)           |
| 2   | Chi tiết phim & Lịch chiếu (`/movies/:id`, `/showtimes`) | `[CHỜ S3-24/S3-32]` | `[CHỜ S3-24/S3-32]` | `[CHỜ S3-24/S3-32]` | Dải ngày cuộn trong vùng riêng, không tràn ngang        |
| 3   | Chọn ghế (`SeatMap`), Combo, Checkout & Thanh toán       |    `[CHỜ S3-32]`    |    `[CHỜ S3-32]`    |    `[CHỜ S3-32]`    | Ghế thường/VIP/đôi, đếm ngược, lỗi form cạnh trường     |
| 4   | Kết quả đặt vé QR & Chi tiết vé tài khoản                | `[CHỜ S3-24/S3-32]` | `[CHỜ S3-24/S3-32]` | `[CHỜ S3-24/S3-32]` | QR thật từng ghế, giờ `Asia/Ho_Chi_Minh`, 1 cột khi hẹp |
| 5   | Tra cứu & Hủy vé khách vãng lai (`/tickets/lookup`)      | `[CHỜ S3-24/S3-32]` | `[CHỜ S3-24/S3-32]` | `[CHỜ S3-24/S3-32]` | Che PII khi thiếu token quản lý                         |
| 6   | Email vé điện tử QR (Mailpit / Mailtrap)                 | `[CHỜ S3-34/S3-35]` |          —          | `[CHỜ S3-34/S3-35]` | Giờ VN, mã `CNM-`, số QR khớp số ghế                    |
| 7   | Staff Soát vé (`/staff/check-in`)                        |   N/A (Ops ≥ 768)   |    `[CHỜ S3-32]`    |    `[CHỜ S3-32]`    | Thao tác bàn phím, chỉ cuộn trong `AdminTable`          |
| 8   | Manager Suất chiếu, Đặt chỗ & Báo cáo Recharts           |   N/A (Ops ≥ 768)   |    `[CHỜ S3-32]`    |    `[CHỜ S3-32]`    | Nhãn biểu đồ rõ ở 768 px, khóa rạp của Manager          |
| 9   | Admin Rạp/Phòng/Sơ đồ, Phim/Giá, Người dùng              |   N/A (Ops ≥ 768)   |    `[CHỜ S3-32]`    |    `[CHỜ S3-32]`    | Xác nhận trước thao tác không hoàn tác                  |

---

## 6. Bảo mật, Kiểm thử & Hiệu năng

### 6.1. Bảo mật — 9 nhóm theo Mục 3.1

> **Nguồn kiểm chứng:** Ma trận tổng hợp 9 nhóm tại [`docs/security-testing-matrix.md`](./security-testing-matrix.md) (PR `#89`, Tuấn `TV4`, đo tại `0923ed4`) và bằng chứng chi tiết Nhóm 3, 6, 8 tại [`docs/security-evidence-tv1.md`](./security-evidence-tv1.md) (PR `#84`, Trường `TV1`), cộng cập nhật các PR bảo mật/CI đã merge sau đó (`#82`, `#83`, `#81`, `#72`, `#91`, `#92`).

| #   | Nhóm bảo mật                           | Chủ bằng chứng                 | Biện pháp trong mã nguồn                                                                                                                                                                                                       | Kết quả kiểm thử                                                                                                                          |
| --- | -------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Xác thực bằng JWT                      | Tuấn (`TV4`)                   | `jose`, whitelist `HS256`, `JWT_SECRET >= 32 byte`, hạn ≤ `900s` (15p), kiểm tra `iss`/`aud`/`exp`, lưu in-memory                                                                                                              | **Đạt** (Unit/Route/SPA: `auth-jwt` 17/17, `auth-middlewares` 14/14, `auth-token-store` 8/8); chờ tái kiểm Cloud `S3-34`                  |
| 2   | Refresh token                          | Tuấn (`TV4`)                   | Token ngẫu nhiên băm SHA-256 trong `refresh_tokens`, cookie `HttpOnly`/`Secure`/`SameSite`/`Path`, rotation + reuse detection theo `family_id`, khóa `FOR UPDATE` chống race, thu hồi khi logout/đổi MK/khóa TK                | **Đạt** (Local & PG17 `auth.db.test.ts` 2/2, `admin-users.db.test.ts`); chờ tái kiểm F5 Cloud `S3-34`                                     |
| 3   | Phân quyền & Chống IDOR                | **Trường (`TV1`)**             | `authorize`, `scopeToCinema` trên mọi endpoint bảo vệ, kiểm tra sở hữu vé/đơn trả `404`, tra cứu công khai che PII không lộ QR; **Quyết định A4 đã merge tại PR `#83` (`84f5255`)**                                            | **Đạt** (Unit/Route/PG17 DB: `ticket-check-in` 8/8 + 7/7, `bookings-webhook`, `admin-users`, `reports`)                                   |
| 4   | Injection & XSS                        | Tuấn (`TV4`)                   | Knex parameterized queries, allowlist `sort`, Zod 4 validation, React auto-escape (`0` `dangerouslySetInnerHTML`), `escapeHtml` + `sanitizeHttpUrl` trong SSR `/share/*` và template email                                     | **Đạt** (`sql-search-helpers` 8/8, `public-catalog.db` 6/6, `ssr-share` 16/16 + 6/6 DB); chờ tái kiểm Cloud                               |
| 5   | CSRF & CORS                            | Vân (`TV2`)                    | API dùng header `Authorization`; `/auth/refresh` & `/auth/logout` kiểm tra `Origin` (`verifyCookieOrigin` → `403`); CORS allowlist không dùng `*` kèm `credentials`; Cloud Option A `SameSite=Strict`                          | **Đạt phần Backend/Payment & Cloud Preview** · `[CHỜ S3-32 — Vân chốt biên bản SPA/CSRF-CORS cuối]`                                       |
| 6   | Chống DoS & Giới hạn tài nguyên        | **Trường (`TV1`)**             | Global + per-route `express-rate-limit` (login, forgot-password, lookup, seat-holds, check-in → `429`), giới hạn body (`413`), `pageSize <= 100`, PG `statement_timeout = 5000ms`, timeout HTTP S2S, trần `MAX_HOLD_SEATS = 8` | **Đạt phần Unit/Route/DB** _(Chưa chạy `autocannon` `[mở rộng]` & `statement_timeout` trực tiếp trên Render)_                             |
| 7   | Bảo mật server-to-server               | Cường (`TV5`)                  | So sánh 3 kỹ thuật ở bảng dưới (`X-API-Key` timing-safe, `HMAC-SHA256` webhook + timestamp + event ID, `Ed25519` JWT `aud`/`scope`/`exp <= 60s`)                                                                               | **Đạt** (Local: `payment` 8/8 file gồm `hmac` 30/30, `replay-store` 9/9; `notification` `service-auth` 34/34); chờ tái kiểm Cloud `S3-34` |
| 8   | Dữ liệu server → client & HTTP headers | Trường (`TV1`) / Phong (`TV3`) | DTO chỉ trả trường cho phép (không `password_hash`/`token_hash`), che PII, error handler ẩn stack/SQL, `helmet` (CSP, HSTS, `nosniff`), HTTPS, `Cache-Control: no-store` cho dữ liệu cá nhân                                   | **Đạt phần Unit/Route** · `[CHỜ S3-34 chụp curl -sI HTTPS/HSTS từ Vercel/Render trên bản đóng băng]`                                      |
| 9   | Bí mật cấu hình & Thư viện             | Cường (`TV5`)                  | Kiểm chứng env fail-fast khi khởi động, `0` commit chứa `.env`, Pino log redaction + CI artifact redaction (PR `#81`), `npm audit --audit-level=high --include=dev` (`0` high/critical), `0` secret trong `apps/web/dist`      | **Đạt kiểm tra cục bộ & CI** (9/9 DB test & 6 spec E2E đã lên `main`; còn `1 low` dev-only `minimatch`)                                   |

> **Quyết định A4 — ĐÃ CHỐT & ĐÃ MERGE (Phương án 1: siết chặt, PR `#83` · `84f5255`):** Theo `docs/web-project-short.md` §2.1, `staff` chỉ soát vé và xem danh sách khán giả theo suất (`GET /api/v1/showtimes/:showtimeId/attendees`), trong khi `manager`/`admin` xem đặt chỗ toàn rạp. Trên `main`, `listBookings` và `getBookingByCode` giới hạn `staff` chỉ xem đơn của chính mình (`user_id = actorUserId`, trả `404 BOOKING_NOT_FOUND` với đơn người khác), `cancelBooking` từ chối `staff` (`403 AUTH_FORBIDDEN_ROLE`), giữ nguyên `manager` theo `cinema_id`, `admin` toàn hệ thống, và giữ nguyên 100% `/attendees` & `/tickets/check-in`. _(Cải tiến tùy chọn về sau: cân nhắc che `customerEmail`, `customerPhone`, `ticketQrCode` trong `/attendees`.)_

#### So sánh 3 kỹ thuật xác thực Server-to-Server đang sử dụng

| Hướng giao tiếp             | Kỹ thuật                                   | Cơ chế chống giả mạo / phát lại                                                                                  | Phạm vi                                         |
| --------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `api` → `payment`           | **`X-API-Key`** (`crypto.timingSafeEqual`) | Khóa riêng biệt theo môi trường + `Idempotency-Key` chống tạo phiên trùng                                        | Giao tiếp tin cậy nội bộ 1-1                    |
| `payment` → `api` (webhook) | **`HMAC-SHA256`** trên raw body            | Chữ ký + `timestamp` (cửa sổ 5 phút) + bảng `processed_webhook_events` chống phát lại                            | Callback bất đồng bộ, xác minh toàn vẹn payload |
| `api` → `notification`      | **`Ed25519` JWT** bất đối xứng             | Khóa riêng tại `api`, khóa công khai tại `notification`, kiểm tra `aud`, `scope: notification:send`, hạn ≤ `60s` | Phân quyền chi tiết, không cần chia sẻ khóa ký  |

### 6.2. Kiểm thử tự động (Mục 3.2)

#### Kiểm kê thực tế tệp kiểm thử trên `origin/main` (`2863283`)

| Workspace / Thành phần  | Công cụ                        | Số tệp kiểm thử | Ghi chú                                                                                                                        |
| ----------------------- | ------------------------------ | --------------: | ------------------------------------------------------------------------------------------------------------------------------ |
| `apps/web`              | Vitest + React Testing Library |          **34** | Tăng từ 24 → 34 sau `#69`, `#71`, `#72`, `#75`, `#78`, `#86`, `#91`, `#92` (forms RHF, Reports, Users, Bookings, Lookup, Auth) |
| `packages/shared`       | Vitest                         |           **5** | Zod schemas, contracts nội bộ, kiểm tra sinh OpenAPI                                                                           |
| `services/api`          | Vitest + Supertest             |          **32** | Gồm **23** unit/route test + **9** file `*.db.test.ts` chạy với PostgreSQL 17 thật                                             |
| `services/payment`      | Vitest + Supertest             |           **8** | `api-key`, `hmac`, `replay-store`, `webhook-dispatcher`, `payment-flow`, `db-config`                                           |
| `services/notification` | Vitest + Supertest             |           **6** | `service-auth` (Ed25519), `qr`, `mail`, `send-notification`, `health`, `db-config`                                             |
| **Tổng cộng (Vitest)**  | —                              |          **85** | Chưa tính 6 file spec E2E Playwright                                                                                           |

> **Khắc phục CI hoàn tất:** PR `#82` (`19c6557`) đã sửa `.github/workflows/ci.yml` để chạy đủ **9/9** `services/api/tests/*.db.test.ts` (`0 skipped`) và giới hạn biến `AUTH_LOGIN_RATE_LIMIT_MAX` chỉ có hiệu lực khi `NODE_ENV=test`. PR `#81` (`629f47c`) bổ sung báo cáo JUnit/HTML và che bí mật log/artifact CI.

#### Trạng thái kiểm thử End-to-End (Playwright trên Docker Compose)

| Luồng                         | Tệp spec                        | Chủ trì          | Trạng thái trên `origin/main` (`2863283`)                                                                    |
| ----------------------------- | ------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------ |
| L1 · Thiết lập hệ thống       | `e2e/admin-setup.spec.ts`       | Tuấn (`S3-25`)   | **Đã merge trên `main`** (PR `#87`)                                                                          |
| L2 · Đăng ký & xác thực email | `e2e/auth-registration.spec.ts` | Cường (`S3-05`)  | **Đã merge trên `main`** (PR `#48`) — PASS CI `52065718955` & Compose local (`4.3s`)                         |
| L3 · Đặt vé thành viên        | `e2e/customer.spec.ts`          | Cường (`S3-21`)  | **Đã merge trên `main`** (PR `#79`) — PASS CI `52065718955` & Compose local (2 tests: `2.9s`, `2.0s`)        |
| L4 · Đặt vé khách vãng lai    | `e2e/guest.spec.ts`             | Cường (`S3-21`)  | **Đã merge trên `main`** (PR `#79`) — PASS CI `52065718955` & Compose local (3 tests: `2.4s`/`984ms`/`1.3s`) |
| L5 · Vận hành suất chiếu      | `e2e/operations.spec.ts`        | Trường (`S3-22`) | **Đã merge trên `main`** (PR `#77`)                                                                          |
| Tìm kiếm phim tiếng Việt      | `e2e/movie-search.spec.ts`      | Cường            | **Đã merge trên `main`** (PR `#73`) — PASS CI `52065718955` & Compose local (`3.4s`)                         |

#### Chỉ số độ bao phủ & kết quả CI đã kiểm chứng

- **Vitest & Độ bao phủ `services/api/src` (`v8`, `docs/security-testing-matrix.md` §3.2 tại `0923ed4`, Node `v22.22.1`, PG `17.12`, yêu cầu `Lines >= 60%`):**
  - **Không DB (CI baseline):** `72 passed | 9 skipped (81)` files, `744 passed | 45 skipped (789)` tests → Statements **`81.13%`**, Branches **`73.09%`**, Functions **`86.38%`**, Lines **`81.08%`**.
  - **Đủ PG17 (`9/9` DB suites — `45/45` DB tests pass):** `81/81` files, **`789/789` tests (`0 skipped`, `0 failed`)** → Statements **`88.89%`**, Branches **`81.01%`**, Functions **`96.18%`**, Lines **`88.86%`** (`src/routes` `96.93%`, `src/db` `100%`, `src/ssr` `94.81%`).
  - _Lưu ý:_ Cần chụp lại số ca & coverage cuối từ CI trên commit đóng băng (hiện đã lên **85** file Vitest và đủ **6** spec E2E).
- **CI `Pull Request CI` (`docs/release-ci-results.md`, Run `52065718955` tại `629f47c`):** **9/9 jobs PASS** (`Format`, `Typecheck`, `ESLint`, `Build`, `Vitest` + artifact `api-coverage`, `OpenAPI lint`, `Security audit`, `API Integration 9/9 PG17`, `E2E Docker Compose`).
- **Kết quả `npm audit --audit-level=high --include=dev`:** exit `0`, **`0` critical / `0` high / `0` moderate**, **`1` low** (`minimatch 11.0.6 - 11.0.9`, `GHSA-3924-r96c-gp9w`, chỉ trong `devDependencies`).
- **Quét bí mật `apps/web/dist` (9 mẫu) & lịch sử Git:** **`0` matches (`NO_SECRET_MATCHES`)**; `0` `zod-to-openapi`/`OpenAPIRegistry` trong bundle client; `0` commit từng chứa tệp `.env` bí mật.

### 6.3. Hiệu năng (Mục 3.3)

**Các tối ưu đã triển khai trong mã nguồn:**

- **CSDL:** **70 chỉ mục** trong `cinema_api` (khóa ngoại/lọc/sắp xếp, partial unique index `uq_booking_seats_active`, chỉ mục GIN `idx_movies_title_unaccent_trgm`), connection pool Knex (`DB_POOL_MIN=2`, `DB_POOL_MAX=10`, `acquireConnectionTimeout=5000ms`), `DB_STATEMENT_TIMEOUT_MS=5000ms`, `pageSize <= 100`, tải theo lô (`loadShowtimeMetadataBatched` ở `S3-16`), CTE tách doanh thu vé & combo để không nhân đôi khi join báo cáo.
- **API & Front-end:** Express `compression()` (`gzip >= 1 KB`, nén `/bookings` `33.8 KB → 5.1 KB` ~84.8%, `/seats` `22.0 KB → 3.5 KB` ~84.2%); tách code theo route bằng `lazy` của React Router 8, cache & deduplicate request bằng TanStack Query 5, `loading="lazy"` cho poster, tách chunk `recharts` riêng trong PR `#78`.

**Kết quả đo API & `EXPLAIN (ANALYZE, BUFFERS)` (`docs/performance.md` — PR `#88`, `S3-30`, commit `0923ed4`, 1 warm-up + 10 lần tuần tự trên loopback `127.0.0.1:13000` với `gzip` — 13/13 kịch bản PASS, 0 N+1 trên mọi luồng `GET`):**

| Chỉ số                                                                                          | Ngưỡng mục tiêu  | Kết quả đã kiểm chứng (`docs/performance.md` / `security-testing-matrix.md`)                                                                                                                                                                                                                                                                                           | Trạng thái                       |
| ----------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| API danh sách (`showtimes`, `movies`, `bookings`, `attendees`, `reports` — 12 kịch bản, 10 lần) | `< 200 ms`       | Median **`2.26–5.93 ms`**, Max **`3.50–8.12 ms`** (1–5 SQL/request, **0 N+1**)                                                                                                                                                                                                                                                                                         | **ĐẠT** (`S3-30`, PR `#88`)      |
| API trạng thái ghế (`GET /showtimes/:id/seats`, 96 ghế, 10 lần)                                 | `< 100 ms`       | Median **`5.07 ms`**, P95 **`7.00 ms`**, Max **`7.53 ms`** (4 SQL)                                                                                                                                                                                                                                                                                                     | **ĐẠT** (`S3-30`, PR `#88`)      |
| `EXPLAIN (ANALYZE, BUFFERS)` (lịch chiếu, ghế, doanh thu, lấp đầy, tìm phim không dấu)          | Đính kèm báo cáo | Đã đính kèm tại [`docs/performance.md`](./performance.md): `showtimes` `0.079–0.366 ms` (`idx_showtimes_cinema_search`), `seats` `0.161–0.291 ms` (`uq_seats_screen_grid`, `idx_seat_holds_showtime_expires`, `uq_booking_seats_active`), `revenue` `0.269–0.457 ms`, `occupancy` `0.444–1.223 ms`, `autocomplete` `0.235–0.833 ms` (`idx_movies_title_unaccent_trgm`) | **ĐẠT** (`S3-30`, PR `#88`)      |
| Bundle JS + CSS tải lần đầu (gzip)                                                              | `<= 250 KB`      | **`177.40 KB`** gzip l9 (`611.54 KB` raw) tại `0923ed4` _(cần đo lại sau `#75`/`#78`/`#86`)_                                                                                                                                                                                                                                                                           | `[CHỜ chốt từ bản build cuối]`   |
| Lighthouse Performance (desktop, 3 lần) & CLS                                                   | `>= 80`          | Tham chiếu đầu Sprint 3 (`e1db953`): `78/100`, `CLS 0.58`                                                                                                                                                                                                                                                                                                              | `[CHỜ ĐỒNG ĐỘI — S3-29 — Phong]` |

---

## 7. Quy trình làm việc, Thống kê Git/PR, Khó khăn & Sản phẩm nộp Mốc 4

### 7.1. Quy trình làm việc & CI/CD

- **Quản lý mã nguồn:** Monorepo npm workspaces, cấm push trực tiếp lên `main`, mỗi task trên một nhánh riêng theo [`CONTRIBUTING.md`](../CONTRIBUTING.md), **Conventional Commits** kèm mã task (`[SCRUM-*]`, `[S3-*]`).
- **Cặp review chéo:** `TV1 (Trường) ↔ TV4 (Tuấn) / TV5 (Cường)`; `TV2 (Vân) ↔ TV3 (Phong)`. PR đổi hợp đồng API cần review từ cả FE và BE.
- **GitHub Actions (`Pull Request CI`):** 7 kiểm tra song song (`format:check`, `typecheck`, `lint`, `build`, `test` kèm coverage API ≥ 60%, `generate:openapi` + `git diff --exit-code` + `lint:openapi`, `npm audit --audit-level=high`), cộng job `api-integration` (**9/9** DB test trên PostgreSQL 17) và job `e2e` (Docker Compose + Playwright).
- **Deploy SPA tự động:** Workflow `.github/workflows/deploy-vercel.yml` (External CI/CD) thay cho Git auto-deploy của Vercel (PR `#63`) để tránh lỗi `Deployment was blocked` trên tài khoản thành viên.

### 7.2. Thống kê đóng góp Git & PR thực tế của 5 thành viên

> **Nguồn số liệu:** Commit từ `origin/main` tại `2863283` (`30/11/2026` – `28/12/2026`); thống kê Pull Request & Issue từ **GitHub API** tính đến `28/12/2026 11:05 UTC+7`.
> **Tổng toàn kho mã nguồn:** **`385` commits** trên `origin/main` (**`271` non-merge**, **`114` merge**); **`87` Pull Requests** (**`79` đã merge**, **`3` đang mở**: `#85`, `#94`, `#96`; **`5` đã đóng chưa merge**); **`2` Issue đang mở** (`#93`, `#95` — các Issue `#65`, `#66`, `#68` đã đóng).
> **Ánh xạ tên tác giả Git đã kiểm chứng (ẩn email cá nhân để đảm bảo an toàn PII khi xuất PDF):**
>
> - Trường (`MoTruong`): `MoTruong` + `Phạm Minh Trường`
> - Phong (`doantanphong-hcmus`): `Doan Tan Phong` + `Phong Đoàn`
> - Vân (`VaninBuuKun`): `Nguyen Van` + `KidBuu`
> - Cường (`cuongvo2607`): `Vo Ngoc Cuong` + `Võ Ngọc Cường`
> - Tuấn (`NVTCDr`): `tuancdr` + `NVTCDr`

| Thành viên                             | Vai trò chính                                                                     | Commit non-merge (S1 / S2 / S3) | Tổng non-merge | Tổng commit (gồm merge) | PR (Tổng / Merged / Open / Closed) | PR đang mở          |
| -------------------------------------- | --------------------------------------------------------------------------------- | :-----------------------------: | -------------: | ----------------------: | :--------------------------------: | ------------------- |
| **Trường** (`MoTruong` · TV1)          | Lead, API booking/check-in/ops, OpenAPI, A4 RBAC, L5, PDF                         |          12 / 22 / 30           |         **64** |                 **113** |        **24 / 20 / 3 / 1**         | `#85`, `#94`, `#96` |
| **Phong** (`doantanphong-hcmus` · TV3) | FE UI/UX, `AdminTable`, Staff check-in, rạp/phòng/sơ đồ, RHF, Recharts, video     |           6 / 29 / 26           |         **61** |                  **76** |        **16 / 15 / 0 / 1**         | —                   |
| **Vân** (`VaninBuuKun` · TV2)          | FE Router, booking flow, SSR, catalog/showtimes/bookings ops, lookup, FE evidence |           8 / 34 / 17           |         **59** |                  **81** |        **15 / 15 / 0 / 0**         | —                   |
| **Cường** (`cuongvo2607` · TV5)        | Docker, CI/CD, Payment, Notification, Compose+Playwright L2/L3/L4, Cloud, Release |          20 / 12 / 18           |         **50** |                  **69** |        **16 / 16 / 0 / 0**         | —                   |
| **Tuấn** (`NVTCDr` · TV4)              | ERD, DB migrations/seed, Auth/RBAC, Admin Users API+UI, Reports API, L1, Perf/Sec |          14 / 11 / 12           |         **37** |                  **46** |        **16 / 13 / 0 / 3**         | —                   |
| **Tổng cộng**                          | —                                                                                 |       **60 / 108 / 103**        |        **271** |                 **385** |        **87 / 79 / 3 / 5**         | **3 PR mở**         |

_Ghi chú: Sprint 1: `≤ 07/12/2026`, Sprint 2: `08–20/12/2026`, Sprint 3: `≥ 21/12/2026`. Các PR mở `#94` (trì hoãn tạo đơn đến bước xác nhận thanh toán — Issue `#93`) và `#96` (tự động hết hạn đơn `pending_payment` quá hạn — Issue `#95`) là cải tiến hậu nghiệm thu; số liệu cuối cùng sẽ được đối chiếu lại lần cuối ngay trước khi xuất PDF._

### 7.3. Tiến độ Backlog Sprint 3 (`S3-01` – `S3-36`)

Đối chiếu `tasks/todo.md` với `origin/main` (`2863283`):

- **Đã merge vào `main` (29 task + các PR sửa lỗi/cải tiến):**
  - Đợt 1 (`≤ 26/12`): `S3-01` (`#45`), `S3-02` (`#44`), `S3-03` (`#46`), `S3-04` (`#47`), `S3-05` (`#48`), `S3-06` (`#51`), `S3-07` (`#50`), `S3-08` (`#52`), `S3-09` (`#49`), `S3-10` (`#54`), `S3-11` (`#53`), `S3-12` (`#58`), `S3-13` (`#56`/`#57`), `S3-14` (`#62`), `S3-15` (`#61`), `S3-16` (`#59`), `S3-17` (`#70`), cùng `#43`, `#63`, `#73`.
  - Đợt 2 (`27–28/12`): `S3-18` (`#78`), `S3-19` (`#69`), `S3-20` (`#72`), `S3-21` (`#79`), `S3-22` (`#77`, `#82`), `S3-25` (`#87`), `S3-26` (`#80`), `S3-27` (`#74`), `S3-28` (`#86`), `S3-30` (`#88`), `S3-31` (`#81`), `S3-33` (`#83`, `#84`, `#89`), cộng `#71` (`/policies` & UX), `#75` (`react-hook-form` + `zod`), `#76` (đóng `#65`), `#90` (biên bản nghiệm thu local/CI & kịch bản demo `S3-34`/`S3-35`), `#91` (đóng `#68`), `#92` (đóng `#66`).
- **Đang hoàn thiện / chờ tái kiểm trước đóng băng cuối (7 hạng mục):**
  - `S3-23` / cải tiến luồng hủy & hết hạn thanh toán: PR `#94` (Issue `#93`) và PR `#96` (Issue `#95`) đang mở chờ review/merge.
  - `S3-24` (Phong): ảnh chụp responsive `360 / 768 / 1280 px` (`docs/screenshots/`).
  - `S3-29` (Phong): tối ưu CLS trang chủ & đo 3 lần Lighthouse Desktop bản cuối.
  - `S3-32` (Vân): số đo so sánh CSR vs SSR (`docs/csr-vs-ssr-boundary.md`), cập nhật `docs/frontend-route-tree.md`, xác nhận cuối CSRF/CORS & WCAG AA.
  - `S3-34` (Cường/Trường): tái nghiệm thu Cloud sau khi khắc phục `REL-01` (Render `502 / no-deploy`) và `REL-02` (Vercel `TEAM_ACCESS_REQUIRED`).
  - `S3-35` (Phong): quay video demo ≤ 15 phút theo kịch bản 14 phút tại `docs/demo-preparation.md`.
  - `S3-36` (Trường): hoàn thiện & xuất PDF từ bản nháp này (PR `#85`).

### 7.4. Khó khăn gặp phải & Bài học kinh nghiệm

1. **Giới hạn Vercel Hobby trên repo private:** Git auto-deploy của Vercel chặn PR của thành viên ngoài team Hobby (`TEAM_ACCESS_REQUIRED`) → Khắc phục bằng tắt auto-deploy và dùng External CI/CD (`#63`); khi merge đóng băng vẫn cần chủ team (`@MoTruong`) kích hoạt deploy Production (`REL-02`).
2. **Render gói miễn phí chặn SMTP outbound & trạng thái `no-deploy`:** Không gửi được SMTP trực tiếp từ `ctbs-notification` → Chuyển sang **Mailtrap Email Testing Sandbox HTTPS API (cổng 443)** ở PR `#54`; đồng thời cần chủ động kích hoạt/kiểm tra redeploy cả 3 dịch vụ Render (`REL-01`) trước khi nghiệm thu Cloud.
3. **Cookie `SameSite=Strict` giữa 2 miền (`*.vercel.app` vs `*.onrender.com`):** Trình duyệt Incognito/ITP chặn refresh cookie cross-site → Dùng **Vercel Same-Site Proxy** rewrite `/api/*` và `/share/*` về Render API để giữ `AUTH_COOKIE_SAME_SITE=strict`.
4. **Lệch cấu hình CI & bỏ sót kiểm thử:** Job `api-integration` ban đầu chỉ chạy 5/9 file `*.db.test.ts` → Khắc phục ở PR `#82` để chạy đủ **9/9** (`0 skipped`) và thêm `AUTH_LOGIN_RATE_LIMIT_MAX` chỉ hiệu lực ở `NODE_ENV=test` cho bộ Playwright E2E.
5. **Xung đột song song giữa các nhánh E2E và PR cũ tụt xa `main`:** `#77` và `#79` từng trùng tên fixture `e2e/fixtures/booking.ts` (giải quyết bằng tách `operations-booking.ts`) → Bài học: tách fixture theo luồng từ đầu và rebase hàng ngày.
6. **Quyền tra cứu nội bộ (`staff` trên `GET /api/v1/bookings` — Quyết định A4 đã merge ở PR `#83`):** Siết chặt RBAC theo nguyên tắc đặc quyền tối thiểu (_least privilege_), chỉ cho `staff` xem đơn của chính mình và soát vé qua `/attendees` + `/tickets/check-in`.
7. **Tính bền vững trạng thái đặt vé & đồng bộ giao diện:** Xử lý F5 mất trạng thái thanh toán (PR `#92`, đóng `#66`), treo đăng xuất tại `OpsLayout` (PR `#91`, đóng `#68`) và cải tiến trì hoãn tạo đơn / tự nhả ghế quá hạn (PR `#94`, `#96`).

### 7.5. Danh sách sản phẩm nộp Mốc 4

| Sản phẩm                                  | Đường dẫn / Trạng thái                                                                                                                                                | Ghi chú kiểm tra trước khi nộp                                    |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Kho mã nguồn (GitHub)                     | `https://github.com/MoTruong/cinema-ticket-booking-system`                                                                                                            | Kiểm tra đã cấp quyền đọc cho giảng viên                          |
| Web SPA (Vercel)                          | `https://cinema-ticket-booking-system-woad.vercel.app/`                                                                                                               | `[CHỜ KHẮC PHỤC REL-02 & XÁC NHẬN S3-34]` trên commit đóng băng   |
| Core API & Swagger UI (Render)            | `https://ctbs-api-wqis.onrender.com/docs/`                                                                                                                            | `[CHỜ KHẮC PHỤC REL-01 & XÁC NHẬN S3-34]` (`GET /health` → `200`) |
| Payment Service (Render)                  | `https://ctbs-payment-wqis.onrender.com/health`                                                                                                                       | `[CHỜ KHẮC PHỤC REL-01 & XÁC NHẬN S3-34]`                         |
| Notification Service (Render)             | `https://ctbs-notification-wqis.onrender.com/health`                                                                                                                  | `[CHỜ KHẮC PHỤC REL-01 & XÁC NHẬN S3-34]`                         |
| Tài khoản demo 5 vai trò                  | Liệt kê email mẫu trong [`docs/demo-preparation.md`](./demo-preparation.md) & [`README.md`](../README.md) (**không** ghi mật khẩu vào PDF công khai)                  | Kiểm tra đăng nhập đủ 4 vai trò có tài khoản + `guest`            |
| Báo cáo PDF cuối cùng                     | Xuất từ bản hoàn thiện của tài liệu này (`docs/final-report-draft.md`)                                                                                                | `[CHỜ S3-36]` sau khi điền nốt các thẻ `[CHỜ ĐỒNG ĐỘI]`           |
| Video demo (≤ 15 phút, trình bày 5 luồng) | `[CHỜ ĐỒNG ĐỘI — S3-35 — Phong]` (kịch bản 14 phút đã có ở `docs/demo-preparation.md`)                                                                                | Không lộ `.env`/secret/PII thật                                   |
| Báo cáo coverage & bằng chứng CI          | [`docs/release-ci-results.md`](./release-ci-results.md), [`docs/security-testing-matrix.md`](./security-testing-matrix.md), [`docs/performance.md`](./performance.md) | Cập nhật lần cuối theo commit đóng băng                           |
