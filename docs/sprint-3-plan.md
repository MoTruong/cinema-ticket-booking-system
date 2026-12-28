# Sprint 3 · Vận hành rạp và nghiệm thu Aura Cinema

**Thứ Hai 21/12 – Chủ nhật 27/12/2026** · Mốc 3 ngày 26/12 · Mốc 4 ngày 27/12

**Mục tiêu** — Trên bản triển khai, nhóm tạo được một rạp và suất chiếu mới, bán vé cho khách, soát từng ghế đúng một lần rồi đối chiếu số vé, doanh thu và tỷ lệ lấp đầy. Dùng dữ liệu do chính nhóm vừa tạo để chứng minh cả năm vai trò phối hợp được.

[Lịch từng người và các điểm kiểm tra](../tasks/plan.md) · [36 công việc kèm tiêu chí nghiệm thu](../tasks/todo.md) · [Đề bài](web-project-short.md) · [Kế hoạch Sprint 2](sprint-2-plan.md)

## 1. Điểm xuất phát và khả năng thực hiện

Sprint 3 bắt đầu vào **thứ Hai 21/12/2026** và kéo dài 7 ngày, bao gồm cuối tuần. Nhóm đóng băng tính năng vào thứ Sáu 25/12, nghiệm thu vào thứ Bảy 26/12 và bàn giao nội bộ vào Chủ nhật 27/12. Lịch này thay thế các mốc dự kiến trong kế hoạch Sprint 2. Nhóm cần đối chiếu ngày bàn giao với hạn nộp chính thức của giảng viên.

Giả định hai sprint trước đã dùng 100 trong 160 giờ kế hoạch. **60 giờ còn lại là giới hạn dự kiến**, cần đối chiếu giờ thực tế ngay đầu sprint. Phân 55 giờ cho công việc và giữ 5 giờ cho trở ngại, mỗi người 11 + 1 giờ. Các ước lượng 1–2 giờ là ngân sách mục tiêu khi tái sử dụng mã hiện có. Với 36 PR, riêng 10 phút review mỗi PR đã chiếm 6 giờ trong ngân sách công việc. Rủi ro quá tải cao nhất nằm ở giao diện quản trị, cloud và E2E.

| Quan sát tại `main` · `afdfc60` | Quyết định cho Sprint 3 |
| --- | --- |
| L2–L4 đã thử được qua trình duyệt, Mailpit giải mã được QR của 3 ghế. QR web là hình minh họa. Hủy rồi mở lại vẫn có thể thấy vé. | Tái sử dụng checkout và webhook. Sửa trạng thái vé, QR và cách hủy từ phiên mới trước khi quay. |
| [Router](../apps/web/src/routes/router.tsx) còn trang chờ cho ba vai trò nội bộ. [Đặc tả bảng](web/checkin-datatable-spec.md) mô tả AdminTable nhưng chưa có tệp tương ứng trên main. | Làm một bảng dùng chung, một mẫu form và các trang dùng lại cho manager/admin. Xác nhận với Phong có nhánh UI chưa gộp hay không trước khi dựng mới. |
| [API quản trị](../services/api/src/routes/admin-catalog.ts) có các thao tác tạo, thay sơ đồ, sửa rạp và phim. [API suất](../services/api/src/routes/showtime-ops.ts) đã tạo và đổi trạng thái. [OpenAPI](../packages/shared/src/openapi/registry.ts) có soát vé và hai báo cáo nhưng chưa có route thực thi tương ứng. | Tận dụng API hiện có cho L1. Bổ sung kiểm vé, khán giả, quản lý người dùng và báo cáo. Đối chiếu từng nút với endpoint thật, không mặc định có đủ thao tác sửa hoặc xóa mọi danh mục. |
| Lần thử cục bộ đạt 589/589 Vitest, coverage dòng API 87,37%, JS và CSS ban đầu khoảng 239 kB gzip. Lighthouse desktop 78/100 cả 3 lần, CLS 0,58. Chưa thấy bộ Playwright 5 luồng. | Đo lại trên commit chốt. Tải Recharts theo route riêng, giữ chiều cao banner lúc tải và bổ sung E2E cho từng luồng. |
| Hiện có PostgreSQL trên Render. Ứng dụng chạy cục bộ dùng các URL DB cloud. Chưa xác minh toàn bộ bản Compose sạch và bản triển khai cuối. | Tách cấu hình thử ngay ngày đầu. Không chạy test, migration thử hoặc seed tự động vào DB Render đang dùng. |

## 2. Phân công và lịch chốt

