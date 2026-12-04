import { escapeHtml, sanitizeHttpUrl } from './escape-html.js';

export interface ShareMovieData {
  id: string;
  slug: string;
  title: string;
  synopsis: string | null;
  durationMinutes: number;
  ageRating: string;
  releaseDate: string;
  director: string | null;
  posterUrl: string | null;
}

export interface ShareRenderOptions {
  spaBaseUrl: string;
  shareUrl: string;
}

const vnDateFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function formatReleaseDate(dateStr: string): string {
  const parsed = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00+07:00` : dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return vnDateFormatter.format(parsed);
}

/** Render a valid, XSS-escaped HTML5 SSR page with Open Graph tags for movie sharing. */
export function renderShareMovieHtml(movie: ShareMovieData, options: ShareRenderOptions): string {
  const safeTitle = escapeHtml(movie.title);
  const safeAge = escapeHtml(movie.ageRating);
  const safeSynopsis = escapeHtml(
    movie.synopsis || 'Đặt vé xem phim trực tuyến nhanh chóng tại CineStar Vietnam.',
  );
  const safeDirector = escapeHtml(movie.director || 'Đang cập nhật');
  const safeReleaseDate = escapeHtml(formatReleaseDate(movie.releaseDate));
  const safeDuration = escapeHtml(movie.durationMinutes);
  const safeShareUrl = escapeHtml(sanitizeHttpUrl(options.shareUrl) ?? '');
  const safePosterUrl = sanitizeHttpUrl(movie.posterUrl);
  const spaBase = sanitizeHttpUrl(options.spaBaseUrl) ?? 'http://localhost:5173';
  const spaMovieUrl = escapeHtml(
    `${spaBase.replace(/\/+$/, '')}/movies/${encodeURIComponent(movie.slug || movie.id)}`,
  );

  const ogImageMeta = safePosterUrl
    ? `\n    <meta property="og:image" content="${escapeHtml(safePosterUrl)}" />`
    : '';

  const posterBlock = safePosterUrl
    ? `<img src="${escapeHtml(safePosterUrl)}" alt="Poster ${safeTitle}" style="width:200px;height:300px;object-fit:cover;border-radius:10px;" />`
    : '';

  return `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle} (${safeAge}) — CineStar Vietnam</title>
    <meta property="og:type" content="video.movie" />
    <meta property="og:title" content="${safeTitle} (${safeAge}) — CineStar Vietnam" />
    <meta property="og:description" content="${safeSynopsis}" />${ogImageMeta}
    <meta property="og:url" content="${safeShareUrl}" />
  </head>
  <body style="margin:0;background:#0b0b0f;color:#f4f4f5;font-family:system-ui,-apple-system,sans-serif;line-height:1.6;">
    <main style="max-width:760px;margin:40px auto;padding:24px;background:#131319;border:1px solid #282836;border-radius:14px;">
      <div style="display:flex;gap:24px;flex-wrap:wrap;align-items:flex-start;">
        ${posterBlock}
        <div style="flex:1;min-width:240px;">
          <span style="display:inline-block;padding:2px 10px;border-radius:999px;background:#e11d48;color:#fff;font-size:12px;font-weight:700;">${safeAge}</span>
          <h1 style="margin:10px 0 8px;font-size:24px;">${safeTitle}</h1>
          <p style="color:#a1a1aa;margin:0 0 12px;">${safeSynopsis}</p>
          <p style="font-size:14px;margin:0 0 6px;"><strong>Đạo diễn:</strong> ${safeDirector}</p>
          <p style="font-size:14px;margin:0 0 18px;"><strong>Thời lượng:</strong> ${safeDuration} phút · <strong>Khởi chiếu:</strong> ${safeReleaseDate}</p>
          <a href="${spaMovieUrl}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#e11d48;color:#fff;text-decoration:none;font-weight:600;">Đặt vé ngay trên CineStar</a>
        </div>
      </div>
    </main>
  </body>
</html>`;
}

/** Render an XSS-safe 404 HTML response when the shared movie is not found. */
export function renderShareNotFoundHtml(identifier: string, spaBaseUrl: string): string {
  const safeId = escapeHtml(identifier);
  const spaBase = sanitizeHttpUrl(spaBaseUrl) ?? 'http://localhost:5173';
  const safeHome = escapeHtml(spaBase.replace(/\/+$/, '') + '/');

  return `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Không tìm thấy phim — CineStar Vietnam</title>
  </head>
  <body style="margin:0;background:#0b0b0f;color:#f4f4f5;font-family:system-ui,-apple-system,sans-serif;">
    <main style="max-width:520px;margin:60px auto;padding:24px;background:#131319;border:1px solid #282836;border-radius:14px;text-align:center;">
      <h1 style="margin:0 0 10px;font-size:20px;">Không tìm thấy nội dung chia sẻ</h1>
      <p style="color:#a1a1aa;font-size:14px;">Không tìm thấy phim với mã <code>${safeId}</code>.</p>
      <a href="${safeHome}" style="display:inline-block;margin-top:12px;padding:9px 16px;border-radius:8px;background:#e11d48;color:#fff;text-decoration:none;font-weight:600;">Về trang chủ CineStar</a>
    </main>
  </body>
</html>`;
}
