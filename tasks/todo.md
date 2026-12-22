# Backlog Sprint 3 · Aura Cinema

[Kế hoạch chung](../docs/sprint-3-plan.md) · [Lịch và điểm kiểm tra](plan.md)

Mỗi mục là một PR dự kiến. Mã S3 dùng để đối chiếu với tệp nhập Jira. Khi có mã thật, thay tên nhánh gợi ý theo [CONTRIBUTING](../CONTRIBUTING.md). Giờ bao gồm kiểm thử tại module, cập nhật tài liệu và review chéo. Phụ thuộc là điều kiện nghiệm thu, có thể làm trước theo hợp đồng đã thống nhất.

Phạm vi tệp rút gọn theo `apps/web/src`, `packages/shared/src` và `services/api/src`. Với API thay đổi hợp đồng, thêm reviewer FE hoặc BE bổ sung để có đủ hai phía. Mỗi việc áp dụng tiêu chí chung trong kế hoạch.

## Ngày 21/12/2026

### S3-01 · Danh sách khán giả theo suất

- [ ] **Trường** · 2h · Highest · Review bởi Tuấn · Không có phụ thuộc.
- **Nghiệm thu** — Bổ sung GET /showtimes/{showtimeId}/attendees theo ghế, lọc trạng thái và phân trang. Trả số đã soát trên tổng vé hợp lệ toàn suất, giới hạn đúng rạp.
- **Kiểm tra** — Supertest với hai rạp, ba ghế và pageSize=1. Kiểm tra tổng không đổi khi sang trang, rạp khác không thấy dữ liệu.
- **Phạm vi** — schemas/bookings.ts, registry.ts, routes/showtime-ops.ts, repositories, tests. Nhánh `feat/ops-attendees`.

### S3-02 · Điều hướng nội bộ theo vai trò

- [ ] **Vân** · 1h · Highest · Review bởi Phong · Không có phụ thuộc.
- **Nghiệm thu** — Nối OpsLayout với route lồng và menu dùng chung. Phân biệt phạm vi toàn chuỗi và một rạp. Chốt props bảng, mẫu form và cách gọi API với Phong.
- **Kiểm tra** — Đăng nhập ba vai trò, tải lại URL sâu. Customer vào /admin và staff vào /manager đều thấy 403.
- **Phạm vi** — routes/router.tsx, layouts/OpsLayout.tsx, hooks/use-ops.ts, tests. Nhánh `feat/ops-routing`.

### S3-03 · Bảng dữ liệu dùng chung cho vận hành

- [ ] **Phong** · 2h · Highest · Review bởi Vân · Không có phụ thuộc.
- **Nghiệm thu** — AdminTable nhận dữ liệu và tổng số từ server. Lọc, tìm kiếm, phân trang đồng bộ URL, đổi bộ lọc về trang 1. Có trạng thái tải, lỗi và rỗng.
- **Kiểm tra** — RTL kiểm tra tìm, lọc, đổi cỡ trang, khóa Trước, không có dòng. Dùng bàn phím ở 768 px, chỉ cuộn trong bảng.
- **Phạm vi** — components/admin/AdminTable.tsx, AdminTable.test.tsx, components/ui. Nhánh `feat/admin-table`.

### S3-04 · Quản lý tài khoản và phân quyền tại API

- [ ] **Tuấn** · 2h · Highest · Review bởi Trường · Không có phụ thuộc.
- **Nghiệm thu** — Khai báo và nối danh sách, tạo, cập nhật vai trò, rạp, trạng thái khóa cho admin. Staff và manager phải có rạp. Khóa tài khoản thu hồi các phiên theo chính sách.
- **Kiểm tra** — Supertest tạo nhân viên, đổi rạp, khóa rồi thử làm mới phiên. Kiểm tra thiếu rạp và người gọi sai vai trò bị từ chối.
- **Phạm vi** — schemas/auth.ts, registry.ts, routes, auth, tests. Nhánh `feat/admin-users-api`.

### S3-05 · Khởi chạy Compose sạch và khung Playwright