| Thành viên | Phần chịu trách nhiệm | Task | Giờ việc + dự phòng |
| --- | --- | ---: | ---: |
| TV1 · Trường | API soát vé, danh sách khán giả, quyền quản lý vé, thông tin đơn, L5, tổng hợp PDF | 7 | 11 + 1 |
| TV2 · Vân | Router và dữ liệu, lịch chiếu, phim và giá, kết quả vé, thanh toán, tra cứu, danh sách đơn, bằng chứng FE | 8 | 11 + 1 |
| TV3 · Phong | AdminTable, staff, rạp và sơ đồ, Recharts, responsive, CLS, video | 7 | 11 + 1 |
| TV4 · Tuấn | Quản lý người dùng cả API và trang riêng, thống kê, L1, SQL, tổng hợp bảo mật | 7 | 11 + 1 |
| TV5 · Cường | Compose, Playwright và CI, L2–L4, thư vé, Vercel và Render, diễn tập | 7 | 11 + 1 |

Tuấn nhận thêm trang người dùng để giảm tải cho hai bạn FE. Trường và Tuấn tự viết L5 và L1 theo mẫu Playwright của Cường. Phong và Vân review phần UI và tích hợp. Người phụ trách từng module ghi bằng chứng kiểm thử, cập nhật README và viết phần báo cáo của mình ngay trong PR. Hai ngày cuối dành cho đối chiếu, ghép bài và quay.

| Ngày | Kết quả cần trình diễn cuối ngày | Giờ nhóm |
| --- | --- | ---: |
| T2 · 21/12 | Chốt hợp đồng, có menu nội bộ, bảng dùng chung, API khán giả và tài khoản, chạy L2 trên Compose riêng. | 9 |
| T3 · 22/12 | Manager mở bán, staff dùng mã từ email soát thử trên cùng suất. Có báo cáo doanh thu đầu tiên và kiểm tra đăng nhập trên cloud. | 10 |
| T4 · 23/12 | Admin tạo phòng ba loại ghế. QR web khớp thư, guest nhận quyền quản lý vé. Kiểm tra tỷ lệ lấp đầy. | 10 |
| T5 · 24/12 | Chạy thủ công L1 và L5 từ dữ liệu mới. Có bảng điều khiển, quản lý người dùng và các test L2–L4. | 11 |
| T6 · 25/12 | Chốt hủy giao dịch, danh sách đặt chỗ, responsive, L1 và L5 tự động. Chạy CI, triển khai cùng commit rồi đóng băng tính năng. | 10 |
| T7 · 26/12 | **Mốc 3** · Kiểm tra cloud, Compose, 5 luồng, 9 nhóm bảo mật, hiệu năng và bằng chứng cho PDF. | 3 |
| CN · 27/12 | **Mốc 4** · Hoàn tất video, rà PDF, URL và quyền truy cập. | 2 |

**Điểm quyết định ngày 22/12.** Nếu đã dùng quá 19 giờ kế hoạch hoặc chưa soát được vé đầu tiên, so lại giờ từng người và phần còn thiếu. Ưu tiên dùng mẫu sơ đồ theo hàng, form dùng chung, quét bằng bàn phím và một dashboard có bảng số liệu. Giữ 5 giờ dự phòng cho lỗi chặn tích hợp. Nếu dự báo vẫn vượt 60 giờ, Trường báo rõ phần bắt buộc có nguy cơ trễ và đề xuất điều chỉnh với nhóm ngay trong ngày. Không tính màn hình chờ, mock hoặc ca bỏ qua là hoàn tất.

## 3. Các quyết định cần thống nhất khi bắt đầu

Các quy tắc dưới đây là đề xuất triển khai cho sprint, có thể điều chỉnh sau khi nhóm đối chiếu [đặc tả vận hành](web/checkin-datatable-spec.md), [cây route](frontend-route-tree.md) và [quy tắc hủy hiện tại](../services/api/src/lib/booking-helpers.ts).

