# Spec — Luồng đặt vé & tương tác SeatMap

> Phạm vi: `apps/web` — trang khách hàng. Trạng thái: **✅ đã dựng UI** · **🔲 cần làm khi nối API**.

## 1. Luồng các bước

```mermaid
flowchart LR
  A[Chọn rạp] --> B[Chọn phim & suất] --> C[1. Chọn ghế] --> D[2. Bắp nước] --> E[3. Xác nhận thông tin] --> F[4. Thanh toán] --> G[Thành công · Vé QR]
  E -. Chỉnh sửa ghế .-> C
  E -. Chỉnh sửa bắp nước .-> D
```

- Thanh **Stepper 4 bước** hiện từ trang Chọn ghế (`BOOKING_STEPS`). Bước đã qua = ✓ tím, bước hiện tại = số tím đậm.
- Nút **← Quay lại** luôn về đúng bước trước. Ghế, bắp nước và thông tin liên hệ đã nhập **được giữ nguyên** khi quay lại.

| Bước | Người dùng làm gì | Điều kiện đi tiếp | Ghi chú |
| --- | --- | --- | --- |
| Chọn rạp | Chọn 1 trong các cụm rạp | — | Lưới 1 / 2 / 3 cột theo màn hình |
| Chọn suất | Chọn ngày (5 ngày từ hôm nay), lọc theo tên/định dạng, bấm giờ chiếu | Suất chưa qua giờ | Suất đã qua: gạch ngang, không bấm được |
| 1. Chọn ghế | Bấm ghế trên SeatMap (mục 2) | ≥ 1 ghế | **Bắt đầu đếm ngược giữ ghế 10 phút** |
| 2. Bắp nước | `−` / `+` từng combo, lọc theo tab Một người / Hai người / Nhóm bạn | Không bắt buộc | Có nút "Bỏ qua chọn bắp nước" |
| 3. Xác nhận | Nhập họ tên, SĐT, email; xem lại đơn; nhập mã giảm giá | Đủ trường bắt buộc + tick đồng ý điều khoản | Khách vãng lai không cần tài khoản |
| 4. Thanh toán | Chọn Thẻ tín dụng / ATM / QR | Đã chọn phương thức | Cổng thanh toán giả lập (SePay) |
| Thành công | Xem vé điện tử theo từng ghế (QR + mã vé), tải vé | — | Mã vé dạng `AURA-0087-A05` |

### Giữ ghế (hold)

- Có **một mốc hết hạn chung** (`holdUntil = lúc vào bước Chọn ghế + 10 phút`). Chuyển qua lại giữa các bước **không reset** mốc này.
- Đồng hồ `mm:ss` hiện ở trang Ghế, Xác nhận và Thanh toán. Khi **còn dưới 60 giây**, đồng hồ chuyển sang chữ đỏ. ✅
- Hết giờ: nhả ghế, báo "Hết thời gian giữ ghế", đưa về bước Chọn ghế. 🔲

### Định dạng hiển thị (`lib/format.ts`, Intl `vi-VN`, `Asia/Ho_Chi_Minh`) ✅

| Loại | Ví dụ |
| --- | --- |
| Tiền | `95.000 ₫` |
| Ngày | `20/12/2026` |
| Giờ | `19:30` |
| Suất chiếu | `08:30 · Thứ Năm, 03/12/2026` |

## 2. SeatMap

### Bố cục phòng

```
                 ‿‿‿‿‿‿‿‿ MÀN HÌNH ‿‿‿‿‿‿‿‿
  A   12 11 10 09 08 07  ┊  06 05 04 03 02 01   A     ← Thường
  B   ...                ┊  ...                 B
  C   ...                ┊  ...                 C
  D   ...                ┊  ...                 D     ← VIP
  E   ...                ┊  ...                 E     ← VIP
  F   ...                ┊  ...                 F     ← Thường
  G   [12-11] [10-09] [08-07] [06-05] [04-03] [02-01] ← Ghế đôi
                         ┊ lối đi
```

- Số ghế đánh **từ phải sang trái**. Chữ hàng hiện ở cả hai bên.
- Mã ghế: `A05`. Ghế đôi được tính **1 đơn vị**: `G12-11`.

| Loại ghế | Hàng | Giá |
| --- | --- | --- |
| Thường | A, B, C, F | 55.000 ₫ |
| VIP | D, E | 65.000 ₫ |
| Đôi | G | 115.000 ₫ |

### Trạng thái ghế

| Trạng thái | Hiển thị | Bấm được? |
| --- | --- | --- |
| Trống | Ảnh `…-available` | ✅ → Đang chọn |
| Đang chọn | Ảnh `…-selected` (tím đậm) | ✅ → Trống |
| Đã bán | Ảnh `…-sold` (xám, dấu ✕), con trỏ `not-allowed` | ❌ (`disabled`) |
| Người khác đang giữ | Dùng ảnh Đã bán | ❌ 🔲 |

Ảnh: `/seats/{standard|vip|couple}-{available|selected|sold}.png`, có bản `@2x` và `@3x`.

### Tương tác

1. Bấm ghế trống để chọn, bấm lại để bỏ. Ghế được bấm có hiệu ứng `active:scale-95`.
2. **Tạm tính** cập nhật ngay theo tổng giá các ghế đang chọn.
3. Nút **Xác nhận chỗ ngồi** bị khóa (xám) khi chưa chọn ghế nào.
4. Chú thích (legend) hiện trạng thái và giá từng loại ghế.

### Quy tắc cần làm khi nối API 🔲

- **Không để trống ghế lẻ**: không cho chọn nếu sẽ để lại đúng 1 ghế trống kẹp giữa, hoặc 1 ghế trống sát lối đi hay mép hàng. Báo lỗi ngay tại SeatMap. Viết dạng hàm thuần, có unit test ≥ 8 case.
- **Đồng bộ trạng thái ghế**: gọi lại API trạng thái ghế định kỳ (TanStack Query `refetchInterval` ~5 giây).
  - Ghế vừa bị người khác lấy thì tự bỏ chọn và báo cho người dùng.
  - WebSocket là phần **mở rộng**.
- **Xung đột khi giữ ghế**: API trả `409` thì đánh dấu ghế đó là Đã bán, bỏ chọn và yêu cầu chọn lại.

### Responsive ✅

| Màn hình | Ghế thường | Ghế đôi | Ghi chú |
| --- | --- | --- | --- |
| < 768 px | 28 px | 60 px | Sơ đồ **cuộn ngang trong thẻ** |
| 768–1023 px | 36 px | 76 px | Vừa khít, không cần cuộn |
| ≥ 1024 px | 44 px | 92 px | Bố cục desktop gốc |

### Truy cập (a11y) ✅

- Mỗi ghế là một `<button>` có `aria-label="Ghế A05"`.
- `aria-pressed` cho biết ghế đang được chọn.
- Ghế đã bán dùng thuộc tính `disabled`.

### API component

```ts
<SeatMap rows={SeatRow[]} selectedSeats={Set<string>} onToggle={(seatId) => void} />
// SeatRow = { letter, type: 'standard' | 'vip', seats: { id, col, status }[] }
//         | { letter, type: 'couple', couples: { id, status }[] }
// status: 'available' | 'sold'
```

SeatMap chỉ hiển thị. Danh sách ghế đang chọn do trang cha giữ, nên khi quay lại bước này ghế đã chọn vẫn còn.