- [ ] **Cường** · 2h · Highest · Review bởi Trường · Không có phụ thuộc.
- **Nghiệm thu** — Thêm Playwright, lệnh chạy E2E và cấu hình CI. Tách môi trường local, sinh khóa thử, dùng PostgreSQL nội bộ, Mailpit và seed theo ngày. Viết ca đăng ký L2 làm mẫu.
- **Kiểm tra** — Khởi động trên volume mới, 6 thành phần khỏe, 3 job khởi tạo thành công. Chạy L2 đăng ký, xác thực qua Mailpit, đăng nhập và mở lịch sử.
- **Phạm vi** — docker-compose.yml, .github/workflows/ci.yml, playwright.config.ts, e2e, package.json. Nhánh `ci/compose-playwright`.

## Ngày 22/12/2026

### S3-06 · Soát một vé đúng một lần

- [ ] **Trường** · 2h · Highest · Review bởi Tuấn · Phụ thuộc S3-01.
- **Nghiệm thu** — Nối POST /tickets/check-in với suất đã chọn. Xác thực vai trò, rạp, thời gian, đơn đã xác nhận và trạng thái ghế. Ghi checked_in_at và checked_in_by trong giao dịch, có giới hạn tần suất.
- **Kiểm tra** — Supertest gửi đồng thời hai lượt cùng vé, đúng một 200 và một 409. Thử sai suất, khác rạp, đã hủy và chưa trả tiền. Hai ghế đôi được soát riêng.
- **Phạm vi** — schemas/bookings.ts, registry.ts, routes, repositories, tests. Nhánh `feat/ticket-check-in`.

### S3-07 · Tạo và vận hành suất chiếu trong đúng rạp

- [ ] **Vân** · 2h · Highest · Review bởi Phong · Phụ thuộc S3-02, S3-03.
- **Nghiệm thu** — Dùng API sẵn có để chọn phim, phòng, giờ và định dạng. Cho admin và manager tạo nháp, mở bán, bắt đầu, kết thúc. Danh sách công khai chỉ cho mua suất đang mở bán còn hạn.
- **Kiểm tra** — Tạo suất bằng UI, thử trùng giờ và chuyển trạng thái sai. Kiểm tra có thể mua sau mở bán, không mua sau khi bắt đầu.
- **Phạm vi** — pages/manager/ShowtimesPage.tsx, lib, hooks, routes, ShowtimesPage.tsx. Nhánh `feat/manage-showtimes`.

### S3-08 · Soát vé bằng Enter và cập nhật danh sách

- [ ] **Phong** · 2h · Highest · Review bởi Vân · Phụ thuộc S3-01, S3-02, S3-03, S3-06.
- **Nghiệm thu** — Hiện suất thuộc rạp, khán giả, bộ đếm và ô nhận mã từ bàn phím hoặc máy quét USB. Báo kết quả bằng chữ, đưa con trỏ về ô nhập và cập nhật danh sách sau thành công.
- **Kiểm tra** — Dùng hai vé cùng đơn. Nhấn Enter lần hai với cùng mã, bộ đếm không tăng. Lọc chưa soát và thử mã sai.
- **Phạm vi** — pages/staff, components/admin, hooks, routes/router.tsx, tests. Nhánh `feat/staff-check-in`.

### S3-09 · Doanh thu và số vé bán

- [ ] **Tuấn** · 2h · Highest · Review bởi Trường · Không có phụ thuộc.
- **Nghiệm thu** — Nối GET /reports/revenue theo schema có sẵn, lọc phim, rạp, thời gian Việt Nam. Tách tiền ghế, bắp nước và tổng. Manager chỉ đọc rạp của mình.
- **Kiểm tra** — Supertest đối chiếu bộ số liệu mẫu ở kế hoạch. Thử ngày giáp ranh, bộ lọc rạp khác và đơn hủy. Không nhân bản tiền combo khi nối bảng.
- **Phạm vi** — schemas/reports.ts, routes, repositories, app.ts, tests. Nhánh `feat/revenue-report`.

### S3-10 · Đưa bản thử lên Render và Vercel sớm

- [ ] **Cường** · 2h · Highest · Review bởi Trường · Phụ thuộc S3-05.
- **Nghiệm thu** — Dùng môi trường demo được cấp quyền. Cấu hình ba service và kết nối DB riêng, SMTP thử nghiệm, SPA, Swagger, URL thanh toán và webhook. Kiểm tra domain, cookie, CORS, HTTPS và cổng thực tế.
- **Kiểm tra** — Từ cửa sổ riêng trên cloud mở SPA, Swagger, đăng nhập, F5 vẫn còn phiên, nhận thư xác thực và thử một thanh toán giả lập. Ghi lỗi ngay nếu bị chặn.
- **Phạm vi** — docs/deployment-cloud-architecture.md, apps/web, services, .env.example. Nhánh `chore/cloud-preview`.

