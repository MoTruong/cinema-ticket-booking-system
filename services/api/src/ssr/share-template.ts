import type { MovieStatus, ScreenFormat, SeatType, ShowtimeStatus } from '@ctbs/shared';
import { escapeHtml, resolveHttpUrl, sanitizeHttpUrl } from './escape-html.js';

export interface ShareMovieUpcomingShowtime {
  id: string;
  cinemaName: string;
  screenName: string;
  format: ScreenFormat;
  startsAt: string;
  minPriceVnd: number | null;
}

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
  castMembers?: string | null;
  language?: string | null;
  subtitle?: string | null;
  status?: MovieStatus;
  genres?: readonly string[];
  upcomingShowtimes?: readonly ShareMovieUpcomingShowtime[];
}

export interface ShareShowtimeData {
  id: string;
  movieId: string;
  movieSlug: string;
  movieTitle: string;
  movieSynopsis: string | null;
  movieAgeRating: string;
  movieDurationMinutes: number;
  moviePosterUrl: string | null;
  cinemaId: string;
  cinemaName: string;
  cinemaAddress: string;
  cinemaCity: string;
  screenName: string;
  format: ScreenFormat;
  startsAt: string;
  endsAt: string;
  status: ShowtimeStatus;
  minPriceVnd: number | null;
  seatPricesVnd?: Partial<Record<SeatType, number>>;
}

export interface ShareRenderOptions {
  spaBaseUrl: string;
  shareUrl: string;
}

const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';

const vndFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
});

const vnDateFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VN_TIMEZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const vnTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VN_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const vnWeekdayFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VN_TIMEZONE,
  weekday: 'long',
});