- **Soát theo ghế.** Giữ POST `/api/v1/tickets/check-in`, bổ sung ngữ cảnh suất đang chọn vào schema hiện chỉ có mã vé. Tận dụng `booking_seats.checked_in_at` và `checked_in_by`. Cập nhật có điều kiện trong giao dịch. Hai lần quét đồng thời phải cho đúng một thành công. Danh sách khán giả lấy từ GET `/api/v1/showtimes/{showtimeId}/attendees` đề xuất, lọc và phân trang ở server.
- **Phạm vi và thời gian.** Đề xuất cho soát từ 30 phút trước giờ chiếu đến trước giờ kết thúc, khi suất đang mở bán hoặc đã bắt đầu. Vé không tồn tại hoặc ngoài rạp được phân quyền trả 404, sai suất trong cùng rạp trả 422, đã dùng hoặc không hợp lệ trả 409, sai vai trò trả 403, quá giới hạn trả 429. Đồng bộ OpenAPI và thông báo UI. Staff chỉ xem khán giả thuộc rạp của mình. Rà lại quyền staff trên GET `/bookings` khi đã có API khán giả.
- **Vé và hủy.** Dùng mã riêng cho từng ghế. Tra cứu chỉ bằng mã đặt chỗ phải che PII và không cấp QR vào rạp. Email quản lý cần bằng chứng riêng cho chủ vé. CSDL đang lưu dạng băm nên chốt cơ chế cấp liên kết có hạn lúc xác nhận, tránh vô hiệu hóa quyền của phiên đặt hiện tại. Chỉ hiện vé còn hiệu lực. Hủy giao dịch đang chờ đi qua payment và webhook. Hủy đơn đã xác nhận theo chính sách hiện có, mặc định trước suất ít nhất 2 giờ và chưa soát.
- **Báo cáo.** Đề xuất nhóm theo ngày chiếu giờ Việt Nam, tháng, rạp hoặc phim. Đếm mỗi ghế đã bán của đơn xác nhận một lần, gồm ghế đã soát. Loại đơn chờ, đã hủy, hết hạn và hoàn tiền. Tính tiền combo một lần theo đơn. Tỷ lệ lấp đầy bằng tổng ghế bán chia tổng sức chứa các suất mở bán, đã bắt đầu hoặc hoàn thành trong bộ lọc. Khi không có sức chứa, hiển thị trạng thái không có dữ liệu.
- **Mẫu đối soát.** Hai suất cùng phim tại cùng rạp có 10 và 20 ghế. Suất đầu bán một VIP 125.000 ₫ và một combo 95.000 ₫. Suất sau bán H7–H8 tổng 270.000 ₫. Kỳ vọng 2 đơn, 3 vé, 395.000 ₫ tiền ghế, 95.000 ₫ bắp nước, tổng 490.000 ₫, lấp đầy 10%. Hủy hợp lệ đơn đầu trước khi soát còn 2 vé, 270.000 ₫ và 6,67%. Thêm rạp thứ hai để kiểm tra phạm vi. Dùng suất riêng cho thử hủy và cho thử soát vì hai cửa sổ thời gian khác nhau.
- **Triển khai.** Dùng [Vercel và Render](deployment-cloud-architecture.md). Tách bí mật Docker, CI và cloud. Kiểm tra sớm F5 sau đăng nhập trên domain thực với cookie Strict, ưu tiên định tuyến API cùng site nếu cần. Kiểm tra liên kết xác thực, URL thanh toán công khai và SMTP thử nghiệm từ cloud. Chỉ dùng dữ liệu demo.

## 4. Nghiệm thu Mốc 3

| Luồng Playwright | Chủ trì | Bằng chứng bắt buộc |
| --- | --- | --- |
| L1 · Thiết lập | Tuấn · S3-25 | Admin tạo rạp, phòng và ghế thường/VIP/đôi, nhập thể loại, phim, giá, combo rồi lập lịch bằng giao diện. So sánh với sơ đồ và giá phía khách. |
| L2 · Đăng ký | Cường · S3-05 | Tài khoản mới, thư xác thực qua Mailpit, đăng nhập, F5 và lịch sử đặt vé. |
| L3 · Thành viên | Cường · S3-21 | Tìm và lọc, giữ ghế, combo, hồ sơ điền sẵn, thanh toán, QR web và email khớp từng ghế, lịch sử đúng giờ, hủy theo chính sách. |
| L4 · Khách vãng lai | Cường · S3-21 | Đặt khi chưa đăng nhập, nhận thư, tra cứu mã CNM-, xác minh khi hủy từ phiên mới. Thử thêm hủy ở bước thanh toán, vé bị hủy không còn dùng được. |
| L5 · Vận hành | Trường · S3-22 | Manager tạo và gán phòng, chuyển `draft → on_sale`, khách đặt, staff soát, chuyển `started → completed`. Từ chối soát lặp và khác rạp, kiểm tra thống kê. |

Dùng dữ liệu riêng từng test, giờ tương đối và các phiên trình duyệt cách ly. Không để L5 phụ thuộc vào đơn do L3 tạo. Chạy cả năm trên Compose rồi diễn tập trên cloud bằng tài khoản demo. Khi có sự cố, lưu commit, bước lỗi, kết quả mong đợi, ảnh hoặc trace đã che dữ liệu, người xử lý và lần chạy lại.