## Ngày 23/12/2026

### S3-11 · Tra cứu công khai và quyền quản lý vé khách

- [ ] **Trường** · 2h · Highest · Review bởi Cường · Phụ thuộc S3-06.
- **Nghiệm thu** — Giữ PII đã che. Tra bằng mã đơn không trả QR để vào rạp. Cấp quyền quản lý cho chủ vé qua thư khi thanh toán thành công, giữ tương thích phiên đặt hiện tại. QR riêng từng ghế, không suy ra từ mã đơn công khai.
- **Kiểm tra** — Supertest kiểm tra có và không có quyền, token sai, webhook lặp, mã hợp lệ và hủy theo chính sách. Không lưu token thô trong DB hoặc log.
- **Phạm vi** — lib/booking-helpers.ts, repositories/bookings.ts, routes/webhooks.ts, schemas/bookings.ts, tests. Nhánh `fix/guest-ticket-access`.

### S3-12 · QR thật và trạng thái vé mới nhất

- [ ] **Vân** · 2h · Highest · Review bởi Phong · Phụ thuộc S3-11.
- **Nghiệm thu** — Dùng một bộ mã hóa QR cho kết quả và chi tiết tài khoản, bỏ mã vạch minh họa. Khi vào lại, đọc trạng thái mới, chờ thông tin suất và chỉ hiển thị QR hợp lệ cho người có quyền.
- **Kiểm tra** — Giải mã QR web và đối chiếu từng ghế với email. Hủy rồi Back, F5, mở lại đơn đã hủy hoặc chờ tiền, không báo thành công hoặc lỗi ngày giờ.
- **Phạm vi** — BookingResultPage.tsx, CustomerBookingDetailPage.tsx, components/booking, booking-mappers.ts, package.json. Nhánh `fix/ticket-result`.

### S3-13 · Tạo cụm rạp, phòng và sơ đồ ghế

- [ ] **Phong** · 2h · Highest · Review bởi Vân · Phụ thuộc S3-02, S3-03.
- **Nghiệm thu** — Dùng POST rạp, POST phòng và PUT sơ đồ hiện có. Nhập sơ đồ theo hàng với mẫu thường, VIP, đôi. Xem trước sức chứa và xác nhận khi thay sơ đồ.
- **Kiểm tra** — Tạo một rạp và phòng mới, kiểm tra ghế đôi đủ cặp, không trùng mã. Tạo suất thử và so sánh sơ đồ khách thấy với dữ liệu đã lưu.
- **Phạm vi** — pages/admin/CinemasPage.tsx, pages/admin/RoomsPage.tsx, components/admin, lib, routes. Nhánh `feat/admin-cinema-layout`.

### S3-14 · Tỷ lệ lấp đầy từ số ghế bán được

- [ ] **Tuấn** · 2h · Highest · Review bởi Trường · Phụ thuộc S3-09.
- **Nghiệm thu** — Nối GET /reports/occupancy, thống nhất bộ lọc với doanh thu. Tính từ tổng số ghế bán được trên tổng sức chứa các suất thuộc phạm vi, gồm suất chưa bán ghế.
- **Kiểm tra** — Kiểm tra hai phòng khác sức chứa, suất 0 vé và tập rỗng. So sánh kết quả admin và manager trên hai rạp.
- **Phạm vi** — schemas/reports.ts, routes, repositories, tests, registry.ts. Nhánh `feat/occupancy-report`.

### S3-15 · Thư vé có thông tin quản lý và giờ Việt Nam

- [ ] **Cường** · 2h · Highest · Review bởi Trường · Phụ thuộc S3-11.
- **Nghiệm thu** — Nối dữ liệu từ API đến mẫu thư guest. Hiển thị giờ Việt Nam, mã CNM- đầy đủ, cách quản lý và QR cho từng ghế kể cả đơn 7–8 ghế. Thư thành viên không kèm quyền quản lý guest.
- **Kiểm tra** — Kiểm tra Mailpit, vé 19:30 hiển thị 19:30. Mở thư ở trình duyệt mới và đối chiếu số mã với số ghế. Kiểm tra thư gửi lại và giới hạn kích thước.
- **Phạm vi** — services/notification/src/templates.ts, services/notification/tests, schemas/internal.ts, routes/webhooks.ts. Nhánh `fix/notification-guest-ticket`.

