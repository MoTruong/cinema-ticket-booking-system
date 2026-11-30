# AGENT.md — Quy tắc & Hướng dẫn cho AI Agents

Tài liệu này trích xuất toàn bộ **ràng buộc bắt buộc** từ đặc tả đồ án **Cinema Ticket Booking System** (`web-project-short.pdf`). Mọi agent khi thiết kế, viết mã, sửa lỗi, viết test hoặc cấu hình hạ tầng trong repository này **BẮT BUỘC** tuân thủ nghiêm ngặt các quy tắc dưới đây.

---

## 1. Kiến trúc hệ thống & Ràng buộc cứng (Hard Constraints)

Hệ thống là nền tảng đặt vé xem phim trực tuyến cho một chuỗi rạp tại Việt Nam theo kiến trúc **SOA**:

- **Thành phần bắt buộc**:
  1. **1 Front-end SPA** (React 19, render phía client — CSR).
  2. **3 Back-end Services** (Node.js + Express.js):
     - **Dịch vụ lõi** (`services/api`): nghiệp vụ rạp, phim, suất chiếu, ghế, đặt chỗ, người dùng, báo cáo.
     - **Dịch vụ thanh toán**: thanh toán giả lập + webhook.
     - **Dịch vụ thông báo**: gửi email và vé điện tử có mã QR (dùng Mailpit giả lập).
- **Quy tắc bất biến (KHÔNG ĐƯỢC VI PHẠM)**:
  - **KHÔNG** dùng full-stack framework (Next.js, React Router ở chế độ framework) cho giao diện chính. **SSR chỉ được dùng cho trang chia sẻ**.
  - **Mọi dữ liệu** trao đổi qua **RESTful API dạng JSON**, được mô tả đầy đủ bằng đặc tả **OpenAPI 3.1**.
  - SPA **KHÔNG** truy cập CSDL trực tiếp.
  - **Cô lập dữ liệu theo dịch vụ**: mỗi dịch vụ chỉ được đọc/ghi CSDL của chính nó.
  - **KHÔNG** hardcode hoặc commit bí mật (mật khẩu CSDL, khóa ký JWT, API key, SMTP...). Chỉ commit `.env.example`, không commit `.env`.
  - **KHÔNG** đưa bí mật vào biến `VITE_*` (vì bị nhúng vào bundle phía client).
  - Toàn bộ hệ thống phải chạy được bằng lệnh duy nhất `docker compose up`, tự động tạo CSDL, chạy migration và nạp dữ liệu mẫu (seed).

---

## 2. Công nghệ bắt buộc (Tech Stack)

Không tự ý thay thế thư viện cốt lõi ngoài danh sách dưới đây:

| Thành phần | Công nghệ bắt buộc | Ghi chú / Quy tắc |
| --- | --- | --- |
| Front-end | React 19, Vite, JavaScript (ES2023, JSX) | Chỉ dùng TypeScript nếu cả nhóm thống nhất. |
| Routing & Server State | React Router 8 (Data Router), TanStack Query 5 | Dùng route object, `loader`, `action`, route lồng nhau; cache & đồng bộ server state qua TanStack Query. |
| Client State | Context + `useReducer` (mẫu Flux) | Tách bạch rõ: server state, URL state, Context, local state. Component thuần khiết, module hóa. |
| Giao diện | HTML5, CSS3 (Flexbox, Grid), Tailwind CSS 4, `shadcn/ui`, Recharts | Thành phần `shadcn/ui` sao chép vào mã nguồn và tùy biến. |
| Biểu mẫu | `react-hook-form`, `zod` (`@hookform/resolvers`) | Có thể thay `react-hook-form` bằng Formik nếu đã thống nhất. |
| Back-end | Node.js 22 LTS+, Express.js 5 | Bắt buộc dùng ES Module (`"type": "module"`). |
| CSDL | PostgreSQL 17, Knex 3 | Dùng Knex cho query builder, migration, seed. |
| Validation & OpenAPI | `zod` 4 (dùng chung FE/BE), `zod-to-openapi`, `swagger-ui-express`, Redocly CLI | Đặc tả OpenAPI 3.1 **sinh tự động từ schema** và phải luôn khớp mã nguồn. |
| Bảo mật & Auth | `bcrypt`, `jose` (JWT), `cookie-parser`, `helmet`, `cors`, `express-rate-limit` | Chi tiết tại mục 5. |
| Logging | `pino`, `pino-http` | Log JSON có cấu trúc, kèm mã request (`requestId`) xuyên dịch vụ. |
| Email & Vé điện tử | `nodemailer`, `qrcode`, Mailpit | Không dùng tài khoản email thật để chạy demo. |
| Kiểm thử | Vitest, Supertest, React Testing Library, Playwright | Chi tiết tại mục 6. |
| Triển khai | Docker, Docker Compose, GitHub Actions, Vercel (SPA), Render hoặc DigitalOcean (services, PostgreSQL) | Đóng gói Docker, có URL công khai (SPA + Swagger UI). |

