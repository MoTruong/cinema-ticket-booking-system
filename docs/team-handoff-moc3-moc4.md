# Kế hoạch bàn giao Mốc 3 → Mốc 4 (Cập nhật `28/12/2026`)

> **Mục tiêu:** Đóng nốt các blocker Cloud (`REL-01`, `REL-02`), hoàn tất các thẻ `[CHỜ ĐỒNG ĐỘI]` còn lại cho báo cáo PDF và quay video demo ≤ 15 phút trên bản đóng băng cuối.
> **Mốc nền hiện tại:** `origin/main` `2863283` (`28/12/2026 11:05 UTC+7`): **87 PR** (**79 merged, 3 open: `#85`, `#94`, `#96`, 5 closed unmerged**); **2 Issue mở** (`#93`, `#95`; các Issue cũ `#65`, `#66`, `#68` đã đóng); **51/51** Core API + **4/4** Payment + **2/2** Notification OpenAPI; **85** file Vitest; đủ **6** spec Playwright E2E (`L1–L5` + `movie-search`).

---

## 1. Tổng kết hàng đợi merge đợt trước (13/13 hạng mục đã hoàn tất)

Toàn bộ các PR trọng yếu trong kế hoạch bàn giao ngày 26/12 đã được review và **merge sạch vào `main`**:

| Nhóm hạng mục                                 | Các PR đã merge vào `origin/main` (`2863283`)                                                                                                                                                                                                      | Kết quả đã chốt                                                                                                                             |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloud & Release Docs                          | `#54` (`chore/cloud-preview`), `#80` (`chore/cloud-release`), `#90` (`docs/release-check`)                                                                                                                                                         | Tài liệu Cloud, biên bản local/CI (`PASS`) & kịch bản demo 14 phút (`docs/demo-preparation.md`); ghi nhận 2 blocker Cloud `REL-01`/`REL-02` |
| CI & Playwright E2E L1–L5                     | `#82` (9/9 DB test + login limit test-only), `#79` (L3/L4), `#77` (L5), `#87` (L1), `#81` (full E2E + log redaction)                                                                                                                               | CI `Pull Request CI` đạt **9/9 jobs PASS** (`52065718955`); đủ 6 spec Playwright trên `main` (`REL-03` đã đóng)                             |
| Front-end bắt buộc & Bug P0                   | `#75` (`react-hook-form` + `zod`), `#78` (`feat/reports-dashboard`), `#69` (`feat/admin-users`), `#86` (`feat/ops-booking-list`), `#71` (`/policies` & UX), `#72` (`fix/guest-lookup`), `#76` (đóng `#65`), `#91` (đóng `#68`), `#92` (đóng `#66`) | **0 route placeholder còn lại** trên `router.tsx`; đóng sạch Issue `#65`, `#66`, `#68`                                                      |
| Tài liệu bằng chứng API / Hiệu năng / Bảo mật | `#74` (`docs/api-soa-evidence.md` + Notification OpenAPI 2/2), `#83` (chốt Quyết định A4), `#84` (`docs/security-evidence-tv1.md`), `#88` (`docs/performance.md`), `#89` (`docs/security-testing-matrix.md`)                                       | Đủ `EXPLAIN ANALYZE` + 13/13 kịch bản API latency PASS; ma trận 9 nhóm bảo mật + coverage API `88.86%` Lines (full PG17)                    |

---

## 2. Các PR & Issue đang mở cần chốt trước khi đóng băng cuối

| Hạng mục                                                           | Chủ sở hữu     | Tình trạng                                                   | Hành động cần chốt                                                                                                         |
| ------------------------------------------------------------------ | -------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| **PR `#94`** · `feat/defer-payment-booking-creation` (Issue `#93`) | Trường (`TV1`) | Đang mở (chờ review)                                         | Review chéo FE+BE, kiểm tra không ảnh hưởng L3/L4/L5 E2E trước khi quyết định merge vào bản đóng băng hoặc hoãn hậu Mốc 4. |
| **PR `#96`** · `fix/expire-overdue-pending-bookings` (Issue `#95`) | Trường (`TV1`) | Đang mở (chờ review)                                         | Review chéo BE+Payment; xác nhận đơn `pending_payment` quá hạn tự chuyển `expired` và nhả ghế.                             |
| **PR `#85`** · `docs/s3-36-final-report-draft` (`S3-36`)           | Trường (`TV1`) | Đang mở (đã đồng bộ `2863283` & sửa đủ 3 góp ý của `NVTCDr`) | Giữ làm bản nền báo cáo cuối; điền nốt các thẻ `[CHỜ ĐỒNG ĐỘI]` mục 3 bên dưới rồi xuất PDF.                               |

---

## 3. Checklist hành động còn lại trước khi nộp Mốc 4 (P0 → P2)

### A. P0 — Mở khóa Cloud & Nghiệm thu bản đóng băng (`S3-34` · Cường + Trường)