## Ngày 24/12/2026

### S3-16 · Thông tin suất thống nhất trong danh sách đặt chỗ

- [ ] **Trường** · 2h · Highest · Review bởi Tuấn · Phụ thuộc S3-11.
- **Nghiệm thu** — Bổ sung phim, rạp, phòng, giờ suất vào GET /bookings cho khách và vận hành. Tải theo lô, giữ phân trang, lọc và quyền sở hữu. Bỏ dùng giờ tạo đơn thay giờ chiếu.
- **Kiểm tra** — Đơn tạo 09:01 cho suất 19:30 phải hiện 19:30 trên danh sách và chi tiết. Kiểm tra customer khác, manager khác rạp và danh sách nhiều đơn.
- **Phạm vi** — repositories/bookings.ts, schemas/bookings.ts, booking-mappers.ts, auth-types.ts, tests. Nhánh `fix/booking-showtime-summary`.

### S3-17 · Cấu hình phim và giá để bán suất mới

- [ ] **Vân** · 2h · Highest · Review bởi Phong · Phụ thuộc S3-02, S3-03.
- **Nghiệm thu** — Dùng form chung cho thể loại, phim, bảng giá và combo. Nối API đọc, tạo và cập nhật được hỗ trợ. Tải lại dữ liệu sau khi lưu, hiển thị lỗi cạnh trường.
- **Kiểm tra** — Tạo thể loại và phim, nhập giá theo loại ghế và combo. Lập lịch bằng màn hình quản lý rồi đối chiếu giá ở checkout.
- **Phạm vi** — pages/admin, components/admin, lib, hooks, routes/router.tsx. Nhánh `feat/admin-movies-pricing`.

### S3-18 · Dashboard cho admin và manager

- [ ] **Phong** · 2h · Highest · Review bởi Vân · Phụ thuộc S3-02, S3-03, S3-09, S3-14.
- **Nghiệm thu** — Dùng lại màn hình Recharts có số vé, tiền vé, tiền combo và tỷ lệ lấp đầy. Cho lọc phim, rạp, thời gian. Bổ sung bảng số liệu, trạng thái rỗng và lỗi.
- **Kiểm tra** — Đối chiếu số với API, đổi bộ lọc và F5. Manager không chọn được rạp khác. Mở ở 768 px và kiểm tra nhãn biểu đồ.
- **Phạm vi** — pages/manager/ReportsPage.tsx, components/admin, hooks, routes, apps/web/package.json. Nhánh `feat/reports-dashboard`.

### S3-19 · Quản lý người dùng trên web

- [ ] **Tuấn** · 2h · Highest · Review bởi Vân · Phụ thuộc S3-02, S3-03, S3-04.
- **Nghiệm thu** — Dùng AdminTable để tìm, tạo, đổi vai trò, gán cụm rạp và khóa hoặc mở tài khoản. Có xác nhận thao tác quan trọng. Tuấn làm trang riêng theo mẫu của Vân và Phong.
- **Kiểm tra** — Gán nhân viên vào rạp mới rồi đăng nhập đúng rạp. Khóa và kiểm tra phiên cũ. Kiểm tra lỗi thiếu cụm rạp.
- **Phạm vi** — pages/admin/UsersPage.tsx, components/admin, hooks, lib, routes. Nhánh `feat/admin-users`.

### S3-20 · Tra cứu và hủy từ phiên mới

- [ ] **Vân** · 1h · Highest · Review bởi Phong · Phụ thuộc S3-11, S3-15.
- **Nghiệm thu** — Sửa ví dụ CNM- kèm 8 ký tự, thống nhất đầu vào và tránh gọi POST hai lần khi đồng bộ URL. Nhận mã quản lý từ email, xác nhận hủy và cập nhật trạng thái.
- **Kiểm tra** — Nhập mã đầy đủ chỉ tạo một yêu cầu. Mở thư trong phiên mới, tra cứu che thông tin và hủy được trước hạn. Thử mã sai, thiếu quyền và quá hạn.
- **Phạm vi** — TicketLookupPage.tsx, hooks/use-ticket-lookup.ts, tests. Nhánh `fix/guest-lookup`.

