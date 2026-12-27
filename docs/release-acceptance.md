# Biên bản Nghiệm thu Release – Sprint 3

## A. Thông tin Release

| Hạng mục | Giá trị thực tế |
|---|---|
| **Dự án** | Cinema Ticket Booking System (Aura Cinema) |
| **Sprint** | Sprint 3 |
| **Ngày kiểm tra** | 2026-12-27 |
| **Nhánh kiểm tra** | `docs/release-check` (từ `origin/main`) |
| **Commit SHA ứng viên (Release Candidate)** | `629f47c23555d868f7bd46b92b235a8dd5222f33` (`629f47c`) |
| **Commit SHA CI mới nhất** | `629f47c23555d868f7bd46b92b235a8dd5222f33` (Run `#52065718955` — **PASS** 9/9 jobs) |
| **Commit SHA Vercel Frontend đang chạy** | `84f52556e99b787955bb93e975c93fc4161756f3` (`84f5255`, Run `#52060317653` — **MISMATCH** với `main` `629f47c`) |
| **Commit SHA Render Backend (API / Payment / Notification)** | Ghi nhận gần nhất trên GitHub Deployments API: `d26986c38dcd4d7ecb8ca4f37a9d939a720bc0ca` (`chore/cloud-preview`, `2026-12-26T09:51:22Z`). Trạng thái runtime hiện tại: **502 Bad Gateway (`x-render-routing: no-deploy`)** |
| **Người review** | TV1 (Trường) |

### Đối chiếu phiên bản CI vs Cloud

| Thành phần | Commit SHA | Thời điểm triển khai gần nhất | Trạng thái đối chiếu |
|---|---|---|---|
| **Pull Request CI** | `629f47c23555d868f7bd46b92b235a8dd5222f33` | `2026-12-27T05:57:05Z` | **PASS** (9/9 jobs xanh) |
| **Vercel Frontend (`ctbs-web`)** | `84f52556e99b787955bb93e975c93fc4161756f3` | `2026-12-27T05:03:32Z` | **MISMATCH** (cũ hơn `main` 3 merge commits; các lần deploy `2f5712a`, `e1cf158`, `629f47c` thất bại do `TEAM_ACCESS_REQUIRED`) |
| **Render API (`ctbs-api-wqis`)** | `d26986c38dcd4d7ecb8ca4f37a9d939a720bc0ca` (gần nhất) | `2026-12-26T09:51:22Z` | **MISMATCH / DOWN** (`HTTP 502`, `x-render-routing: no-deploy`) |
| **Render Payment (`ctbs-payment-wqis`)** | `d26986c38dcd4d7ecb8ca4f37a9d939a720bc0ca` (gần nhất) | `2026-12-26T09:51:22Z` | **MISMATCH / DOWN** (`HTTP 502`, `x-render-routing: no-deploy`) |
| **Render Notification (`ctbs-notification-wqis`)** | `d26986c38dcd4d7ecb8ca4f37a9d939a720bc0ca` (gần nhất) | `2026-12-26T09:51:22Z` | **MISMATCH / DOWN** (`HTTP 502`, `x-render-routing: no-deploy`) |

**Đề xuất đồng bộ:**
1. Team owner (`MoTruong`) deploy lại Vercel Production từ commit thuộc quyền sở hữu của owner (hoặc chạy `vercel deploy --prebuilt --prod` từ tài khoản owner).
2. Kích hoạt Manual Deploy / Auto-Deploy nhánh `main` (`629f47c`) cho cả 3 Render services (`ctbs-api-wqis`, `ctbs-payment-wqis`, `ctbs-notification-wqis`) và kiểm tra biến môi trường/migration trên Render PostgreSQL.

---

## B. Môi trường kiểm thử

- **Frontend URL (Cloud):** `https://cinema-ticket-booking-system-woad.vercel.app/`
- **API URL (Cloud):** `https://ctbs-api-wqis.onrender.com`
- **Payment URL (Cloud):** `https://ctbs-payment-wqis.onrender.com`
- **Notification URL (Cloud):** `https://ctbs-notification-wqis.onrender.com`
- **Swagger URL (Cloud):** `https://ctbs-api-wqis.onrender.com/docs/`
- **Local Docker Compose Stack (sạch từ `.env.example`, project `ctbs-release-check`):**
  - Web SPA: `http://localhost:25173`
  - Core API: `http://127.0.0.1:23000` (Swagger: `http://127.0.0.1:23000/docs/`)
  - Payment: `http://127.0.0.1:23001`
  - Notification: `http://127.0.0.1:23002`
  - PostgreSQL 17: `127.0.0.1:25432`
  - Mailpit UI/API: `http://127.0.0.1:28025`
- **Docker Compose version:** `v5.8.1`
- **Browser / E2E Runner:** Playwright Chromium (`1` worker)

---

## C. Kết quả 5 luồng L1–L5

### 1. Trên môi trường Cloud

