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
   - Mọi dữ liệu động (`title`, `synopsis`, `director`, `ageRating`, `idOrSlug`) đều đi qua `escapeHtml(...)` trước khi nội suy vào HTML hoặc thuộc tính thẻ.
   - Mọi URL (`posterUrl`, `spaBaseUrl`, `shareUrl`) đều đi qua `sanitizeHttpUrl(...)` — chỉ cho phép giao thức `http:` / `https:`, chặn `javascript:` và `data:`.
   - Phản hồi SSR gắn header `Content-Type: text/html; charset=utf-8` và `X-Content-Type-Options: nosniff`.
2. **In-memory Token Interceptor trên SPA (`apps/web/src/lib/`):**
   - `auth-token-store.ts` giữ `accessToken` **thuần trong bộ nhớ JS** (`in-memory`), tuyệt đối **không** đọc/ghi `localStorage` hay `sessionStorage`.
   - `api-client.ts` tự động gắn header `Authorization: Bearer <token>`, gửi kèm `credentials: 'include'` cho cookie `HttpOnly` (`/auth/refresh`), và thực hiện **single-flight silent refresh** khi nhận mã `401` từ API.

---

## 3. Tích hợp vào Express App (`services/api`)

Router SSR đã được gắn trực tiếp vào `createApp()` trong [`services/api/src/app.ts`](../services/api/src/app.ts) (merge qua PR #18):

```ts
import { createShareRouter } from './routes/share.js';

app.use(
  '/share',
  createShareRouter({
    ...(env.corsOrigins[0] ? { spaBaseUrl: env.corsOrigins[0] } : {}),
  }),
);
```

- `parseApiEnv` chuẩn hóa biến `CORS_ORIGIN` thành mảng `env.corsOrigins: string[]`, do đó `env.corsOrigins[0]` được truyền làm `spaBaseUrl` cho nút CTA mở lại SPA.
- `createShareRouter` hỗ trợ tham số tùy chọn `findMovie` (`MovieShareResolver`): mặc định hiện dùng `DEFAULT_SAMPLE_MOVIES` trong [`services/api/src/routes/share.ts`](../services/api/src/routes/share.ts) (và sẽ được nối với PostgreSQL thật kèm route `GET /share/showtimes/:showtimeId` ở task `S2-07`), đã được kiểm thử tích hợp tại [`services/api/tests/ssr-share.test.ts`](../services/api/tests/ssr-share.test.ts).