### S3-21 · Playwright cho hai luồng mua vé

- [ ] **Cường** · 2h · Highest · Review bởi Trường · Phụ thuộc S3-05, S3-12, S3-15, S3-16, S3-20.
- **Nghiệm thu** — L3 kiểm tra hồ sơ điền sẵn, ghế đôi, thanh toán, email và lịch sử. L4 kiểm tra ghế VIP, combo, tra cứu che dữ liệu, mở email ở phiên mới và hủy. Dùng ngày động và đơn riêng từng lần chạy.
- **Kiểm tra** — Chạy L3 và L4 trên Compose. Kiểm tra ghế lẻ, hai phiên giữ cùng ghế, tổng tiền, QR và hành vi sau hủy. Chạy lại tại S3-31.
- **Phạm vi** — e2e/customer.spec.ts, e2e/guest.spec.ts, e2e/fixtures. Nhánh `test/customer-guest-booking`.

## Ngày 25/12/2026

### S3-22 · Playwright cho vận hành suất L5

- [ ] **Trường** · 1h · Highest · Review bởi Cường · Phụ thuộc S3-05, S3-06, S3-07, S3-08, S3-12, S3-21.
- **Nghiệm thu** — Manager tạo và mở bán, khách đặt, staff soát, manager chuyển started rồi completed. Tái sử dụng hàm đặt vé L3 và dữ liệu độc lập.
- **Kiểm tra** — Chạy L5 trên Compose, thử soát lại và soát từ rạp khác. Kiểm tra tổng lượt soát và trạng thái cuối.
- **Phạm vi** — e2e/operations.spec.ts, e2e/fixtures. Nhánh `test/showtime-operations`.

### S3-23 · Hủy giao dịch và giải phóng ghế

- [ ] **Vân** · 1h · Highest · Review bởi Phong · Phụ thuộc S3-12.
- **Nghiệm thu** — Dùng completePaymentCheckout với CANCELLED, chờ API xác nhận trạng thái webhook rồi mới rời luồng. Khi chưa rõ kết quả, báo đang xử lý và cho kiểm tra lại.
- **Kiểm tra** — Thử A6, bấm Hủy giao dịch, tra lại thấy hủy và phiên khác chọn được A6. Thử webhook chậm, không báo sai kết quả.
- **Phạm vi** — PaymentPage.tsx, lib/booking-api.ts, tests. Nhánh `fix/payment-cancel`.

### S3-24 · Lịch chiếu và chi tiết vé không tràn

- [ ] **Phong** · 1h · High · Review bởi Vân · Phụ thuộc S3-12.
- **Nghiệm thu** — Cho dải ngày cuộn trong vùng riêng. Dùng một cột khi thẻ chi tiết vé thiếu chỗ. Kiểm tra nhãn và thứ tự focus.
- **Kiểm tra** — Chụp 360, 768 và 1280 px, đo scrollWidth của trang không vượt viewport. Xem đủ ngày cuối và giờ chiếu trong chi tiết.
- **Phạm vi** — ShowtimesView.tsx, CustomerBookingDetailPage.tsx, AccountLayout.tsx. Nhánh `fix/responsive-showtimes`.

### S3-25 · Playwright thiết lập hệ thống L1

- [ ] **Tuấn** · 1h · Highest · Review bởi Cường · Phụ thuộc S3-05, S3-07, S3-13, S3-17.
- **Nghiệm thu** — Đăng nhập admin, tạo rạp, phòng, sơ đồ ba loại ghế, thể loại, phim, giá, combo và lập lịch qua UI. Dùng tên duy nhất để chạy lại được.
- **Kiểm tra** — Chạy L1 trên Compose, kiểm tra lịch vừa tạo và giá vé từng loại sau khi mở bán. Không thay bước tạo bằng dữ liệu seed.
- **Phạm vi** — e2e/admin-setup.spec.ts, e2e/fixtures. Nhánh `test/admin-setup`.

### S3-26 · Đưa bản tích hợp lên cloud