| Luồng | Trạng thái trên Cloud | Ghi chú thực tế |
|---|---|---|
| **L1 – Admin Setup** | **BLOCKED** | Toàn bộ 3 backend Render trả `HTTP 502 Bad Gateway` (`x-render-routing: no-deploy`); `GET https://cinema-ticket-booking-system-woad.vercel.app/api/v1/movies` trả `502`. Không thể đăng nhập hoặc gọi API trên Cloud. |
| **L2 – Đăng ký & Email** | **BLOCKED** | Phụ thuộc Render API + Render Notification (`502 Bad Gateway`). |
| **L3 – Customer Booking** | **BLOCKED** | Phụ thuộc Render API + Payment + Notification (`502 Bad Gateway`). |
| **L4 – Guest Booking** | **BLOCKED** | Phụ thuộc Render API + Payment + Notification (`502 Bad Gateway`). |
| **L5 – Vận hành & Soát vé** | **BLOCKED** | Phụ thuộc Render API (`502 Bad Gateway`). |

### 2. Trên môi trường Local Docker Compose sạch (`.env.example`) & CI

| Luồng | Local Compose (`ctbs-release-check`) | CI (`#52065718955`) | Ghi chú |
|---|---|---|---|
| **L1 – Admin Setup** | **NOT VERIFIED** (chưa có spec `e2e/admin-setup.spec.ts` trên `main` — thuộc PR S3-25) | **NOT VERIFIED** | Đang chờ merge PR S3-25 (`test/admin-setup`). |
| **L2 – Đăng ký & Email (`auth-registration.spec.ts`)** | **PASS** (1/1 test, `4.3s`) | **PASS** | Đăng ký mới, nhận mail xác thực qua Mailpit (`127.0.0.1:28025`), kích hoạt, đăng nhập, xem lịch sử. |
| **L3 – Customer Booking (`customer.spec.ts`)** | **PASS** (2/2 tests, `2.9s` + `2.0s`) | **PASS** | Đăng nhập, kiểm tra orphan seat, ghế đôi, thanh toán, QR email Mailpit, lịch sử, chống double-booking 2 context. |
| **L4 – Guest Booking (`guest.spec.ts`)** | **PASS** (3/3 tests, `2.4s` + `984ms` + `1.3s`) | **PASS** | Ghế VIP + combo, tổng tiền, Mailpit QR, tra cứu che PII ở phiên mới, hủy vé & hủy ở bước thanh toán. |
| **L5 – Vận hành (`operations.spec.ts`)** | **NOT VERIFIED** (chưa có spec `e2e/operations.spec.ts` trên `main` — thuộc PR #77) | **NOT VERIFIED** | Đang chờ merge PR #77 (`test/showtime-operations`). |
| **Tìm kiếm tiếng Việt (`movie-search.spec.ts`)** | **PASS** (1/1 test, `3.4s`) | **PASS** | Nhất quán có dấu & không dấu trên TC01–TC12. |

---

## D. Kết quả Infrastructure, SPA, Swagger & 3 Health Endpoints

### 1. Cloud Verification (2026-12-27)

| Hạng mục | URL | HTTP Status & Body | Kết quả |
|---|---|---|---|
| **Vercel SPA Root** | `https://cinema-ticket-booking-system-woad.vercel.app/` | `HTTP 200` (`index.html`, 620 bytes) | **PASS (Static)** |
| **Vercel SPA Deep Link (`/movies`)** | `https://cinema-ticket-booking-system-woad.vercel.app/movies` | `HTTP 200` (`index.html`, 630 bytes, không 404 khi F5) | **PASS (Static)** |
| **Vercel API Proxy** | `https://cinema-ticket-booking-system-woad.vercel.app/api/v1/movies` | `HTTP 502 Bad Gateway` (`X-Render-Routing: no-deploy`) | **FAIL** |
| **Render API Health** | `https://ctbs-api-wqis.onrender.com/health` | `HTTP 502 Bad Gateway` (`x-render-routing: no-deploy`) | **FAIL** |
| **Render Payment Health** | `https://ctbs-payment-wqis.onrender.com/health` | `HTTP 502 Bad Gateway` (`x-render-routing: no-deploy`) | **FAIL** |
| **Render Notification Health** | `https://ctbs-notification-wqis.onrender.com/health` | `HTTP 502 Bad Gateway` (`x-render-routing: no-deploy`) | **FAIL** |
| **Render Swagger UI** | `https://ctbs-api-wqis.onrender.com/docs/` | `HTTP 502 Bad Gateway` (`x-render-routing: no-deploy`) | **FAIL** |
| **Cloud Email Sandbox** | Mailtrap Sandbox | Không thể kích hoạt gửi thử vì backend Render `no-deploy` | **BLOCKED** |

### 2. Local Docker Compose từ `.env.example` (project `ctbs-release-check`)

- `docker compose -p ctbs-release-check --env-file .env.release-check config --quiet`: **PASS** (exit 0).
- `docker compose -p ctbs-release-check --env-file .env.release-check up --build -d --wait`: **PASS** — 3 init jobs (`api-db-init` chạy 7 migrations + 5 seeds, `payment-db-init`, `notification-db-init`) `Exited (0)`; 6 services (`postgres`, `mailpit`, `api`, `payment`, `notification`, `web`) đạt `Healthy`.
- **Health Endpoints Local:**
  - `GET http://127.0.0.1:23000/health` → `200 OK`: `{"status":"ok","service":"@ctbs/api","version":"0.1.0","checks":{"database":"ok"}}` (**PASS**)
  - `GET http://127.0.0.1:23001/health` → `200 OK`: `{"status":"ok","service":"@ctbs/payment"}` (**PASS**)
  - `GET http://127.0.0.1:23002/health` → `200 OK`: `{"status":"ok","service":"@ctbs/notification"}` (**PASS**)
- **Swagger Local:** `GET http://127.0.0.1:23000/docs/` → `200 OK` (`Cinema Ticket Booking API Docs`) (**PASS**)
- **SPA Local:** `GET http://127.0.0.1:25173/` và `/movies` → `200 OK` (**PASS**)
- **Email Sandbox Local (Mailpit):** `GET http://127.0.0.1:28025/api/v1/messages` → `200 OK`; nhận đầy đủ email xác thực tài khoản (L2) và email vé QR (L3, L4) trong lần chạy Playwright (`7/7 passed`). (**PASS**)

---

## E. Danh sách Lỗi / Blocking Issues

| ID | Vấn đề | Mức độ | Luồng ảnh hưởng | Trạng thái |
|---|---|---|---|---|
| **REL-01** | Toàn bộ 3 dịch vụ Render (`ctbs-api-wqis`, `ctbs-payment-wqis`, `ctbs-notification-wqis`) trả `502 Bad Gateway` với header `x-render-routing: no-deploy`. | **Blocker** | L1–L5 Cloud, 3 health checks, Swagger `/docs/`, Cloud Email | **Open** |
| **REL-02** | Workflow `Deploy Web to Vercel` trên `main` thất bại tại các commit `2f5712a`, `e1cf158`, `629f47c` với lỗi `TEAM_ACCESS_REQUIRED` ("The commit author doesn't have access to this team"), khiến Vercel Production bị kẹt ở `84f5255`. | **Major** | Đồng bộ phiên bản Cloud Frontend | **Open** |
| **REL-03** | PR #77 (`L5 operations.spec.ts`) và PR S3-25 (`L1 admin-setup.spec.ts`) chưa được merge vào `main`, nên suite E2E trên `main` hiện mới chạy tự động L2, L3, L4 và `movie-search` (7 tests). | **Major** | L1, L5 tự động trên `main` | **Open** |

### Chi tiết REL-01
- **Cách tái hiện:** Gọi `curl.exe -i https://ctbs-api-wqis.onrender.com/health` (tương tự cho `ctbs-payment-wqis`, `ctbs-notification-wqis`, `/docs/`).
- **Kết quả mong đợi:** `HTTP 200` với JSON health `{ status: "ok" }`.
- **Kết quả thực tế:** `HTTP 502 Bad Gateway`, header `x-render-routing: no-deploy`.
- **Nguyên nhân:** Các dịch vụ Render hiện không có bản deploy active (chưa deploy từ `main` `629f47c` hoặc các preview deploy trước đó không còn hoạt động).
- **Cách xử lý:** Chủ sở hữu Render (`MoTruong`) kích hoạt deploy nhánh `main` (`629f47c`) cho cả 3 services, xác minh migrations + `SEED_DEMO_DATA`, sau đó chạy lại kiểm tra health, Swagger và L1–L5 trên Cloud.

### Chi tiết REL-02
- **Cách tái hiện:** Merge PR vào `main` bởi commit author khác `MoTruong` kích hoạt `.github/workflows/deploy-vercel.yml`.
- **Kết quả mong đợi:** Workflow build và deploy lên Vercel Production thành công.
- **Kết quả thực tế:** Run `52065718941` (`629f47c`) thất bại ở bước `vercel deploy --prebuilt --prod` với mã `TEAM_ACCESS_REQUIRED`.
- **Cách xử lý:** Thực hiện deploy từ commit của team owner (`MoTruong`) hoặc cấu hình lại bước deploy theo hướng dẫn Vercel Hobby team.

---

## F. Kết luận Nghiệm thu

**KẾT LUẬN: NOT ACCEPTED / BLOCKED (Chưa đạt điều kiện nghiệm thu Cloud)**

- **Môi trường Local (Docker Compose từ `.env.example`) & GitHub Actions CI (`52065718955` trên `629f47c`):** Đạt yêu cầu (CI pass 9/9 jobs, Compose sạch 6/6 healthy + 3/3 init jobs exit 0, Playwright 7/7 pass, Mailpit hoạt động).
- **Môi trường Cloud:** **BLOCKED** do **REL-01** (cả 3 Render backend services trả `502 Bad Gateway / no-deploy`), **REL-02** (Vercel Frontend lệch SHA `84f5255` vs `629f47c`), và **REL-03** (L1, L5 chưa merge vào `main`). Chỉ chuyển sang `ACCEPTED` sau khi khắc phục REL-01, REL-02, REL-03 và chạy nghiệm thu lại toàn bộ L1–L5 trên Cloud.
