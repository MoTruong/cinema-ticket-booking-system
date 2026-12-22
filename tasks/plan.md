# Điều phối Sprint 3 · 21–27/12/2026

[Kế hoạch và tiêu chí nghiệm thu](../docs/sprint-3-plan.md) · [Nội dung từng việc](todo.md)

Các ô dưới đây dành cho buổi tích hợp. Theo dõi trạng thái từng việc trong backlog hoặc trên Jira sau khi nhập. Mỗi mã trong bảng được rút gọn từ `S3-xx`. Giờ là giờ công của cả nhóm, chưa tính 5 giờ dự phòng.

| Ngày  | Trường           | Vân              | Phong            | Tuấn             | Cường            | Tổng |
| ----- | ---------------- | ---------------- | ---------------- | ---------------- | ---------------- | ---: |
| 21/12 | 01 (2h)          | 02 (1h)          | 03 (2h)          | 04 (2h)          | 05 (2h)          |   9h |
| 22/12 | 06 (2h)          | 07 (2h)          | 08 (2h)          | 09 (2h)          | 10 (2h)          |  10h |
| 23/12 | 11 (2h)          | 12 (2h)          | 13 (2h)          | 14 (2h)          | 15 (2h)          |  10h |
| 24/12 | 16 (2h)          | 17 (2h), 20 (1h) | 18 (2h)          | 19 (2h)          | 21 (2h)          |  11h |
| 25/12 | 22 (1h), 27 (1h) | 23 (1h), 28 (1h) | 24 (1h), 29 (1h) | 25 (1h), 30 (1h) | 26 (1h), 31 (1h) |  10h |
| 26/12 | —                | 32 (1h)          | —                | 33 (1h)          | 34 (1h)          |   3h |
| 27/12 | 36 (1h)          | —                | 35 (1h)          | —                | —                |   2h |

## Thứ tự tích hợp

- [ ] **21/12 · 01–03.** Vân chốt props bảng với Phong. Trường đưa ví dụ dữ liệu một suất có hai vé cho màn hình staff. Chốt trường chọn suất khi quét, mã lỗi và cách giới hạn rạp trước khi hai bên ghép chức năng.
- [ ] **21/12 · 04–05.** Tuấn chuẩn bị dữ liệu cho hai rạp và bốn tài khoản có vai trò. Cường chạy L2 trên Compose riêng, xác nhận máy kiểm thử không ghi vào Render.
- [ ] **22/12 · 06–08.** Manager tạo suất, mở bán và một khách mua vé. Dùng mã trong email để staff soát đúng một lần. Nếu màn hình chưa xong, thử API để khoanh vùng lỗi, giữ mốc giao diện ở trạng thái chưa đạt.
- [ ] **22/12 · 09–10.** Đối chiếu doanh thu và thử sớm môi trường cloud. Ghi thời gian đã dùng từng người. Nếu phần còn lại vượt khả năng, mở lại phân công ngay trong ngày.
- [ ] **23/12 · 11, 12, 15.** Thử hai phiên khách riêng. Email và web dùng cùng mã cho từng ghế. Sau hủy, khách không còn mã dùng được. Xác nhận mail không phụ thuộc phiên trình duyệt cũ.
- [ ] **23/12 · 13–14.** Tạo phòng có cả ghế đôi và kiểm tra mẫu số lấp đầy. Chuẩn bị dữ liệu màn hình biểu đồ.
- [ ] **24/12 · 16–18.** Người dùng nhìn thấy đúng phim và giờ. Admin tạo được phim, giá và combo. Dashboard hiển thị đúng ba chỉ số. Kiểm tra lại với hai rạp.
- [ ] **24/12 · 19–21.** Admin gán vai trò và khóa tài khoản. Chạy Playwright L2–L4. Nếu còn lỗi, ghi ca thất bại, chủ sở hữu và thời điểm kiểm tra lại.
- [ ] **25/12 · 22–23, 25.** Chạy L1, L5 bằng dữ liệu mới. Thử hủy trong lúc trả tiền, hủy sau thanh toán và soát lặp.
- [ ] **25/12 · 24, 28–29.** Kiểm tra lịch, chi tiết vé, danh sách đặt chỗ và độ ổn định trang chủ. Chụp ảnh so sánh trên ba chiều rộng. Lưu các lần đo.
- [ ] **25/12 · 26–27, 30.** Đối chiếu tài liệu API, chạy đo SQL và xác nhận bộ biến môi trường cho cloud. Ghi sẵn kịch bản, bảng bằng chứng và bản nháp PDF.
- [ ] **25/12 · 31.** Chọn commit sau khi tích hợp cả ba nhóm trên. Triển khai lại đúng commit này, kiểm tra CI và 5 E2E trên Compose. Đóng băng tính năng cuối ngày, liệt kê lỗi còn mở.
- [ ] **26/12 · 32–34.** Nghiệm thu Mốc 3 theo bảng trong kế hoạch. Chốt số đo, quyền truy cập và diễn tập trên cloud. Nếu sửa lỗi chặn, cập nhật mã commit, chạy lại kiểm thử và triển khai trước khi quay.
- [ ] **27/12 · 35–36.** Phong bàn giao video trước khi Trường chốt PDF. Kiểm tra liên kết từ cửa sổ riêng, xác minh quyền giảng viên và lưu bản cuối. Chỉ đánh dấu đã nộp khi có xác nhận thực tế.

## Khi chuyển sang Jira

Bản nhập cục bộ ở `docs-local/jira-sprint-3.csv` theo cấu trúc Sprint 2. Gồm 5 Epic và 36 Task. Không cộng giờ ở Epic. Story Points để trống cho tới khi nhóm ước lượng riêng.

1. Thử xem trước với UTF-8. Ánh xạ Issue Id và Parent Id để giữ quan hệ cha con, định dạng ngày `yyyy-MM-dd` và Original Estimate theo giờ. Assignee đang dùng bí danh TV1–TV5 như Sprint 2, cần ánh xạ tài khoản thật. Chọn sprint tương ứng trên bảng.
2. So sánh 36 Task và tổng 55h. Đối chiếu phụ thuộc trong Description để nối liên kết sau khi có khóa SCRUM thực tế. Số thứ tự CSV chỉ dùng khi nhập.
3. Theo dõi tiến độ ở một nơi sau khi nhập. Nhánh theo CONTRIBUTING, một người review chéo và CI xanh trước merge. Khi thay đổi hợp đồng, cần cả FE và BE review.