- [ ] **Cường** · 1h · Highest · Review bởi Trường · Phụ thuộc S3-10, S3-15.
- **Nghiệm thu** — Đưa bản tích hợp hiện có lên Vercel và Render. Cập nhật hướng dẫn local, URL SPA, Swagger, dữ liệu demo, cách nhận thư thử nghiệm và quy trình khôi phục.
- **Kiểm tra** — Dùng trình duyệt sạch kiểm tra link sâu, đăng nhập, F5, email và checkout. Ghi phiên bản và URL, không đưa bí mật vào README.
- **Phạm vi** — README.md, docs/deployment-cloud-architecture.md, .env.example. Nhánh `chore/cloud-release`.

### S3-27 · Rà soát API và hợp đồng bàn giao

- [ ] **Trường** · 1h · High · Review bởi Tuấn · Phụ thuộc S3-06, S3-09, S3-11, S3-14, S3-16.
- **Nghiệm thu** — Đối chiếu các route thực tế với OpenAPI, README module và ERD. Tổng hợp kiến trúc SOA, luồng webhook và các kỹ thuật xác thực giữa dịch vụ vào bản thảo.
- **Kiểm tra** — Sinh lại và lint đặc tả, kiểm tra diff sạch sau sinh. Đối chiếu Swagger và ví dụ API đã che dữ liệu.
- **Phạm vi** — packages/shared/openapi.json, services/api/openapi.yaml, docs, README module. Nhánh `docs/api-evidence`.

### S3-28 · Đặt chỗ của manager và admin

- [ ] **Vân** · 1h · Highest · Review bởi Phong · Phụ thuộc S3-03, S3-07, S3-16.
- **Nghiệm thu** — Dùng bảng chung để xem danh sách và chi tiết đặt chỗ theo suất, mã và trạng thái. Manager khóa rạp của mình, admin lọc toàn chuỗi.
- **Kiểm tra** — Đối chiếu cùng mã ở danh sách và chi tiết. Thử đổi rạp, chuyển trang và F5. Không lộ đơn ngoài phạm vi.
- **Phạm vi** — pages/manager/BookingsPage.tsx, hooks, routes, lib. Nhánh `feat/ops-booking-list`.

### S3-29 · Ổn định bố cục trang chủ khi chờ API

- [ ] **Phong** · 1h · High · Review bởi Vân · Phụ thuộc S3-24.
- **Nghiệm thu** — Giữ sẵn chiều cao vùng phim nổi bật và danh sách, giữ kích thước poster. Nút đặt vé đi đúng phim đang xem.
- **Kiểm tra** — Đo lại ba lần Lighthouse desktop trên bản build, mục tiêu từ 80. Ghi CLS từng lần và kiểm tra đặt vé giữ đúng phim.
- **Phạm vi** — HomePage.tsx, HomeView.tsx, MovieDetailPage.tsx. Nhánh `fix/home-layout-shift`.

### S3-30 · Đo truy vấn với dữ liệu mẫu

- [ ] **Tuấn** · 1h · High · Review bởi Trường · Phụ thuộc S3-14, S3-16.
- **Nghiệm thu** — Thu EXPLAIN ANALYZE trên DB thử cho lịch chiếu, ghế và báo cáo. Ghi dữ liệu, chỉ mục, số lần gọi và thời gian phản hồi.
- **Kiểm tra** — Đo 10 lần mỗi API, ghi trung vị và lớn nhất. Đối chiếu mục tiêu danh sách dưới 200 ms, ghế dưới 100 ms và ghi nhận truy vấn N+1 nếu có.
- **Phạm vi** — docs/database-erd.md, docs/performance.md. Nhánh `docs/db-performance`.

### S3-31 · Chốt bản kiểm thử tích hợp trước đóng băng

- [ ] **Cường** · 1h · Highest · Review bởi Trường · Phụ thuộc S3-19, S3-21, S3-22, S3-23, S3-24, S3-25, S3-26, S3-27, S3-28, S3-29, S3-30.
- **Nghiệm thu** — CI chạy Playwright L1–L5 trên Docker Compose với DB riêng theo PR. Lưu kết quả, coverage và lỗi đã làm sạch dữ liệu nhạy cảm. Ghi commit ứng viên.
- **Kiểm tra** — Kiểm tra 5 luồng không bỏ qua. Chạy lại L3–L4 sau sửa thanh toán, tra cứu. Đối chiếu CI và commit triển khai.
- **Phạm vi** — .github/workflows/ci.yml, playwright.config.ts, e2e. Nhánh `ci/full-e2e`.

