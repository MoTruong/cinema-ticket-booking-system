# Ranh giới CSR vs SSR & Thiết kế API Client (`SCRUM-27`)

Tài liệu quy định ranh giới giữa **Client-Side Rendering (CSR)** trên SPA `@ctbs/web` và **Server-Side Rendering (SSR)** trên `@ctbs/api`, tuân thủ [AGENT.md](../AGENT.md).

---

## 1. Phân tách trách nhiệm CSR vs SSR

| Tiêu chí | CSR (`apps/web` — React 19 SPA) | SSR (`services/api` — Express 5) |
| --- | --- | --- |
| **Phạm vi route** | Toàn bộ ứng dụng chính: `/`, `/movies`, `/showtimes`, `/booking/*`, `/tickets/lookup`, `/account/*`, `/staff/*`, `/manager/*`, `/admin/*`. | **Chỉ dùng cho trang chia sẻ**: `GET /share/movies/:idOrSlug`. |
| **Cách render** | Vite + React 19 + React Router 8 Data Router (`createBrowserRouter`), tải dữ liệu JSON qua RESTful API. | Express 5 render chuỗi HTML5 hoàn chỉnh trên server, nhúng thẻ Open Graph (`og:title`, `og:description`, `og:image`, `og:url`) và nút CTA mở lại SPA. |
| **Lý do kiến trúc** | Tối ưu tương tác mượt mà (chọn ghế, đếm ngược, Flux state, tách bundle `lazy`), không dùng Next.js hay React Router chế độ framework SSR. | Giúp các công cụ xem trước liên kết (Facebook, Zalo, Telegram...) đọc được metadata phim mà không cần chạy JavaScript. |

---

## 2. An toàn bảo mật (XSS & Quản lý Token)

1. **Chống XSS trên trang SSR (`services/api/src/ssr/`):**
   - Mọi dữ liệu động (`title`, `synopsis`, `director`, `ageRating`, `idOrSlug`) đều đi qua `escapeHtml(...)` trước khi nội suy vào HTML hoặc thuộc tính thẻ.
   - Mọi URL (`posterUrl`, `spaBaseUrl`, `shareUrl`) đều đi qua `sanitizeHttpUrl(...)` — chỉ cho phép giao thức `http:` / `https:`, chặn `javascript:` và `data:`.
   - Phản hồi SSR gắn header `Content-Type: text/html; charset=utf-8` và `X-Content-Type-Options: nosniff`.
2. **In-memory Token Interceptor trên SPA (`apps/web/src/lib/`):**
   - `auth-token-store.ts` giữ `accessToken` **thuần trong bộ nhớ JS** (`in-memory`), tuyệt đối **không** đọc/ghi `localStorage` hay `sessionStorage`.
   - `api-client.ts` tự động gắn header `Authorization: Bearer <token>`, gửi kèm `credentials: 'include'` cho cookie `HttpOnly` (`/auth/refresh`), và thực hiện **single-flight silent refresh** khi nhận mã `401` từ API.

---

## 3. Tích hợp vào Express App (`services/api`)

Khi nhánh `feat/api-service-skeleton` được merge vào `main`, gắn router SSR vào `services/api/src/app.ts`:

```ts
import { createShareRouter } from './routes/share.js';

app.use('/share', createShareRouter({ spaBaseUrl: env.CORS_ORIGIN }));
```
