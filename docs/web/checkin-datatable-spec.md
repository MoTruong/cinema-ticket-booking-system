# Spec — Soát vé (staff) & DataTable quản trị (manager/admin)

> Phạm vi: `apps/web` — khu vực nội bộ. Trạng thái: **✅ đã dựng UI** · **🔲 cần làm**.
> Khu vực này chỉ cần dùng tốt **từ máy tính bảng (≥ 768 px)** trở lên.

## 1. Vai trò & menu

| Mục menu | Staff | Manager | Admin |
| --- | :-: | :-: | :-: |
| Soát vé | ✅ | ✅ | ✅ |
| Đặt chỗ | — | ✅ cụm mình | ✅ |
| Suất chiếu | — | ✅ cụm mình | ✅ |
| Cụm rạp, Phòng chiếu, Phim, Bảng giá, Người dùng | — | — | ✅ |

- Ô **Phạm vi** trên thanh công cụ:
  - Admin chọn được "Toàn chuỗi" hoặc từng rạp.
  - Manager và staff bị khóa ở cụm rạp của mình.
- Ẩn menu **chỉ để giao diện gọn**. Quyền thật do server kiểm tra (`authorize`, `scopeToCinema`). Truy cập tài nguyên của rạp khác thì server trả `404`.

## 2. Màn hình Soát vé 🔲

### Bố cục

```
┌ Sidebar ┬─────────────────────────────────────────────────────────┐
│ Soát vé │ [Suất chiếu ▾ Mẹ Mìn · P01 · 18:00]      Đã soát 42/96  │
│ ...     │ ┌──────────────────────────────────────┐ ┌────────────┐ │
│         │ │ 🔍 Quét hoặc nhập mã vé…     [Soát]  │ │ KẾT QUẢ    │ │
│         │ └──────────────────────────────────────┘ │ (thẻ màu)  │ │
│         │ Danh sách khán giả (DataTable — mục 3)   └────────────┘ │
└─────────┴─────────────────────────────────────────────────────────┘
```

### Cách soát

- Ô nhập mã **luôn được focus sẵn**.
- **Máy quét mã vạch/QR cắm USB** hoạt động như bàn phím: gõ mã rồi tự nhấn Enter, nên không cần code xử lý camera.
- Nhập tay cũng được, bấm Enter hoặc nút **Soát**.

```mermaid
flowchart LR
  S[Nhập / quét mã vé] --> API{POST soát vé}
  API -->|200| OK[🟢 Hợp lệ]
  API -->|409 đã soát| DUP[🟠 Đã soát lúc 17:52]
  API -->|422 sai suất / sai rạp| WRONG[🔴 Không thuộc suất này]
  API -->|404| NF[🔴 Không tìm thấy vé]
  OK & DUP & WRONG & NF --> R[Xóa ô nhập, focus lại, chờ vé tiếp]
```

### Thẻ kết quả

| Kết quả | Màu (tone `StatusBadge`) | Nội dung |
| --- | --- | --- |
| Hợp lệ | green | Ghế **A05 · VIP**, tên khách, phim, giờ chiếu |
| Đã soát | amber | Giờ soát lần trước, người soát |
| Sai suất / sai rạp | red | Suất và rạp thật của vé |
| Không tìm thấy | red | Mã vừa nhập |
| Soát quá nhanh (`429`) | amber | "Thao tác quá nhanh, thử lại sau vài giây" |

### Quy tắc soát vé

- Chỉ soát được vé **đã thanh toán**, thuộc suất trong cụm rạp của nhân viên.
- Thời điểm được soát: từ **30 phút trước giờ chiếu** đến khi suất kết thúc (đề xuất).
- Mỗi vé chỉ soát được **1 lần**. Soát thành công thì vé chuyển sang trạng thái "Đã soát".
- Bộ đếm **Đã soát x / y** cập nhật ngay sau mỗi lần soát thành công.

### Danh sách khán giả

Dùng lại DataTable ở mục 3:

| Cột | Nội dung |
| --- | --- |
| Mã vé | `AURA-0087-A05` |
| Ghế | A05 |
| Khách hàng | Tên khách |
| SĐT | Số điện thoại |
| Trạng thái | Badge `Chưa soát` / `Đã soát` |
| Giờ soát | Giờ đã soát |

Có thanh tìm kiếm theo mã vé, tên hoặc SĐT, và bộ lọc theo trạng thái.

## 3. DataTable (`components/admin/AdminTable.tsx`) ✅

### Cấu trúc