| Mã blocker                 | Mô tả từ `docs/release-acceptance.md`                                                                                                           | Hành động khắc phục bắt buộc                                                                                                                                                                                                          | Điều kiện đóng                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| **`REL-01`** (**Blocker**) | Cả 3 dịch vụ Render (`ctbs-api`, `ctbs-payment`, `ctbs-notification`) trả về `502 Bad Gateway` (`x-render-routing: no-deploy`).                 | Kích hoạt **Manual Deploy / Redeploy** cả 3 Web Services trên Render về commit đóng băng trên `main`; kiểm tra env và 3 `/health`.                                                                                                    | `GET /health` của cả 3 dịch vụ và Swagger `/docs/` đều trả `HTTP 200`.                              |
| **`REL-02`** (**Major**)   | Workflow `Deploy Web to Vercel` thất bại `TEAM_ACCESS_REQUIRED` trên commit không phải của chủ team Hobby, khiến Vercel kẹt ở SHA cũ `84f5255`. | Chủ team Vercel (`@MoTruong`) bấm **Merge** hoặc chạy lại workflow `Deploy Web to Vercel` trên commit đóng băng.                                                                                                                      | SPA Vercel chạy đúng SHA đóng băng; `GET /api/v1/movies` qua Same-Site Proxy trả `HTTP 200`.        |
| **Tái nghiệm thu `S3-34`** | Chưa chạy lại L1–L5 và chụp header bảo mật trên Cloud sau khi merge `#75`, `#77`, `#78`, `#86`, `#87`, `#91`, `#92`.                            | Diễn tập lại đủ 5 luồng **L1–L5** trên bản Cloud sạch (Vercel + Render + Mailtrap), chụp `curl -sI` HTTPS/HSTS/CORS/Cookie và cập nhật `docs/release-acceptance.md` → `ACCEPTED` + `docs/release-ci-results.md` cho commit đóng băng. | Biên bản `docs/release-acceptance.md` đạt `ACCEPTED`; CI chạy xanh đủ 85 Vitest + 9/9 DB + 6/6 E2E. |

---

### B. P1 — Thu nốt 4 gói bằng chứng `[CHỜ ĐỒNG ĐỘI]` cho báo cáo PDF

| Thành viên         | Mã task          | Việc cần làm cụ thể                                                                                                                                                                                                                                                                                                                                                                                       | Điều kiện hoàn tất                                                               |
| ------------------ | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Vân (`TV2`)**    | **`S3-32`**      | 1. Đo bảng so sánh **CSR vs SSR cùng 1 phim & điều kiện mạng** (kích thước HTML đầu, TTFB, FCP, JS/CSS lần đầu) vào `docs/csr-vs-ssr-boundary.md`.<br>2. Cập nhật `docs/frontend-route-tree.md` (bổ sung `/policies`, bỏ ghi chú placeholder).<br>3. Đo lại **bundle gzip tải lần đầu** sau `#75`/`#78`/`#86` (`<= 250 KB`) và gửi xác nhận cuối **Nhóm 5 bảo mật (CSRF/CORS)** + **WCAG AA / bàn phím**. | Có số liệu thật gắn vào mục 2.3, 4.1, 6.1, 6.3 của `docs/final-report-draft.md`. |
| **Phong (`TV3`)**  | **`S3-24`**      | Kiểm tra responsive trên bản build cuối, chụp đủ ảnh **`360 / 768 / 1280 px`** lưu vào `docs/screenshots/` và xác nhận `scrollWidth <= viewport`.                                                                                                                                                                                                                                                         | Có đủ bộ ảnh cho bảng §5.2 báo cáo.                                              |
| **Phong (`TV3`)**  | **`S3-29`**      | Kiểm tra/tối ưu CLS banner & poster trang chủ; chạy **3 lần Lighthouse Desktop** trên bản build cuối (`>= 80`), ghi rõ điểm Performance & CLS từng lần.                                                                                                                                                                                                                                                   | Thay thế tham chiếu cũ (`78/100`, `CLS 0.58`) ở §6.3.                            |
| **Trường (`TV1`)** | **Chốt `S3-36`** | Sau khi nhận đủ `S3-24`, `S3-29`, `S3-32`, `S3-34`, `S3-35`: điền toàn bộ thẻ `[CHỜ ĐỒNG ĐỘI]` còn lại, đối chiếu lần cuối số liệu Git/PR trên commit đóng băng, kiểm tra `0` PII/secret và **xuất PDF cuối cùng**.                                                                                                                                                                                       | Không còn thẻ `[CHỜ ĐỒNG ĐỘI]` nào trong bản PDF nộp.                            |

---

### C. P2 — Quay video demo & Chốt nộp Mốc 4 (`S3-35` · Phong + cả nhóm)

- **Quay video demo (`S3-35` — Phong):** Dùng kịch bản **14 phút** (7 phân đoạn, 5 tài khoản demo) đã chuẩn bị tại [`docs/demo-preparation.md`](./demo-preparation.md) sau khi Cloud đạt `ACCEPTED` ở `S3-34`.
- **Kiểm tra an toàn trước khi nộp:** Không hiển thị `.env`, mật khẩu thật, API key hay email cá nhân trong video và PDF; kiểm tra giảng viên đã có quyền đọc repository GitHub.