### Bảng bằng chứng bảo mật theo mục 3.1

| Nhóm | Chủ bằng chứng | Đầu ra cần đính vào báo cáo |
| --- | --- | --- |
| JWT | Tuấn | Kết quả kiểm tra thời hạn, chữ ký, issuer, audience, thuật toán và lưu trong bộ nhớ. |
| Refresh token | Tuấn | Cờ cookie, xoay vòng, phát hiện dùng lại và thu hồi sau đăng xuất, đổi mật khẩu hoặc khóa. |
| RBAC và sở hữu | Trường | Ca khác khách, khác rạp, sai vai trò trên vé, suất, soát và báo cáo. |
| Injection và XSS | Tuấn | Kiểm tra xác thực đầu vào, sắp xếp cho phép, tham số SQL, escape SSR và email. |
| CSRF và CORS | Vân | Bằng chứng Origin của refresh/logout, danh sách origin và phiên cloud. |
| Giới hạn tài nguyên | Trường | Kết quả giới hạn tần suất, body, phân trang, timeout và giữ ghế. |
| Xác thực liên dịch vụ | Cường | Kiểm tra API key, HMAC, thời điểm và trùng sự kiện, token dịch vụ Ed25519 đúng phạm vi. |
| Dữ liệu và HTTP | Phong | DTO cần thiết, che PII, phản hồi lỗi, no-store, HTTPS và header. Đối chiếu với Trường. |
| Bí mật và thư viện | Cường | Kết quả npm audit, kiểm tra log, bundle và các biến môi trường riêng. |

Mỗi nhóm ghi từng trường hợp theo đề, cách chạy, kết quả thực tế, file test và đường dẫn bằng chứng. Đánh dấu đạt, lỗi hoặc chưa chạy. Không sao chép token, mã vé thực hay thông tin đăng nhập vào báo cáo.

### Điều kiện hoàn tất

- Mỗi thay đổi tuân theo [CONTRIBUTING](../CONTRIBUTING.md). Chạy `npm run check`, `npm run build`, `npm test`, kiểm tra đặc tả sinh lại và `npm run lint:openapi`, CI và review xanh. Đồng bộ README module, schema, DTO và OpenAPI 3.1.
- Mỗi module hàm thuần có ít nhất 8 ca, mỗi endpoint chính có ca thành công và lỗi trên DB test. RTL cho form, SeatMap, AdminTable. Coverage API ≥ 60%. CI có kết quả Playwright 5/5 trên Compose và báo cáo coverage.
- Từ cấu hình local riêng, `docker compose up` phải tự tạo DB, migrate và seed. Kiểm tra 6 thành phần. SPA, Swagger và luồng nhận thư demo trên cloud truy cập được.
- Giao diện khách dùng được ở 360, 768, 1280 px và nội bộ từ 768 px. Đối chiếu WCAG AA, bàn phím, nhãn, lỗi, ảnh và xác nhận. Đo bundle đầu ≤ 250 KB gzip, API danh sách < 200 ms, ghế < 100 ms, Lighthouse desktop ≥ 80. Lưu số thật, EXPLAIN ANALYZE và phép so sánh CSR/SSR cùng điều kiện.

## 5. Hồ sơ nộp và việc ngoài ngân sách chính

**PDF** — Trường ghép giới thiệu, user story, use case, SOA, API, phân công, commit/PR, khó khăn và bài học. Tuấn góp ERD, truy vấn, bảo mật, kiểm thử và coverage. Vân góp cây route, component, sơ đồ Flux, state và CSR/SSR. Phong góp ảnh desktop/mobile và số liệu giao diện. Cường góp triển khai, CI, S2S và E2E.

**Video đề xuất 14 phút** — 0–1 giới thiệu bản cloud, 1–4 thiết lập, 4–5 đăng ký, 5–8 thành viên, 8–10 khách vãng lai, 10–13 vận hành, 13–14 báo cáo. Dành một phút dự phòng dưới giới hạn 15 phút. Kiểm tra quyền đọc repo, URL SPA, Swagger, PDF và video.

**Nếu còn giờ sau nghiệm thu**, ưu tiên cải thiện khôi phục giữ ghế sau F5, thông báo xung đột, nhất quán tìm kiếm không dấu và trường bắt buộc đăng ký. Nếu các lỗi này cản trở luồng chính, dùng dự phòng để xử lý ngay. Hoãn xuất Excel, quét camera, trình sửa sơ đồ kéo thả và các tính năng mở rộng trong đề. Nếu chưa đáp ứng yêu cầu bắt buộc, ghi rõ phần thiếu khi bàn giao.