```
[Phạm vi ▾]                                     [⬇ Xuất Excel] [⬇ Xuất CSV]
┌────────────────────────────────────────────────────────────────────────┐
│ [🔍 Tìm kiếm…        ] [Lọc 1 ▾] [Lọc 2 ▾] [extra]       [+ Thêm …]    │
│ ┌ Cột 1 ─── Cột 2 ─── … ─── Trạng thái ── Thao tác ┐  ← header tím nhạt│
│ │ …          …            [● Badge]     Chỉnh sửa  │                   │
│ └──────────────────────────────────────────────────┘                   │
│ Hiển thị 1–5 trên 24 đơn        [5 dòng / trang ▾] [‹ Trước] 1 2 3 [Sau ›] │
└────────────────────────────────────────────────────────────────────────┘
```

### Props

| Prop | Bắt buộc | Ý nghĩa |
| --- | :-: | --- |
| `rows`, `rowKey` | ✅ | Dữ liệu và khóa của mỗi dòng |
| `columns` | ✅ | `{ header, render(row), className? }[]` |
| `unit` | ✅ | Đơn vị ở chân bảng: "đơn", "phim"… |
| `search` | | `{ placeholder, text(row) }`: chuỗi dùng để tìm |
| `selects` | | `{ label, options, get(row) }[]`: dropdown lọc |
| `extra` | | Phần tử chèn thêm vào hàng lọc (VD: chọn khoảng ngày) |
| `addLabel` | | Có giá trị thì hiện nút **+ Thêm …** |

### Hành vi

- **Tìm kiếm**: không phân biệt hoa thường, kiểu "chứa chuỗi".
- **Kết hợp lọc**: tìm kiếm **VÀ** mọi dropdown. Dropdown để trống nghĩa là "Tất cả".
- **Phân trang**: 5 / 10 / 20 dòng mỗi trang.
  - Đổi số dòng thì về trang 1.
  - Lọc làm số trang giảm thì tự kẹp về trang cuối.
- **Không có dữ liệu**: hiện "Không có dữ liệu phù hợp."
- **Badge trạng thái**: màu tự chọn theo nhãn.

  | Tone | Nhãn |
  | --- | --- |
  | 🟢 green | Đã thanh toán, Đang chiếu, Đang mở bán, Hoạt động… |
  | 🟠 amber | Chờ thanh toán, Sắp chiếu, Tạm đóng… |
  | 🔴 red | Đã hủy, Bảo trì, Đã khóa, Hết vé |
  | 🟣 purple | Đã hoàn tiền |

- Nút **Thêm / Chỉnh sửa / Xem chi tiết / Xuất file** hiện mới chỉ có giao diện. 🔲

### Các bảng đang dùng DataTable

| Mục | Cột chính | Bộ lọc |
| --- | --- | --- |
| Đặt chỗ | Mã đơn, Khách, Rạp/Suất, Số vé, Tổng tiền, Trạng thái | Tìm mã/tên/email · Rạp · Khoảng ngày · Trạng thái |
| Cụm rạp | Cụm rạp, Địa chỉ, Thành phố, Số phòng | Tìm tên/địa chỉ · Trạng thái |
| Phòng chiếu | Mã, Tên, Cụm rạp, Định dạng, Sức chứa | Tìm · Cụm rạp · Trạng thái |
| Phim | Phim, Thời lượng, Phân loại, Khởi chiếu | Tìm tên · Trạng thái |
| Suất chiếu | Phim, Rạp/Phòng, Ngày·Giờ, Định dạng, Đã bán | Tìm phim · Cụm rạp · Trạng thái |
| Bảng giá | Cụm rạp, Định dạng, Loại ghế, Áp dụng, Giá vé | Cụm rạp · Định dạng · Trạng thái |
| Người dùng | Họ tên, Email, SĐT, Vai trò, Ngày tạo | Tìm tên/email/SĐT · Vai trò · Trạng thái |

### Responsive ✅

| Màn hình | Sidebar | Hàng lọc | Bảng |
| --- | --- | --- | --- |
| 768–1023 px | Chỉ icon (có `aria-label`) | Tự xuống dòng | Mỗi ô 1 dòng, **cuộn ngang trong thẻ** |
| ≥ 1024 px | Icon + nhãn | 1 hàng | Bố cục đầy đủ |

### Khi nối API 🔲

- Chuyển lọc và phân trang **sang server**: `?q=&status=&page=&pageSize=` (giới hạn `pageSize ≤ 100`).
- Đồng bộ các tham số lên URL để F5 không mất bộ lọc.
- Đổi điều kiện lọc thì về trang 1.
- **Test component** (React Testing Library):
  - Tìm kiếm thu hẹp số dòng.
  - Lọc dropdown.
  - Đổi số dòng / trang.
  - Hiện trạng thái rỗng.
  - Nút Trước bị khóa ở trang 1.