function parseDateValue(value: string | Date): Date | null {
  const parsed =
    typeof value === 'string'
      ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00+07:00` : value)
      : value;
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Format an integer VND amount using vi-VN currency formatting (e.g. `95.000 ₫`). */
export function formatVnd(amountVnd: number): string {
  return vndFormatter.format(amountVnd);
}

/** Format a date or timestamp in Asia/Ho_Chi_Minh (`DD/MM/YYYY`). */
export function formatVnDate(value: string | Date): string {
  const parsed = parseDateValue(value);
  if (!parsed) {
    return typeof value === 'string' ? value : '';
  }
  return vnDateFormatter.format(parsed);
}

/** Format a timestamp as 24-hour `HH:mm` in Asia/Ho_Chi_Minh. */
export function formatVnTime(value: string | Date): string {
  const parsed = parseDateValue(value);
  if (!parsed) {
    return typeof value === 'string' ? value : '';
  }
  return vnTimeFormatter.format(parsed);
}

/** Format a date or timestamp as Vietnamese weekday in Asia/Ho_Chi_Minh. */
export function formatVnWeekday(value: string | Date): string {
  const parsed = parseDateValue(value);
  if (!parsed) {
    return typeof value === 'string' ? value : '';
  }
  return vnWeekdayFormatter.format(parsed);
}

function getShowtimeStatusLabel(status: ShowtimeStatus): string {
  switch (status) {
    case 'on_sale':
      return 'Đang mở bán';
    case 'started':
      return 'Đang chiếu';
    case 'completed':
      return 'Đã kết thúc';
    case 'cancelled':
      return 'Đã hủy';
    case 'draft':
      return 'Sắp mở bán';
  }
}

const SEAT_TYPE_LABELS: ReadonlyArray<readonly [SeatType, string]> = [
  ['standard', 'Ghế Thường'],
  ['vip', 'Ghế VIP'],
  ['couple', 'Ghế Đôi (mỗi ghế)'],
];

/** Render a valid, XSS-escaped HTML5 SSR page with Open Graph tags for movie sharing. */
export function renderShareMovieHtml(movie: ShareMovieData, options: ShareRenderOptions): string {
  const safeTitle = escapeHtml(movie.title);
  const safeAge = escapeHtml(movie.ageRating);
  const baseSynopsis = movie.synopsis || 'Đặt vé xem phim trực tuyến nhanh chóng tại AURA Cinema.';
  const upcomingShowtimes = (movie.upcomingShowtimes ?? []).slice(0, 6);
  const lowestPriceVnd = upcomingShowtimes.reduce<number | null>((min, st) => {
    if (st.minPriceVnd === null) return min;
    return min === null ? st.minPriceVnd : Math.min(min, st.minPriceVnd);
  }, null);
  const ogDescriptionText =
    lowestPriceVnd !== null
      ? `${baseSynopsis} · Giá vé từ ${formatVnd(lowestPriceVnd)}`
      : baseSynopsis;

  const safeSynopsis = escapeHtml(baseSynopsis);
  const safeOgDescription = escapeHtml(ogDescriptionText);
  const safeDirector = escapeHtml(movie.director || 'Đang cập nhật');
  const safeReleaseDate = escapeHtml(formatVnDate(movie.releaseDate));
  const safeDuration = escapeHtml(movie.durationMinutes);
  const safeShareUrl = escapeHtml(sanitizeHttpUrl(options.shareUrl) ?? '');
  const spaBase = sanitizeHttpUrl(options.spaBaseUrl) ?? 'http://localhost:5173';
  const spaBaseNoSlash = spaBase.replace(/\/+$/, '');
  const safePosterUrl = resolveHttpUrl(movie.posterUrl, spaBase);
  const spaMovieUrl = escapeHtml(
    `${spaBaseNoSlash}/movies/${encodeURIComponent(movie.id || movie.slug)}`,
  );

  const ogImageMeta = safePosterUrl
    ? `\n    <meta property="og:image" content="${escapeHtml(safePosterUrl)}" />`
    : '';

  const posterBlock = safePosterUrl
    ? `<img src="${escapeHtml(safePosterUrl)}" alt="Poster ${safeTitle}" style="width:200px;height:300px;object-fit:cover;border-radius:10px;" />`
    : '';

  const genresBlock =
    movie.genres && movie.genres.length > 0
      ? `<p style="font-size:14px;margin:0 0 6px;"><strong>Thể loại:</strong> ${movie.genres.map((g) => escapeHtml(g)).join(', ')}</p>`
      : '';

  const castBlock = movie.castMembers
    ? `<p style="font-size:14px;margin:0 0 6px;"><strong>Diễn viên:</strong> ${escapeHtml(movie.castMembers)}</p>`
    : '';

  const priceSummaryBlock =
    lowestPriceVnd !== null
      ? `<p style="font-size:14px;margin:0 0 14px;color:#e9d5ff;"><strong>Giá vé từ:</strong> ${escapeHtml(formatVnd(lowestPriceVnd))}</p>`
      : '';

  const upcomingShowtimesBlock =
    upcomingShowtimes.length > 0
      ? `<section style="margin-top:24px;padding-top:18px;border-top:1px solid #282836;">
        <h2 style="margin:0 0 12px;font-size:16px;">Suất chiếu sắp tới (Asia/Ho_Chi_Minh)</h2>
        <div style="display:grid;gap:10px;">
          ${upcomingShowtimes
            .map((st) => {
              const safeStTime = escapeHtml(formatVnTime(st.startsAt));
              const safeStDate = escapeHtml(formatVnDate(st.startsAt));
              const safeCinema = escapeHtml(st.cinemaName);
              const safeScreen = escapeHtml(st.screenName);
              const safeFormat = escapeHtml(st.format);
              const safePrice =
                st.minPriceVnd !== null ? ` · Từ ${escapeHtml(formatVnd(st.minPriceVnd))}` : '';
              const bookingHref = escapeHtml(
                `${spaBaseNoSlash}/booking/${encodeURIComponent(st.id)}/seats`,
              );
              return `<a href="${bookingHref}" style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 14px;border-radius:10px;background:#1a1a24;border:1px solid #2e2e40;color:#f4f4f5;text-decoration:none;font-size:14px;">
                <span><strong>${safeStTime}</strong> · ${safeStDate} · ${safeCinema} (${safeScreen})</span>
                <span style="white-space:nowrap;color:#d8b4fe;font-weight:600;">${safeFormat}${safePrice}</span>
              </a>`;
            })
            .join('\n          ')}
        </div>
      </section>`
      : '';

  return `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle} (${safeAge}) — AURA Cinema</title>
    <meta property="og:type" content="video.movie" />
    <meta property="og:title" content="${safeTitle} (${safeAge}) — AURA Cinema" />
    <meta property="og:description" content="${safeOgDescription}" />${ogImageMeta}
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
          ${genresBlock}
          <p style="font-size:14px;margin:0 0 6px;"><strong>Đạo diễn:</strong> ${safeDirector}</p>
          ${castBlock}
          <p style="font-size:14px;margin:0 0 10px;"><strong>Thời lượng:</strong> ${safeDuration} phút · <strong>Khởi chiếu:</strong> ${safeReleaseDate}</p>
          ${priceSummaryBlock}
          <a href="${spaMovieUrl}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#6c3784;color:#fff;text-decoration:none;font-weight:600;">Đặt vé ngay trên AURA Cinema</a>
        </div>
      </div>
      ${upcomingShowtimesBlock}
    </main>
  </body>