## Ngày 26/12/2026

### S3-32 · Bằng chứng kiến trúc và chất lượng web

- [ ] **Vân** · 1h · High · Review bởi Phong · Phụ thuộc S3-29, S3-31.
- **Nghiệm thu** — Chốt route, component, Flux và nơi lưu state. Đo JS và CSS tải lần đầu, so sánh CSR với SSR cùng phim và điều kiện mạng. Thu ảnh, kiểm tra WCAG AA, bàn phím và biểu mẫu.
- **Kiểm tra** — Ghi dung lượng gzip tối đa 250 KB và kết quả Lighthouse. Đối chiếu ba kích thước khách và Ops từ 768 px. Đính kèm ảnh và phương pháp đo.
- **Phạm vi** — docs/frontend-route-tree.md, docs/csr-vs-ssr-boundary.md, phụ lục UI. Nhánh `docs/web-evidence`.

### S3-33 · Đối chiếu 9 nhóm bảo mật và kiểm thử

- [ ] **Tuấn** · 1h · High · Review bởi Trường · Phụ thuộc S3-19, S3-27, S3-30, S3-31.
- **Nghiệm thu** — Tổng hợp bằng chứng từ chủ từng module theo mục 3.1. Ghi đầu vào, kỳ vọng, kết quả, test và commit. Ghi lỗi còn mở cho từng hạng mục.
- **Kiểm tra** — Kiểm tra 9 dòng có kết quả thực, báo cáo coverage API từ 60%, không ghi đạt cho ca chưa chạy. Chuyển số liệu DB và bảng kiểm cho Trường.
- **Phạm vi** — docs/auth-rbac-architecture.md, phụ lục kiểm thử và bảo mật. Nhánh `docs/security-matrix`.

### S3-34 · Diễn tập trên cloud và nghiệm thu Mốc 3

- [ ] **Cường** · 1h · Highest · Review bởi Trường · Phụ thuộc S3-31.
- **Nghiệm thu** — Đối chiếu commit triển khai và CI. Chạy 5 luồng trên cloud, kiểm tra lại Compose từ cấu hình mẫu. Ghi các bước chuẩn bị dữ liệu cho buổi quay.
- **Kiểm tra** — Dùng phiên sạch mở SPA, Swagger, kiểm tra 3 health, thư sandbox và 5 luồng. Ghi rõ lỗi chặn và chạy lại luồng bị ảnh hưởng sau sửa.
- **Phạm vi** — README.md, biên bản nghiệm thu, kết quả CI. Nhánh `docs/release-check`.

## Ngày 27/12/2026

### S3-35 · Quay và kiểm tra video 5 luồng

- [ ] **Phong** · 1h · High · Review bởi Vân · Phụ thuộc S3-31, S3-34.
- **Nghiệm thu** — Quay bản triển khai đã diễn tập với dữ liệu demo. Hiện đủ vai trò, báo cáo và email QR. Không quay cấu hình bí mật hoặc dữ liệu thật.
- **Kiểm tra** — Xem lại âm thanh, chữ, đường dẫn và thời lượng tối đa 15 phút. Gửi đường dẫn nội bộ cho Trường trước khi chốt PDF.
- **Phạm vi** — Kịch bản, video demo. Nhánh `docs/demo-video`.

### S3-36 · Chốt PDF và bộ liên kết nộp

- [ ] **Trường** · 1h · High · Review bởi Tuấn · Phụ thuộc S3-27, S3-32, S3-33, S3-34, S3-35.
- **Nghiệm thu** — Ghép các phần đã viết từ từng PR. Hoàn thành phân tích, phân công, số liệu Git, bài học, nhận xét hạn chế. Đính kèm coverage và kết quả đo.
- **Kiểm tra** — Mở lại PDF, đối chiếu mục 4.1, kiểm tra quyền đọc repo của giảng viên, link SPA, Swagger, video và phiên bản demo. Bàn giao cho nhóm.
- **Phạm vi** — Báo cáo PDF, README.md, danh sách liên kết. Nhánh `docs/final-submission`.
