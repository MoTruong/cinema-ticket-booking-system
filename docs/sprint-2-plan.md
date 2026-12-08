# Kế hoạch Sprint 2: Luồng lõi E2E và tích hợp SOA (Mốc 2)

Sprint 2 diễn ra trong 7 ngày, từ `09/12/2026` đến `15/12/2026`, với tổng quỹ thời gian 60 giờ (12 giờ cho mỗi thành viên, nâng lũy kế sau Sprint 2 lên khoảng 100 trên 160 giờ của cả đồ án).

Mục tiêu của Mốc 2, bám theo [yêu cầu đồ án](./web-project-short.md), là chạy hoàn chỉnh 3 trong 5 luồng nghiệp vụ chính từ SPA React 19 qua cả 3 dịch vụ Express (`api`, `payment`, `notification`) tới PostgreSQL 17 và Mailpit: đăng ký và xác thực tài khoản, đặt vé cho khách hàng (`customer`), và đặt vé cho khách vãng lai (`guest`) kèm tra cứu và hủy vé. Song song đó, nhóm hoàn thiện bộ API CRUD thiết lập hệ thống để đầu Sprint 3 có thể ghép giao diện quản trị ngay, đồng thời xử lý các tồn đọng từ Sprint 1. Các tính năng mở rộng như WebSocket, cổng thanh toán thật, LLM, đăng nhập Google và đo tải bằng `autocannon` được giữ lại cho giai đoạn sau khi xong toàn bộ phần bắt buộc.

## 1. Tổng kết Sprint 1 và lộ trình hai sprint còn lại

### 1.1. Tổng kết Sprint 1 (30/11 đến 08/12/2026)

Nhóm hoàn thành 16 trên 17 task và merge 16 pull request vào `main` sau khi review chéo. Số PR chia khá đều: TV1 có 3 PR, TV2 có 3 PR, TV3 có 3 PR, TV4 có 3 PR và TV5 có 4 PR. Về chất lượng, `redocly lint` pass cả 4 đặc tả OpenAPI, 26 trên 27 file test pass với 296 test case, và độ bao phủ của `services/api` đạt 85,6% statements (cao hơn mức tối thiểu 60%).

Năm việc tồn đọng cần xử lý ngay đầu Sprint 2:

1. Chốt lựa chọn Cloud Backend giữa Render và DigitalOcean, kèm ghi nhận cấu hình Branch Protection (Task #5 từ Sprint 1 của TV1).
2. Đồng bộ tự động đặc tả OpenAPI 3.1 từ `packages/shared` sang `services/api/openapi.yaml`, và cập nhật đặc tả OpenAPI cho `payment` và `notification`.
3. Thêm service `web` vào [docker-compose.yml](../docker-compose.yml) và bổ sung PostgreSQL kiểm thử riêng trên GitHub Actions CI.
4. Nối trang SSR (`/share/...`) vào PostgreSQL thật thay cho dữ liệu mẫu đang hardcode, đồng thời cập nhật mục 3 của [docs/csr-vs-ssr-boundary.md](./csr-vs-ssr-boundary.md) cho khớp với `services/api/src/app.ts`.
5. Cập nhật `.nvmrc` lên bản Node `>= 22.15` để tránh lỗi worker `undici` khi chạy `SeatMap.test.tsx` ở máy local dùng Node `22.14.0`.

### 1.2. Lộ trình kết thúc trong hai sprint còn lại

Sprint 2 (`09/12` đến `15/12/2026`, 60 giờ, Mốc 2) tập trung hoàn thiện Luồng 2 (đăng ký, xác thực, hồ sơ), Luồng 3 (đặt vé khách hàng), Luồng 4 (đặt vé khách vãng lai, tra cứu che thông tin cá nhân và hủy vé), trang SSR lấy dữ liệu DB thật, API CRUD thiết lập hệ thống cho Luồng 1, tích hợp đủ 3 dịch vụ SOA và chạy trọn 6 thành phần bằng `docker compose up`.

Sprint 3 (`16/12` đến `23/12/2026`, 60 giờ, Mốc 3 và Mốc 4, đóng băng code ngày 21/12) hoàn thiện nốt Luồng 1 và Luồng 5 cho đủ 5 vai trò. Backend làm API soát vé QR, danh sách khán giả, quản lý người dùng và báo cáo doanh thu, số vé, tỉ lệ lấp đầy. Frontend làm giao diện Staff, Manager và Admin kèm `DataTable` và `Recharts`, giữ nguyên cách chia việc từ Sprint 2 (TV3 dựng UI, TV2 ghép logic, API và test). Cũng trong Sprint 3, nhóm kiểm thử và ghi nhận đủ 9 hạng mục bảo mật ở mục 3.1, bổ sung component test RTL cho `DataTable`, chạy Playwright E2E cho đủ 5 luồng trên Docker Compose và giữ coverage `services/api` từ 60% trở lên. Về hiệu năng và giao diện, nhóm đo `EXPLAIN ANALYZE`, kiểm tra initial bundle không vượt quá 250 KB gzip, kiểm tra responsive trên 360, 768 và 1280px, kiểm tra WCAG AA, đo Lighthouse Desktop trang chủ từ 80 trở lên và đo so sánh CSR với SSR. Cuối cùng là deploy SPA lên Vercel, deploy 3 dịch vụ và PostgreSQL lên nền tảng cloud đã chốt, cập nhật README, hoàn thiện báo cáo PDF và quay video demo tối đa 15 phút.

## 2. Quy chuẩn phối hợp trong Sprint 2

Mỗi task tương ứng một nhánh Git và một pull request với quy ước đặt tên nhánh `feat/SCRUM-<số>-<mo-ta-ngan>`, `test/SCRUM-<số>-<mo-ta-ngan>`, `chore/SCRUM-<số>-<mo-ta-ngan>` hoặc `docs/SCRUM-<số>-<mo-ta-ngan>`. Tiêu đề PR và mỗi commit (chia 3 đến 5 commit nhỏ/PR) tuân theo định dạng `<type>(<scope>): <mô tả ngắn> [SCRUM-<số>]` để Jira tự liên kết, và chỉ merge vào `main` khi có ít nhất 1 review chéo và toàn bộ job CI đều xanh.

Hai thành viên Front-end tách rõ phạm vi file để làm song song mà không đụng conflict:

- TV3 (Phong) phụ trách toàn bộ giao diện web, sở hữu `apps/web/src/components/**`, `apps/web/src/layouts/**`, `apps/web/src/styles/**` và các component hiển thị trang (`*View.tsx`). Các component nhận props rõ ràng, dùng shadcn/ui, định dạng qua `Intl`, đạt WCAG AA, thao tác được bằng bàn phím và hiển thị đúng trên 360, 768 và 1280px.
- TV2 (Vân) phụ trách các phần còn lại của Front-end, sở hữu `apps/web/src/routes/router.tsx`, `apps/web/src/contexts/**`, `apps/web/src/hooks/**`, `apps/web/src/lib/**`, lớp trang container nối hook và mutation vào `*View.tsx`, cùng toàn bộ file test FE (`*.test.ts(x)`).

Hai bạn chốt trước interface Props (dùng chung kiểu từ `@ctbs/shared`) vào ngày đầu Sprint 2. Về kiểm thử backend, ai viết endpoint nào tự viết integration test cho endpoint đó bằng Vitest và Supertest trên DB kiểm thử riêng, gồm tối thiểu một trường hợp thành công và một trường hợp lỗi (`400`, `401`, `403`, `404`, `409`, `422` hoặc `429`), đồng thời giữ coverage `services/api` từ 60% trở lên.

## 3. Lịch trình 7 ngày (09/12 đến 15/12/2026)

| Ngày | Trọng tâm công việc | Cột mốc kiểm tra |
| --- | --- | --- |
| T4 (09/12) | Chốt Cloud Backend và đồng bộ OpenAPI (`S2-01`). TV1 làm API đọc công khai; TV4 làm Auth API; TV5 làm `services/payment`; TV2 và TV3 thống nhất Props rồi dựng UI và `AuthContext` song song. | Merge `S2-01`; chốt hợp đồng OpenAPI và Props FE. |
| T5 (10/12) | Hoàn tất API đọc công khai (`S2-02`). TV4 tiếp tục Auth API; TV5 xong `payment` và chuyển sang `notification`; TV3 dựng UI Auth, Tài khoản, Trang chủ và Phim; TV2 dựng `AuthContext` và Router loaders. | Merge `S2-02` (API phim, autocomplete, lịch chiếu chạy thật). |
| T6 (11/12) | Merge Auth API (`S2-05`), `services/payment` (`S2-08`), UI Auth và Tài khoản (`S2-11`), và tích hợp Auth/Tài khoản FE (`S2-15`). | Chạy được Luồng 2 (đăng ký, xác thực email, đăng nhập, hồ sơ). |
| T7 (12/12) | Merge API sơ đồ ghế và giữ ghế atomic (`S2-03`), `services/notification` (`S2-09`), UI Trang chủ, Phim và Lịch chiếu (`S2-12`), và TanStack Query kèm URL State (`S2-16`). | Tìm phim autocomplete, lọc lịch chiếu và giữ ghế atomic chạy thật. |
| CN (13/12) | Merge API CRUD quản trị (`S2-06`), Docker Compose full-stack và CI DB (`S2-10`), UI Chi tiết phim và Tra cứu Guest (`S2-13`). TV1 làm tiếp Đặt vé và Webhook; TV3 hoàn thiện UI 4 bước đặt vé. | `docker compose up` chạy đủ cả `web`; CI chạy Supertest trên DB thật. |
| T2 (14/12) | Merge API Đặt vé, Hủy vé, Tra cứu Guest và Webhook (`S2-04`), SSR DB thật và Seed (`S2-07`), UI 4 bước đặt vé (`S2-14`), và Logic Flux, Polling, Thanh toán (`S2-17`). | Chạy trọn Luồng 3 và Luồng 4 (đặt vé Customer và Guest, thanh toán, nhận vé QR trên Mailpit). |
| T3 (15/12) | Merge bộ Unit và Component test RTL FE (`S2-18`); chạy kiểm tra chéo toàn tuyến trên `docker compose up` và nghiệm thu Mốc 2. | Hoàn tất Mốc 2 với 18 PR đã merge, CI xanh và coverage từ 60% trở lên. |

## 4. Phân công theo thành viên và epic

### Tổng quan tải công việc Sprint 2

| Thành viên | Vai trò | Số task / PR | Giờ dự kiến | Trọng tâm Sprint 2 |
| --- | --- | --- | --- | --- |
| TV1 (Trường) | Team Leader / BE Core | 4 | 12h | Chốt Cloud và đồng bộ OpenAPI; API đọc công khai; API sơ đồ ghế, giữ ghế atomic, quy tắc ghế lẻ và suất chiếu; API đặt vé, hủy vé, tra cứu guest và HMAC webhook |
| TV2 (Vân) | FE (Kiến trúc, Logic, API và Test) | 4 | 12h | `AuthContext`, Router loaders và nối Auth/Tài khoản; TanStack Query và URL State; logic Flux đặt vé, polling ghế, ghế lẻ và thanh toán; Unit và Component test RTL |
| TV3 (Phong) | FE (Giao diện Web và Responsive) | 4 | 12h | Toàn bộ UI Sprint 2: Auth và Tài khoản; Trang chủ, Phim, Autocomplete và Lịch chiếu; Chi tiết phim (SSR) và Tra cứu Guest; Luồng đặt vé 4 bước (`SeatMap`, Combo, Checkout, Payment, QR) |
| TV4 (Tuấn) | BE (DB, Auth và Quản trị) | 3 | 12h | Toàn bộ API Auth và Profile (JWT 15p, Refresh rotation và reuse); API CRUD quản trị thiết lập hệ thống; SSR kết nối DB thật và hoàn thiện dữ liệu seed |
| TV5 (Cường) | BE Services / DevOps / QA | 3 | 12h | `services/payment` (thanh toán giả lập và HMAC webhook); `services/notification` (Mailpit, QR, Ed25519 và escape XSS); Docker Compose thêm `web`, CI PostgreSQL test DB và `x-request-id` |
| Tổng cộng | 5 thành viên | 18 | 60h | Mỗi thành viên 3 đến 4 PR, 12 giờ/người |

### Chi tiết từng epic và task

#### Epic 1: Hạ tầng full-stack, đóng nợ Sprint 1 và dịch vụ S2S (`payment`, `notification`)

| Mã | Assignee | Công việc | Giờ | Deadline | Nhánh Git gợi ý | Reviewer |
| --- | --- | --- | --- | --- | --- | --- |
| `S2-01` | TV1 (Trường) | Chốt Cloud Backend (Render/DO), đồng bộ OpenAPI tự sinh từ `@ctbs/shared` và cập nhật docs SSR | 1h | 09/12 | `chore/s2-cloud-openapi-sync` | TV5 |
| `S2-08` | TV5 (Cường) | Hoàn thiện `services/payment` (phiên thanh toán giả lập, API key timing-safe, HMAC webhook chống replay) | 4h | 11/12 | `feat/payment-service-flow` | TV1 |
| `S2-09` | TV5 (Cường) | Hoàn thiện `services/notification` (email xác thực, reset mật khẩu, vé QR trên Mailpit, Ed25519, escape XSS) | 4h | 12/12 | `feat/notification-email-qr` | TV1 |
| `S2-10` | TV5 (Cường) | Thêm `web` vào Docker Compose, thiết lập PostgreSQL test DB trên CI, `.nvmrc >= 22.15` và `x-request-id` xuyên dịch vụ | 4h | 13/12 | `chore/docker-web-ci-integration-db` | TV1, TV4 |

#### Epic 2: Backend Auth, quản trị thiết lập và SSR kết nối DB (`services/api`)

| Mã | Assignee | Công việc | Giờ | Deadline | Nhánh Git gợi ý | Reviewer |
| --- | --- | --- | --- | --- | --- | --- |
| `S2-05` | TV4 (Tuấn) | Triển khai toàn bộ API Auth và Profile (JWT 15p, Refresh rotation/reuse detection, gửi mail, rate limit) | 5h | 11/12 | `feat/api-auth-profile` | TV1 |
| `S2-06` | TV4 (Tuấn) | Triển khai API CRUD quản trị thiết lập hệ thống (rạp, phòng, ghế, thể loại, phim, bảng giá, combo) | 4h | 13/12 | `feat/api-admin-catalog-crud` | TV1 |
| `S2-07` | TV4 (Tuấn) | Nối trang chia sẻ SSR (`/share/movies`, `/share/showtimes`) vào PostgreSQL thật và hoàn thiện dữ liệu seed | 3h | 14/12 | `feat/api-ssr-db-and-seeds` | TV1, TV2 |

#### Epic 3: Backend tra cứu, giữ ghế atomic và luồng đặt vé (`services/api`)

| Mã | Assignee | Công việc | Giờ | Deadline | Nhánh Git gợi ý | Reviewer |
| --- | --- | --- | --- | --- | --- | --- |
| `S2-02` | TV1 (Trường) | Triển khai API tra cứu công khai (rạp, phim, autocomplete, lịch chiếu, bảng giá, combo) kèm phân trang và sort whitelist | 3h | 10/12 | `feat/api-public-catalog-showtimes` | TV4 |
| `S2-03` | TV1 (Trường) | Triển khai API sơ đồ ghế (`< 100ms`), giữ ghế atomic có kiểm tra ghế lẻ, và tạo/chuyển trạng thái suất chiếu | 4h | 12/12 | `feat/api-seat-holds-showtime-ops` | TV4 |
| `S2-04` | TV1 (Trường) | Triển khai API đặt vé (Customer/Guest), tra cứu Guest (che PII), hủy vé và nhận HMAC webhook thanh toán | 4h | 14/12 | `feat/api-bookings-webhook` | TV4, TV5 |

#### Epic 4: Giao diện web khách hàng, tài khoản và đặt vé (TV3 Phong)

| Mã | Assignee | Công việc | Giờ | Deadline | Nhánh Git gợi ý | Reviewer |
| --- | --- | --- | --- | --- | --- | --- |
| `S2-11` | TV3 (Phong) | Dựng giao diện 5 màn hình Auth (`AuthLayout`) và 3 màn hình Tài khoản Customer (`AccountLayout`) | 3h | 11/12 | `feat/web-ui-auth-account` | TV2 |
| `S2-12` | TV3 (Phong) | Dựng giao diện Trang chủ (`/`), Danh sách phim và Autocomplete (`/movies`), và Lịch chiếu (`/showtimes`) | 3h | 12/12 | `feat/web-ui-home-movies-showtimes` | TV2 |
| `S2-13` | TV3 (Phong) | Dựng giao diện Chi tiết phim (`/movies/:movieId` có nút chia sẻ SSR) và Tra cứu/Hủy vé Guest (`/tickets/lookup`) | 3h | 13/12 | `feat/web-ui-movie-detail-lookup` | TV2 |
| `S2-14` | TV3 (Phong) | Dựng giao diện luồng đặt vé 4 bước (`BookingLayout`, `SeatMap`, Combo, Checkout, Payment và Kết quả QR) | 3h | 14/12 | `feat/web-ui-booking-flow` | TV2 |

#### Epic 5: Kiến trúc FE, state/Flux, tích hợp API và kiểm thử FE (TV2 Vân)

| Mã | Assignee | Công việc | Giờ | Deadline | Nhánh Git gợi ý | Reviewer |
| --- | --- | --- | --- | --- | --- | --- |
| `S2-15` | TV2 (Vân) | Xây dựng `AuthContext` (in-memory), Data Router `lazy` kèm Loaders và tích hợp API Auth/Tài khoản | 3h | 11/12 | `feat/web-auth-router-integration` | TV3, TV4 |
| `S2-16` | TV2 (Vân) | Tầng dữ liệu TanStack Query và URL State cho khám phá phim, autocomplete, lịch chiếu, chi tiết phim và tra cứu Guest | 3h | 12/12 | `feat/web-catalog-lookup-data` | TV3, TV1 |
| `S2-17` | TV2 (Vân) | Logic luồng đặt vé Flux, polling `SeatMap`, quy tắc ghế lẻ, đếm ngược TTL và tích hợp thanh toán | 3h | 14/12 | `feat/web-booking-flux-integration` | TV3, TV1 |
| `S2-18` | TV2 (Vân) | Kiểm thử Front-end: Unit test Vitest (tối thiểu 8 case mỗi module) và Component test RTL (`Form`, `SeatMap`) | 3h | 15/12 | `test/web-unit-rtl-booking-auth` | TV3 |

## 5. Tiêu chí nghiệm thu Sprint 2 (hạn 15/12/2026)

1. Lệnh `docker compose up` khởi động bình thường và vượt qua healthcheck cho cả 6 thành phần (`postgres`, `mailpit`, `api`, `payment`, `notification`, `web`), tự chạy Knex migration và seed dữ liệu mẫu.
2. Trên trình duyệt thật chạy thông suốt 3 luồng E2E:
   - Luồng 2 (tài khoản): đăng ký, mở Mailpit nhấn link xác thực, đăng nhập, cập nhật hồ sơ hoặc đổi mật khẩu (thu hồi các phiên cũ) và xem lịch sử vé.
   - Luồng 3 (đặt vé khách hàng): tìm phim qua autocomplete kèm lọc rạp/ngày/định dạng, chọn ghế trên `SeatMap` (đồng bộ polling, chặn ghế lẻ, đếm ngược TTL), chọn combo, kiểm tra thông tin điền sẵn, thanh toán giả lập, xem vé QR, nhận email vé QR trên Mailpit và hủy vé theo chính sách.
   - Luồng 4 (đặt vé khách vãng lai): đặt vé không cần đăng nhập, nhận vé QR trên Mailpit, tra cứu bằng mã đặt chỗ (PII đã che) và hủy vé qua hộp thoại xác nhận.
3. Trang chia sẻ SSR (`/share/movies/:idOrSlug` và `/share/showtimes/:showtimeId`) đọc dữ liệu thật từ PostgreSQL, escape XSS và mở đúng trang tương ứng trên SPA.
4. Bộ API CRUD thiết lập hệ thống (`cinemas`, `screens`, `seats`, `genres`, `movies`, `pricing-rules`, `concessions`, `showtimes`) áp dụng đúng RBAC (`authorize`, `scopeToCinema`) và khớp đặc tả OpenAPI 3.1 (`redocly lint` không báo lỗi).
5. Mọi endpoint chính có API integration test chạy trên DB kiểm thử riêng; FE có component test RTL cho `Form` và `SeatMap` cùng unit test tối thiểu 8 case cho mỗi module thuần khiết; coverage `services/api` đạt từ 60% trở lên và GitHub Actions CI xanh trên `main`.
