# Ranh giới CSR vs SSR & Thiết kế API Client (`SCRUM-27`)

Tài liệu quy định ranh giới giữa **Client-Side Rendering (CSR)** trên SPA `@ctbs/web` và **Server-Side Rendering (SSR)** trên `@ctbs/api`, tuân thủ [AGENT.md](../AGENT.md).

---

## 1. Phân tách trách nhiệm CSR vs SSR

| Tiêu chí | CSR (`apps/web` — React 19 SPA) | SSR (`services/api` — Express 5) |
| --- | --- | --- |
| **Phạm vi route** | Toàn bộ ứng dụng chính: `/`, `/movies`, `/showtimes`, `/booking/*`, `/tickets/lookup`, `/account/*`, `/staff/*`, `/manager/*`, `/admin/*`. | **Chỉ dùng cho trang chia sẻ**: `GET /share/movies/:idOrSlug` (đã gắn trong Sprint 1; Sprint 2 `S2-07` nối PostgreSQL thật và bổ sung `GET /share/showtimes/:showtimeId`). |
| **Cách render** | Vite + React 19 + React Router 8 Data Router (`createBrowserRouter`), tải dữ liệu JSON qua RESTful API. | Express 5 render chuỗi HTML5 hoàn chỉnh trên server, nhúng thẻ Open Graph (`og:title`, `og:description`, `og:image`, `og:url`) và nút CTA mở lại SPA. |
| **Lý do kiến trúc** | Tối ưu tương tác mượt mà (chọn ghế, đếm ngược, Flux state, tách bundle `lazy`), không dùng Next.js hay React Router chế độ framework SSR. | Giúp các công cụ xem trước liên kết (Facebook, Zalo, Telegram...) đọc được metadata phim mà không cần chạy JavaScript. |

---

## 2. An toàn bảo mật (XSS & Quản lý Token)

1. **Chống XSS trên trang SSR (`services/api/src/ssr/`):**
   - Mọi dữ liệu động (`title`, `synopsis`, `director`, `ageRating`, `cinemaName`, `screenName`, `idOrSlug`, `showtimeId`...) đều đi qua `escapeHtml(...)` trước khi nội suy vào HTML hoặc thuộc tính thẻ.
   - Mọi URL (`posterUrl`, `spaBaseUrl`, `shareUrl`) đều đi qua `sanitizeHttpUrl(...)` hoặc `resolveHttpUrl(...)` — chỉ cho phép giao thức `http:` / `https:` (hoặc đường dẫn gốc an toàn `/posters/...` resolve theo `spaBaseUrl`), chặn `javascript:`, `data:` và protocol-relative `//`.
   - Phản hồi SSR gắn header `Content-Type: text/html; charset=utf-8`, `X-Content-Type-Options: nosniff` và Helmet CSP (`script-src 'none'`).
2. **In-memory Token Interceptor trên SPA (`apps/web/src/lib/`):**
   - `auth-token-store.ts` giữ `accessToken` **thuần trong bộ nhớ JS** (`in-memory`), tuyệt đối **không** đọc/ghi `localStorage` hay `sessionStorage`.
   - `api-client.ts` tự động gắn header `Authorization: Bearer <token>`, gửi kèm `credentials: 'include'` cho cookie `HttpOnly` (`/auth/refresh`), và thực hiện **single-flight silent refresh** khi nhận mã `401` từ API.

---

## 3. Tích hợp vào Express App (`services/api`)

Router SSR đã được gắn trực tiếp vào `createApp()` trong [`services/api/src/app.ts`](../services/api/src/app.ts) và kết nối với PostgreSQL thông qua `createKnexShareRepository(options.database)`:

```ts
import { createKnexShareRepository } from './repositories/index.js';
import { createShareRouter } from './routes/share.js';

const shareRepository =
  options.shareRepository ??
  (options.database && isKnexClient(options.database)
    ? createKnexShareRepository(options.database)
    : undefined);

app.use(
  '/share',
  createShareRouter({
    ...(env.corsOrigins[0] ? { spaBaseUrl: env.corsOrigins[0] } : {}),
    ...(env.apiPublicUrl ? { publicBaseUrl: env.apiPublicUrl } : {}),
    ...(shareRepository ? { repository: shareRepository } : {}),
  }),
);
```

- `parseApiEnv` chuẩn hóa biến `CORS_ORIGIN` thành mảng `env.corsOrigins: string[]`, do đó `env.corsOrigins[0]` được truyền làm `spaBaseUrl` cho nút CTA mở lại SPA (`/movies/:movieId`, `/booking/:showtimeId/seats`).
- Khi cấu hình `API_PUBLIC_URL`, `og:url` luôn dùng origin chuẩn này (bỏ qua header `Host` / `X-Forwarded-Host`) và phản hồi `Cache-Control: public, max-age=60`; khi không cấu hình `API_PUBLIC_URL` (môi trường local dev), server dùng fallback theo `Host` nhưng đặt `Cache-Control: private, max-age=60` và `Vary: Host` để tránh cache poisoning trên proxy dùng chung.
- `createShareRouter` phục vụ hai route SSR `GET /share/movies/:idOrSlug` (kèm danh sách suất chiếu `on_sale` sắp tới, giờ `Asia/Ho_Chi_Minh` và giá VND) và `GET /share/showtimes/:showtimeId` (hiển thị chi tiết suất chiếu, giờ `Asia/Ho_Chi_Minh`, giá vé VND theo loại ghế và trả `404` HTML đã escape khi không tìm thấy).
- Kiểm thử đơn vị và tích hợp tại [`services/api/tests/ssr-share.test.ts`](../services/api/tests/ssr-share.test.ts) và [`services/api/tests/ssr-share.db.test.ts`](../services/api/tests/ssr-share.db.test.ts).

---

## 4. Đối chiếu CSR vs SSR trên cùng phim (`S3-32`)

Đo trực tiếp trên cùng bộ phim `SPIDER-MAN: BEYOND THE SPIDER-VERSE` (`id = 2f38267d-3081-4955-b8af-948552e77d18`) ở môi trường Docker Compose local (cùng điều kiện mạng loopback, không cache):

| Tiêu chí | CSR (`GET /movies/:id` — Vite SPA) | SSR (`GET /share/movies/:id` — Express 5) |
| --- | --- | --- |
| **HTML ban đầu từ server** | `630 B` (`0,40 KB` gzip) — chỉ có `<div id="root"></div>` và `<title>` mặc định | `3.846 B` HTML5 hoàn chỉnh — có sẵn tên phim, mô tả, giá từ `120.000 ₫`, thẻ `og:*` |
| **Tài nguyên cần tải để hiện nội dung** | `index.js` (`185,00 KB` gzip) + `rolldown-runtime.js` (`0,44 KB` gzip) + `index.css` (`12,36 KB` gzip) + `MovieDetailPage.js` (`4,54 KB` gzip) + `useQuery.js` (`2,95 KB` gzip) + `GET /api/v1/movies/:id` (`1.141 B` JSON, `3,2 ms`) | Không cần tải JS/React; trình duyệt hoặc bot mạng xã hội đọc ngay HTML trong `1` request |
| **Thời gian phản hồi server (TTFB / Total)** | API JSON: `3,1 ms` / `3,2 ms` (sau khi JS đã tải và hydrate) | HTML SSR: `43,2 ms` / `43,3 ms` (query PostgreSQL + render HTML) |
| **Đọc trước liên kết (Zalo/Facebook/SEO)** | Không đọc được metadata phim động nếu crawler không chạy JS | Đọc được ngay `<title>`, `og:title`, `og:description`, `og:image`, `og:url` |
