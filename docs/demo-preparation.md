# Tài liệu Chuẩn bị Dữ liệu & Kịch bản Quay Video Demo – Sprint 3

Tài liệu này phục vụ buổi quay video demo (< 15 phút, khuyến nghị 14 phút) cho **Cinema Ticket Booking System (Aura Cinema)**. Không lưu mật khẩu production hoặc secrets thật trong tài liệu này.

---

## 1. Tài khoản Demo cần chuẩn bị

Mật khẩu của các tài khoản seed được lấy từ biến `SEED_DEMO_PASSWORD` trong môi trường demo cục bộ (`.env`) hoặc cấu hình demo riêng trên Cloud.

| Vai trò | Email đăng nhập | Mục đích trong video |
|---|---|---|
| **Admin** | `admin@cinema.local` | Thực hiện L1 (tạo rạp, phòng, thể loại, phim, giá, combo, suất chiếu) & xem báo cáo tổng |
| **Customer** | `customer@cinema.local` (hoặc tài khoản mới tạo ở L2) | Thực hiện L3 (đặt vé có đăng nhập, kiểm tra lịch sử & hủy vé) |
| **Guest** | Không cần tài khoản (nhập email sandbox nhận vé) | Thực hiện L4 (đặt vé vãng lai, tra cứu mã `CNM-`, hủy ở phiên ẩn danh) |
| **Manager** | `manager.langdaihoc@cinema.local` | Thực hiện L5 (tạo/mở bán suất chiếu `draft → on_sale → started → completed`, xem báo cáo cụm rạp) |
| **Staff** | `staff.langdaihoc@cinema.local` | Thực hiện L5 (soát vé QR tại rạp được gán, kiểm tra từ chối soát lặp & khác rạp) |

---

## 2. Dữ liệu & Email Sandbox cần kiểm tra trước khi quay

1. **Dữ liệu rạp & phim:**
   - Rạp/phòng có đủ 3 loại ghế: **Thường (`standard`)**, **VIP (`vip`)**, **Đôi (`couple`)**.
   - Phim đang chiếu (`now_showing`) và ít nhất 2 suất chiếu tương lai (1 suất đủ xa > 2 giờ để minh họa hủy vé L3/L4, 1 suất trong cửa sổ soát vé L5 hoặc tạo mới ở L1/L5).
   - Combo bắp nước đang kích hoạt (`active`) để chọn ở L4.
2. **Email Sandbox:**
   - **Local Docker Compose:** mở sẵn tab Mailpit tại `http://localhost:8025` (xóa bớt thư cũ để dễ theo dõi).
   - **Cloud:** mở sẵn inbox Mailtrap Sandbox tương ứng với `MAILTRAP_INBOX_ID` (chỉ quay sau khi khắc phục `REL-01` & `REL-02`).

---

## 3. Kịch bản Quay Video Demo (14 phút)

| Thời lượng | Phân đoạn | Tài khoản | Trang mở | Thao tác & Kết quả cần xuất hiện |
|---|---|---|---|---|
| **0:00 – 1:00** | **Giới thiệu hệ thống & kiến trúc** | — | Trang chủ SPA + Swagger `/docs/` | Giới thiệu Aura Cinema (React 19 SPA, 3 dịch vụ Express 5 API/Payment/Notification, PostgreSQL 17, Mailpit/Mailtrap) và 3 health endpoints `/health`. |
| **1:00 – 4:00** | **L1 – Admin thiết lập hệ thống** | `admin@cinema.local` | `/admin/cinemas`, `/admin/genres`, `/admin/movies`, `/admin/pricing`, `/admin/combos`, `/admin/showtimes` | Tạo rạp mới, phòng chiếu (3 loại ghế), thể loại, phim `now_showing`, bảng giá (Thường/VIP/Đôi), combo và suất chiếu mở bán. Mở `/showtimes` phía khách để đối chiếu sơ đồ ghế & giá vừa tạo. |
| **4:00 – 5:00** | **L2 – Đăng ký & xác thực email** | Tài khoản mới | `/register`, Mailpit/Mailtrap, `/login` | Đăng ký tài khoản mới → mở hộp thư sandbox bấm link xác thực → đăng nhập thành công → nhấn F5 kiểm tra giữ phiên và xem `/account/bookings`. |
| **5:00 – 8:00** | **L3 – Customer đặt vé** | `customer@cinema.local` | `/showtimes` → `/booking/:id/seats` → Checkout → Mailpit → `/account/bookings` | Chọn suất chiếu, thử quy tắc không để trống ghế lẻ, chọn ghế đôi + xác nhận thông tin tự điền sẵn → thanh toán thành công → đối chiếu QR web và email sandbox → xem lịch sử đặt vé & thử hủy vé hợp lệ. |
| **8:00 – 10:00** | **L4 – Guest đặt vé & tra cứu** | Không đăng nhập | `/showtimes` → Checkout → `/lookup` → Cửa sổ ẩn danh | Chọn ghế VIP + combo, kiểm tra tổng tiền → thanh toán (minh họa cả hủy ở bước thanh toán) → nhận email vé QR → mở cửa sổ ẩn danh tra cứu mã `CNM-` (thấy dữ liệu PII được che) → mở link quản lý từ email để hủy vé & xác nhận vé không còn dùng được. |
| **10:00 – 13:00** | **L5 – Vận hành & Soát vé** | `manager.langdaihoc@cinema.local` & `staff.langdaihoc@cinema.local` | `/ops/showtimes`, `/ops/check-in` | Manager tạo/mở bán suất (`draft → on_sale`), khách đặt vé → chuyển cửa sổ sang Staff soát mã QR từ email (thành công 1 lần, quét lại lần 2 bị từ chối `409`, thử khác rạp bị từ chối) → Manager chuyển `started → completed`. |
| **13:00 – 14:00** | **Báo cáo doanh thu & lấp đầy** | `manager.langdaihoc@cinema.local` / `admin@cinema.local` | `/ops/reports` / `/admin/reports` | Đối chiếu số vé bán, doanh thu ghế + combo và tỷ lệ lấp đầy khớp với các giao dịch vừa thực hiện và đơn đã hủy. |

---

## 4. Checklist nhanh trước khi bấm ghi hình

- [ ] Kiểm tra 3 service `/health` trả `200 OK` (trên môi trường sẽ quay: Local hoặc Cloud sau khi hết `no-deploy`).
- [ ] Dọn sạch thư cũ trong Mailpit (`http://localhost:8025`) hoặc Mailtrap Sandbox.
- [ ] Chuẩn bị sẵn 1 cửa sổ trình duyệt thường (Admin/Customer) và 1 cửa sổ ẩn danh (Guest/Staff) để tránh xung đột cookie.
- [ ] Không hiển thị file `.env` hoặc secrets trên màn hình khi quay.