</html>`;
}

/** Render a valid, XSS-escaped HTML5 SSR page with Open Graph tags for showtime sharing. */
export function renderShareShowtimeHtml(
  showtime: ShareShowtimeData,
  options: ShareRenderOptions,
): string {
  const safeMovieTitle = escapeHtml(showtime.movieTitle);
  const safeAge = escapeHtml(showtime.movieAgeRating);
  const safeDuration = escapeHtml(showtime.movieDurationMinutes);
  const safeFormat = escapeHtml(showtime.format);
  const safeCinemaName = escapeHtml(showtime.cinemaName);
  const safeCinemaAddress = escapeHtml(showtime.cinemaAddress);
  const safeCinemaCity = escapeHtml(showtime.cinemaCity);
  const safeScreenName = escapeHtml(showtime.screenName);
  const safeStatusLabel = escapeHtml(getShowtimeStatusLabel(showtime.status));

  const startTimeStr = formatVnTime(showtime.startsAt);
  const endTimeStr = formatVnTime(showtime.endsAt);
  const dateStr = formatVnDate(showtime.startsAt);
  const weekdayStr = formatVnWeekday(showtime.startsAt);

  const safeStartTime = escapeHtml(startTimeStr);
  const safeEndTime = escapeHtml(endTimeStr);
  const safeDate = escapeHtml(dateStr);
  const safeWeekday = escapeHtml(weekdayStr);

  const minPriceFormatted = showtime.minPriceVnd !== null ? formatVnd(showtime.minPriceVnd) : null;
  const safeMinPrice = minPriceFormatted ? escapeHtml(minPriceFormatted) : null;

  const baseSynopsis =
    showtime.movieSynopsis || 'Đặt vé xem phim trực tuyến nhanh chóng tại AURA Cinema.';
  const ogDescriptionRaw = `${startTimeStr} · ${dateStr} · ${showtime.cinemaName} (${showtime.screenName}, ${showtime.format})${minPriceFormatted ? ` · Giá vé từ ${minPriceFormatted}` : ''} — ${baseSynopsis}`;
  const safeOgDescription = escapeHtml(ogDescriptionRaw);
  const safeSynopsis = escapeHtml(baseSynopsis);

  const safeShareUrl = escapeHtml(sanitizeHttpUrl(options.shareUrl) ?? '');
  const spaBase = sanitizeHttpUrl(options.spaBaseUrl) ?? 'http://localhost:5173';
  const spaBaseNoSlash = spaBase.replace(/\/+$/, '');
  const safePosterUrl = resolveHttpUrl(showtime.moviePosterUrl, spaBase);
  const spaBookingUrl = escapeHtml(
    `${spaBaseNoSlash}/booking/${encodeURIComponent(showtime.id)}/seats`,
  );
  const spaMovieUrl = escapeHtml(
    `${spaBaseNoSlash}/movies/${encodeURIComponent(showtime.movieId || showtime.movieSlug)}`,
  );

  const ogImageMeta = safePosterUrl
    ? `\n    <meta property="og:image" content="${escapeHtml(safePosterUrl)}" />`
    : '';

  const posterBlock = safePosterUrl
    ? `<img src="${escapeHtml(safePosterUrl)}" alt="Poster ${safeMovieTitle}" style="width:200px;height:300px;object-fit:cover;border-radius:10px;" />`
    : '';

  const seatPriceEntries = SEAT_TYPE_LABELS.flatMap(([seatType, label]) => {
    const price = showtime.seatPricesVnd?.[seatType];
    if (price === undefined) return [];
    return [{ label, priceFormatted: formatVnd(price) }];
  });

  const pricingSection =
    safeMinPrice !== null || seatPriceEntries.length > 0
      ? `<div style="margin:12px 0 18px;padding:12px 14px;border-radius:10px;background:#1a1a24;border:1px solid #2e2e40;">
          ${safeMinPrice !== null ? `<p style="margin:0 0 6px;font-size:15px;color:#e9d5ff;"><strong>Giá vé từ:</strong> ${safeMinPrice}</p>` : ''}
          ${
            seatPriceEntries.length > 0
              ? `<p style="margin:0;font-size:13px;color:#d4d4d8;">${seatPriceEntries
                  .map(
                    ({ label, priceFormatted }) =>
                      `${escapeHtml(label)}: <strong>${escapeHtml(priceFormatted)}</strong>`,
                  )
                  .join(' · ')}</p>`
              : ''
          }
        </div>`
      : '';

  const primaryCta =
    showtime.status === 'on_sale'
      ? `<a href="${spaBookingUrl}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#6c3784;color:#fff;text-decoration:none;font-weight:600;">Chọn ghế &amp; Đặt vé ngay</a>`
      : `<a href="${spaMovieUrl}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#6c3784;color:#fff;text-decoration:none;font-weight:600;">Xem suất chiếu khác</a>`;

  return `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeMovieTitle} (${safeFormat}) — ${safeStartTime} ${safeDate} | AURA Cinema</title>
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${safeMovieTitle} (${safeFormat}) — ${safeStartTime} ${safeDate} | ${safeCinemaName}" />
    <meta property="og:description" content="${safeOgDescription}" />${ogImageMeta}
    <meta property="og:url" content="${safeShareUrl}" />
  </head>
  <body style="margin:0;background:#0b0b0f;color:#f4f4f5;font-family:system-ui,-apple-system,sans-serif;line-height:1.6;">
    <main style="max-width:760px;margin:40px auto;padding:24px;background:#131319;border:1px solid #282836;border-radius:14px;">
      <div style="display:flex;gap:24px;flex-wrap:wrap;align-items:flex-start;">
        ${posterBlock}
        <div style="flex:1;min-width:240px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <span style="display:inline-block;padding:2px 10px;border-radius:999px;background:#e11d48;color:#fff;font-size:12px;font-weight:700;">${safeAge}</span>
            <span style="display:inline-block;padding:2px 10px;border-radius:999px;background:#312e81;color:#e0e7ff;font-size:12px;font-weight:700;">${safeFormat}</span>
            <span style="display:inline-block;padding:2px 10px;border-radius:999px;background:#27272a;color:#e4e4e7;font-size:12px;font-weight:600;">${safeStatusLabel}</span>
          </div>
          <h1 style="margin:10px 0 8px;font-size:24px;">${safeMovieTitle}</h1>
          <p style="color:#a1a1aa;margin:0 0 12px;">${safeSynopsis}</p>
          <p style="font-size:14px;margin:0 0 6px;"><strong>Suất chiếu:</strong> ${safeStartTime} – ${safeEndTime} · ${safeWeekday}, ${safeDate} (GMT+7)</p>
          <p style="font-size:14px;margin:0 0 6px;"><strong>Rạp:</strong> ${safeCinemaName} · ${safeScreenName}</p>
          <p style="font-size:13px;color:#a1a1aa;margin:0 0 6px;">${safeCinemaAddress}, ${safeCinemaCity}</p>
          <p style="font-size:14px;margin:0 0 10px;"><strong>Thời lượng:</strong> ${safeDuration} phút</p>
          ${pricingSection}
          <div style="display:flex;gap:12px;flex-wrap:wrap;">
            ${primaryCta}
            <a href="${spaMovieUrl}" style="display:inline-block;padding:10px 18px;border-radius:8px;border:1px solid #3f3f46;color:#f4f4f5;text-decoration:none;font-weight:600;">Xem thông tin phim</a>
          </div>
        </div>
      </div>
    </main>
  </body>