---

## 3. Quy ước đặt tên, Ngôn ngữ & Định dạng

- **Giao diện người dùng (UI)**: Tiếng Việt có dấu.
- **Mã nguồn, tên bảng, cột CSDL, endpoint API, trường JSON**: Bắt buộc dùng **tiếng Anh**.
- **Định dạng hiển thị** (dùng `Intl` thống nhất trên toàn bộ ứng dụng):
  - Múi giờ: `Asia/Ho_Chi_Minh`.
  - Tiền tệ (VND): `95.000 ₫`.
  - Ngày: `20/12/2026`.
  - Giờ: `19:30`.

---

## 4. Phạm vi nghiệp vụ & Phân quyền (RBAC)

### 4.1. Vai trò người dùng (5 vai trò bắt buộc)

| Vai trò | Phạm vi & Quyền hạn bắt buộc |
| --- | --- |
| `guest` | Xem phim, lịch chiếu; tìm kiếm (autocomplete + lọc theo rạp, ngày, định dạng `2D`/`3D`/`IMAX`, khung giờ); đặt vé không cần tài khoản (guest checkout); tra cứu và hủy vé bằng mã đặt chỗ. |
| `customer` | Đã đăng ký & xác thực email. Mọi quyền của `guest` + quản lý hồ sơ, xem lịch sử đặt vé, tự điền sẵn thông tin đặt vé. |
| `staff` | Gán cho **1 cụm rạp**. Soát vé (check-in) và xem danh sách khán giả các suất chiếu thuộc cụm rạp mình. |
| `manager` | Quản lý **1 cụm rạp**. Quyền của `staff` + quản lý suất chiếu, xem đặt chỗ và báo cáo thuộc cụm rạp mình. |
| `admin` | Toàn quyền hệ thống: cụm rạp, phòng chiếu, sơ đồ ghế, phim, bảng giá, suất chiếu, đặt chỗ, người dùng, báo cáo. |

### 4.2. Năm luồng nghiệp vụ chính (Bắt buộc hoàn thiện & có E2E test)

1. **Thiết lập hệ thống**: `admin` đăng nhập → tạo cụm rạp → tạo phòng chiếu & sơ đồ ghế (thường, VIP, ghế đôi) → nhập thể loại, phim → cấu hình bảng giá, combo bắp nước → lập lịch suất chiếu.
2. **Đăng ký tài khoản**: đăng ký → xác thực email → đăng nhập → xem lịch sử đặt vé.
3. **Đặt vé (`customer`)**: tìm phim/suất chiếu → chọn suất chiếu → chọn ghế (đồng bộ trạng thái ghế liên tục) → chọn bắp nước → kiểm tra thông tin → thanh toán qua dịch vụ thanh toán giả lập → nhận vé điện tử có mã QR qua email (hỗ trợ hủy vé theo chính sách).
4. **Đặt vé (`guest`)**: tương tự luồng trên nhưng nhập thông tin không cần tài khoản → thanh toán → nhận vé điện tử → tra cứu vé bằng mã đặt chỗ.
5. **Vận hành suất chiếu**: `manager` tạo suất chiếu → gán phòng chiếu → mở bán (`on_sale`) → khán giả đặt vé → `staff` soát vé → suất chiếu bắt đầu (`started`) → kết thúc (`completed`).

Ngoài ra phải có **thống kê/báo cáo**: doanh thu, số vé bán, tỉ lệ lấp đầy theo phim, theo rạp và theo thời gian.

> **Lưu ý phạm vi mở rộng**: WebSocket cập nhật ghế thời gian thực, cổng thanh toán thật, trợ lý ảo LLM, đăng nhập Google, đo tải `autocannon` là **tính năng mở rộng** — chỉ thực hiện sau khi toàn bộ yêu cầu bắt buộc đã hoàn chỉnh và kiểm thử đạt chuẩn.

---

## 5. Ràng buộc Bảo mật bắt buộc (Security Checklist)

Mọi mục dưới đây **PHẢI** được cài đặt trong mã nguồn và có test tương ứng:

1. **JWT (Access Token)**:
   - Thời hạn **15 phút**, **chỉ lưu trong bộ nhớ (in-memory)** ở client (không lưu `localStorage`/`sessionStorage`).
   - Khóa ký đọc từ biến môi trường, độ dài **≥ 32 byte**.
   - Kiểm tra đầy đủ chữ ký, `iss`, `aud`, `exp` và whitelist thuật toán cho phép (từ chối `alg: none`, token sửa payload, token hết hạn → `401`).
2. **Refresh Token**:
   - Chuỗi ngẫu nhiên, chỉ lưu **dạng băm (hash)** trong CSDL.
   - Đặt trong cookie: `HttpOnly`, `Secure`, `SameSite=Strict`, giới hạn `Path`.
   - Bắt buộc **xoay vòng (rotation)**; phát hiện tái sử dụng (reuse detection) → trả `401` và **thu hồi cả họ token (token family)**.
   - Thu hồi khi đăng xuất, đổi mật khẩu hoặc khóa tài khoản.
3. **Phân quyền & Chống IDOR**:
   - Áp dụng middleware `authorize` và `scopeToCinema` trên **mọi endpoint cần bảo vệ** ở server (không chỉ ẩn nút trên UI).
   - Kiểm tra quyền sở hữu đặt chỗ/vé; trả **`404`** khi truy cập tài nguyên thuộc người dùng khác.
4. **Chống Injection & XSS**:
   - Mọi truy vấn Knex dùng **tham số ràng buộc (parameterized queries)**.
   - Cột sắp xếp (`sort`) chỉ lấy từ **danh sách cho phép (whitelist)**.
   - Validate mọi đầu vào ở server bằng `zod`.
   - **KHÔNG** dùng `dangerouslySetInnerHTML` với dữ liệu người dùng; escape dữ liệu trong trang SSR và nội dung email.
5. **Chống CSRF & CORS**:
   - API xác thực qua header `Authorization`.
   - Các endpoint dùng cookie (`/auth/refresh`, `/auth/logout`) **bắt buộc kiểm tra header `Origin`** (sai origin → `403`).
   - CORS chỉ cho phép origin cấu hình sẵn; **KHÔNG** dùng `*` khi bật `credentials`.
6. **Chống Denial of Service (DoS)**:
   - Rate limit toàn cục và theo route nhạy cảm (đăng nhập, quên mật khẩu, tra cứu, giữ ghế, soát vé) → vượt ngưỡng trả `429`.
   - Giới hạn kích thước request body → quá lớn trả `413`.
   - Giới hạn phân trang `pageSize <= 100`.
   - Cấu hình `statement_timeout` cho PostgreSQL.
   - Đặt timeout cho mọi lời gọi HTTP giữa các dịch vụ.
   - Có cơ chế chống giữ ghế ảo.
7. **Bảo mật Server-to-Server**:
   - **API key**: so sánh bằng hàm an toàn thời gian (constant-time comparison).
   - **Webhook**: ký **HMAC** kèm timestamp (chặn quá 5 phút) và mã sự kiện (chống giả mạo & phát lại) → không hợp lệ trả `401`.
   - **Token dịch vụ**: ký **Ed25519**, có `aud`, `scope`, hạn **60 giây** → sai `aud` trả `401`.
   - Mỗi môi trường dùng bộ bí mật riêng.
8. **Dữ liệu trả về & HTTP Headers**:
   - Dùng DTO chỉ trả các trường được phép (tuyệt đối không lộ `password_hash`, `token_hash`...).
   - Che bớt (mask) thông tin cá nhân ở trang tra cứu vé công khai.
   - Không lộ stack trace hoặc thông điệp lỗi CSDL ra client (kể cả lỗi `500`).
   - Cấu hình `helmet` (CSP, HSTS, `nosniff`), HTTPS.
   - Đặt `Cache-Control: no-store` cho mọi response chứa dữ liệu cá nhân.
9. **Bí mật & Dependencies**:
   - Không ghi log mật khẩu, token, API key.
   - Chạy `npm audit` trong CI.
   - Đảm bảo thư mục build `dist` của SPA không chứa chuỗi bí mật.

---

## 6. Ràng buộc Kiểm thử & CI

CI (GitHub Actions) phải tự động chạy toàn bộ kiểm thử và `npm audit` trên mỗi Pull Request:

| Loại kiểm thử | Công cụ | Yêu cầu tối thiểu bắt buộc |
| --- | --- | --- |
| Unit test | Vitest | Các hàm thuần khiết: reducer, quy tắc ghế lẻ, tính giá, xác minh chữ ký, schema `zod`; **mỗi module ≥ 8 test cases**. |
| API Integration | Vitest + Supertest (CSDL test riêng) | Mỗi endpoint chính có **ít nhất 1 case thành công và 1 case lỗi** (`400`, `401`, `403`, `404`, `409` hoặc `422`). |
| Component test | React Testing Library | Tối thiểu **2 component** (biểu mẫu có kiểm chứng & hiển thị lỗi server, `SeatMap`, `DataTable`). |
| End-to-End | Playwright | Phủ đầy đủ **5 luồng nghiệp vụ chính** (mục 4.2), chạy trên bản **Docker Compose**. |
| Bảo mật | Checklist mục 5 + `npm audit` | Kiểm thử đầy đủ từng hạng mục bảo mật để ghi nhận kết quả. |

- **Code coverage**: Độ bao phủ mã của `services/api` **bắt buộc ≥ 60%**.

---

## 7. Ràng buộc Hiệu năng (Performance)

- **Back-end & CSDL**:
  - Tạo chỉ mục (index) cho tất cả cột dùng để lọc, sắp xếp, nối bảng.
  - Mọi API danh sách đều **bắt buộc phân trang** (`pageSize <= 100`).
  - Tránh truy vấn **N+1**.
  - Dùng connection pool của Knex; bật nén response (`compression`).
- **Front-end**:
  - Tách bundle theo route (`lazy`).
  - Bundle tải ban đầu **≤ 250 KB (gzip)**.
  - Ảnh poster có `loading="lazy"` và **kích thước cố định** để tránh xô lệch bố cục (CLS).
  - Cache dữ liệu bằng TanStack Query, tránh gọi lại API không cần thiết.
- **Ngưỡng mục tiêu (với dữ liệu mẫu)**:
  - API danh sách: **< 200 ms**.
  - API trạng thái ghế: **< 100 ms**.
  - Lighthouse Performance trang chủ (desktop): **≥ 80**.

---

## 8. Ràng buộc Giao diện & Khả năng sử dụng (UI/UX & Accessibility)

- Nhất quán một bộ thành phần `shadcn/ui` và một thang khoảng cách; phân cấp thị giác rõ ràng.
- Phản hồi tức thì cho mọi thao tác: trạng thái đang tải (loading), thông báo thành công/lỗi rõ ràng; yêu cầu xác nhận trước mọi thao tác không thể hoàn tác.
- **Responsive**:
  - Mọi trang khách hàng thiết kế **mobile-first**, hiển thị chuẩn trên 3 kích thước: **360px, 768px, 1280px**.
  - Trang quản trị sử dụng tốt từ **máy tính bảng (768px)** trở lên.
- **Accessibility**:
  - Mọi trường biểu mẫu có `<label>` và thông báo lỗi hiển thị cạnh trường nhập.
  - Độ tương phản đạt chuẩn **WCAG AA**.
  - Các chức năng chính thao tác được bằng **bàn phím**.
  - Mọi ảnh có thuộc tính `alt`.

---

## 9. Vận hành, Chất lượng mã nguồn & Tài liệu

- **Khởi động an toàn**: Validate toàn bộ biến môi trường ngay khi khởi động dịch vụ (fail-fast nếu thiếu/sai định dạng).
- **Giám sát**: Mỗi dịch vụ phải có **health check endpoint**; log JSON có `requestId` xuyên suốt lời gọi giữa các dịch vụ.
- **Đồng bộ OpenAPI**: Mỗi khi thêm/sửa endpoint hoặc schema `zod`, phải cập nhật đặc tả OpenAPI tương ứng để đặc tả luôn khớp mã nguồn.
- **Tài liệu bắt buộc trong repo**:
  - **Mỗi dịch vụ và mỗi module** phải có một `README.md` ngắn mô tả: chức năng, danh sách endpoint, bảng dữ liệu liên quan, cách chạy kiểm thử.
  - `README.md` ở thư mục gốc phải có: hướng dẫn cài đặt, mô tả biến môi trường, và **tài khoản demo cho đủ các vai trò**.
- **Quy trình Git**: Làm việc theo nhánh và Pull Request, commit rõ ràng; mọi PR phải vượt qua CI (test + `npm audit`) trước khi merge.