</html>`;
}

/** Render an XSS-safe 404 HTML response when a shared movie or showtime is not found. */
export function renderShareNotFoundHtml(
  identifier: string,
  spaBaseUrl: string,
  kind: 'movie' | 'showtime' = 'movie',
): string {
  const safeId = escapeHtml(identifier);
  const spaBase = sanitizeHttpUrl(spaBaseUrl) ?? 'http://localhost:5173';
  const safeHome = escapeHtml(spaBase.replace(/\/+$/, '') + '/');
  const subjectTitle = kind === 'showtime' ? 'Không tìm thấy suất chiếu' : 'Không tìm thấy phim';
  const subjectLabel = kind === 'showtime' ? 'suất chiếu' : 'phim';

  return `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${subjectTitle} — AURA Cinema</title>
  </head>
  <body style="margin:0;background:#0b0b0f;color:#f4f4f5;font-family:system-ui,-apple-system,sans-serif;">
    <main style="max-width:520px;margin:60px auto;padding:24px;background:#131319;border:1px solid #282836;border-radius:14px;text-align:center;">
      <h1 style="margin:0 0 10px;font-size:20px;">Không tìm thấy nội dung chia sẻ</h1>
      <p style="color:#a1a1aa;font-size:14px;">Không tìm thấy ${subjectLabel} với mã <code>${safeId}</code>.</p>
      <a href="${safeHome}" style="display:inline-block;margin-top:12px;padding:9px 16px;border-radius:8px;background:#6c3784;color:#fff;text-decoration:none;font-weight:600;">Về trang chủ AURA Cinema</a>
    </main>
  </body>
</html>`;
}
