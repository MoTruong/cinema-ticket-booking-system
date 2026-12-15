import knex, { type Knex } from 'knex';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { parseApiEnv } from '../src/config/env.js';
import { createLogger } from '../src/lib/logger.js';
import {
  createKnexShareRepository,
  isUuid,
  type ShareRepository,
} from '../src/repositories/share.js';
import { createShareRouter } from '../src/routes/share.js';
import { escapeHtml, resolveHttpUrl, sanitizeHttpUrl } from '../src/ssr/escape-html.js';
import {
  formatVnDate,
  formatVnd,
  formatVnTime,
  formatVnWeekday,
  renderShareMovieHtml,
  renderShareNotFoundHtml,
  renderShareShowtimeHtml,
  type ShareMovieData,
  type ShareShowtimeData,
} from '../src/ssr/share-template.js';

const MOVIE_ID = '55555555-5555-4555-8555-555555555501';
const SHOWTIME_ID = '77777777-7777-4777-8777-777777777701';

function createTestEnv(overrides?: Record<string, string | undefined>) {
  return parseApiEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    CORS_ORIGIN: 'http://localhost:5173',
    RATE_LIMIT_MAX: '1000',
    ...overrides,
  });
}

describe('SSR Share HTML escaping, URL sanitization & Vietnam formatting', () => {
  it('escapes HTML special characters in dynamic strings and safely handles nullish/numbers', () => {
    const payload = `<script>alert("xss")</script>'`;
    expect(escapeHtml(payload)).toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;&#39;');
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(127)).toBe('127');
  });

  it('allows only http/https URLs in sanitizeHttpUrl and blocks javascript:/data:/relative/protocol-relative URLs', () => {
    expect(sanitizeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeHttpUrl('JAVASCRIPT:alert(1)')).toBeNull();
    expect(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeHttpUrl('vbscript:msgbox(1)')).toBeNull();
    expect(sanitizeHttpUrl('file:///etc/passwd')).toBeNull();
    expect(sanitizeHttpUrl('ftp://example.com/file.jpg')).toBeNull();
    expect(sanitizeHttpUrl('//evil.example.com/poster.jpg')).toBeNull();
    expect(sanitizeHttpUrl('/posters/local.jpg')).toBeNull();
    expect(sanitizeHttpUrl('   ')).toBeNull();
    expect(sanitizeHttpUrl(null)).toBeNull();

    expect(sanitizeHttpUrl('https://cdn.example.com/poster.jpg')).toBe(
      'https://cdn.example.com/poster.jpg',
    );
    expect(sanitizeHttpUrl('  http://localhost:5173/posters/movie.jpg  ')).toBe(
      'http://localhost:5173/posters/movie.jpg',
    );
  });

  it('resolves safe root-relative paths against spaBaseUrl while rejecting unsafe URLs', () => {
    expect(resolveHttpUrl('/posters/trai-giam-hanh-phuc.jpg', 'http://localhost:5173')).toBe(
      'http://localhost:5173/posters/trai-giam-hanh-phuc.jpg',
    );
    expect(resolveHttpUrl('https://cdn.example.com/poster.jpg', 'http://localhost:5173')).toBe(
      'https://cdn.example.com/poster.jpg',
    );
    expect(resolveHttpUrl('javascript:alert(1)', 'http://localhost:5173')).toBeNull();
    expect(resolveHttpUrl('data:image/svg+xml,<svg/>', 'http://localhost:5173')).toBeNull();
    expect(resolveHttpUrl('//evil.example.com/a.jpg', 'http://localhost:5173')).toBeNull();
    expect(resolveHttpUrl('/\\evil.example.com/a.jpg', 'http://localhost:5173')).toBeNull();
    expect(resolveHttpUrl('/posters/a.jpg', 'javascript:alert(1)')).toBeNull();
  });

  it('formats VND currency and Asia/Ho_Chi_Minh date/time/weekday accurately across UTC day rollover', () => {
    expect(formatVnd(95000)).toBe('95.000\u00a0₫');
    expect(formatVnd(155000)).toBe('155.000\u00a0₫');

    expect(formatVnDate('2026-12-20T12:30:00.000Z')).toBe('20/12/2026');
    expect(formatVnTime('2026-12-20T12:30:00.000Z')).toBe('19:30');
    expect(formatVnWeekday('2026-12-20T12:30:00.000Z')).toBe('Chủ Nhật');

    // 17:00 UTC is 00:00 next calendar day in Asia/Ho_Chi_Minh (+07:00)
    expect(formatVnDate('2026-12-20T17:00:00.000Z')).toBe('21/12/2026');
    expect(formatVnTime('2026-12-20T17:00:00.000Z')).toBe('00:00');
    expect(formatVnWeekday('2026-12-20T17:00:00.000Z')).toBe('Thứ Hai');

    expect(formatVnDate('2026-12-25')).toBe('25/12/2026');
    expect(formatVnDate('not-a-date')).toBe('not-a-date');
  });

  it('renders valid HTML5 movie share page with OG tags, genres, VN showtimes, VND price, and XSS escaping', () => {
    const html = renderShareMovieHtml(
      {
        id: MOVIE_ID,
        slug: 'test-movie',
        title: 'Phim <script>alert(1)</script>',
        synopsis: 'Mô tả "nguy hiểm" & <b>bold</b>',
        durationMinutes: 120,
        ageRating: 'T16',
        releaseDate: '2026-12-20',
        director: 'Đạo diễn <img src=x onerror=alert(1)>',
        castMembers: 'Diễn viên <svg onload=alert(1)>',
        genres: ['Hài <script>', 'Tình cảm'],
        posterUrl: 'javascript:alert(1)',
        upcomingShowtimes: [
          {
            id: SHOWTIME_ID,
            cinemaName: 'AURA <script>Làng Đại Học</script>',
            screenName: 'Phòng "01"',
            format: '2D',
            startsAt: '2026-12-20T12:30:00.000Z',
            minPriceVnd: 90000,
          },
        ],
      },
      {
        spaBaseUrl: 'http://localhost:5173',
        shareUrl: 'https://api.example.com/share/movies/test-movie',
      },
    );

    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<meta property="og:type" content="video.movie" />');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&quot;nguy hiểm&quot; &amp; &lt;b&gt;bold&lt;/b&gt;');
    expect(html).toContain('&lt;svg onload=alert(1)&gt;');
    expect(html).toContain('Hài &lt;script&gt;, Tình cảm');
    expect(html).toContain('19:30');
    expect(html).toContain('20/12/2026');
    expect(html).toContain('90.000\u00a0₫');
    expect(html).toContain(`http://localhost:5173/movies/${MOVIE_ID}`);
    expect(html).toContain(`http://localhost:5173/booking/${SHOWTIME_ID}/seats`);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('javascript:alert(1)');
    expect(html).not.toContain('<meta property="og:image"');
  });

  it('resolves root-relative movie poster paths against spaBaseUrl for og:image and img src', () => {
    const html = renderShareMovieHtml(
      {
        id: MOVIE_ID,
        slug: 'trai-giam-hanh-phuc',
        title: 'Trại Giam Hạnh Phúc',
        synopsis: 'Tóm tắt phim',
        durationMinutes: 127,
        ageRating: 'T16',
        releaseDate: '2026-11-28',
        director: 'Trung Lùn',
        posterUrl: '/posters/trai-giam-hanh-phuc.jpg',
      },
      {
        spaBaseUrl: 'https://aura.example.com/',
        shareUrl: 'https://api.aura.example.com/share/movies/trai-giam-hanh-phuc',
      },
    );

    expect(html).toContain(
      '<meta property="og:image" content="https://aura.example.com/posters/trai-giam-hanh-phuc.jpg" />',
    );
    expect(html).toContain(
      '<img src="https://aura.example.com/posters/trai-giam-hanh-phuc.jpg" alt="Poster Trại Giam Hạnh Phúc"',
    );
  });

  it('renders valid HTML5 showtime share page with Asia/Ho_Chi_Minh time, VND seat prices, and XSS escaping', () => {
    const showtime: ShareShowtimeData = {
      id: SHOWTIME_ID,
      movieId: MOVIE_ID,
      movieSlug: 'con-mat-thu-ba',
      movieTitle: 'Con Mắt <script>alert("title")</script>',
      movieSynopsis: 'Tóm tắt "nội dung" & <i>tag</i>',
      movieAgeRating: 'T18',
      movieDurationMinutes: 124,
      moviePosterUrl: 'data:text/html,<script>alert(1)</script>',
      cinemaId: '11111111-1111-4111-8111-111111111101',
      cinemaName: 'AURA <img src=x onerror=alert(1)>',
      cinemaAddress: 'Khu phố 6 & "Thủ Đức"',
      cinemaCity: 'TP. Hồ Chí Minh',
      screenName: 'Phòng <b>IMAX</b>',
      format: 'IMAX',
      startsAt: '2026-12-20T12:30:00.000Z',
      endsAt: '2026-12-20T14:34:00.000Z',
      status: 'on_sale',
      minPriceVnd: 170000,
      seatPricesVnd: {
        standard: 170000,
        vip: 190000,
        couple: 200000,
      },
    };

    const html = renderShareShowtimeHtml(showtime, {
      spaBaseUrl: 'http://localhost:5173',
      shareUrl: `https://api.example.com/share/showtimes/${SHOWTIME_ID}`,
    });

    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<meta property="og:type" content="website" />');
    expect(html).toContain('19:30 – 21:34');
    expect(html).toContain('Chủ Nhật, 20/12/2026 (GMT+7)');
    expect(html).toContain('170.000\u00a0₫');
    expect(html).toContain('190.000\u00a0₫');
    expect(html).toContain('200.000\u00a0₫');
    expect(html).toContain('Đang mở bán');
    expect(html).toContain(`http://localhost:5173/booking/${SHOWTIME_ID}/seats`);
    expect(html).toContain(`http://localhost:5173/movies/${MOVIE_ID}`);
    expect(html).toContain('&lt;script&gt;alert(&quot;title&quot;)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('data:text/html');
    expect(html).not.toContain('<meta property="og:image"');
  });

  it('uses movie fallback CTA when showtime status is not on_sale', () => {
    const html = renderShareShowtimeHtml(
      {
        id: SHOWTIME_ID,
        movieId: MOVIE_ID,
        movieSlug: 'me-min',
        movieTitle: 'Mẹ Mìn',
        movieSynopsis: null,
        movieAgeRating: 'T18',
        movieDurationMinutes: 113,
        moviePosterUrl: '/posters/me-min.jpg',
        cinemaId: '11111111-1111-4111-8111-111111111101',
        cinemaName: 'AURA Làng Đại Học',
        cinemaAddress: 'Khu phố 6',
        cinemaCity: 'TP. Hồ Chí Minh',
        screenName: 'Phòng 01',
        format: '2D',
        startsAt: '2026-12-20T12:30:00.000Z',
        endsAt: '2026-12-20T14:23:00.000Z',
        status: 'completed',
        minPriceVnd: null,
      },
      {
        spaBaseUrl: 'http://localhost:5173',
        shareUrl: `https://api.example.com/share/showtimes/${SHOWTIME_ID}`,
      },
    );

    expect(html).toContain('Đã kết thúc');
    expect(html).toContain('Xem suất chiếu khác');
    expect(html).not.toContain('/booking/');
  });

  it('renders escaped 404 SSR HTML for both missing movies and missing showtimes', () => {
    const movie404 = renderShareNotFoundHtml(
      '<img src=x onerror=alert(1)>',
      'http://localhost:5173',
      'movie',
    );
    expect(movie404).toContain('Không tìm thấy phim');
    expect(movie404).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(movie404).not.toContain('<img src=x');

    const showtime404 = renderShareNotFoundHtml(
      '"><script>alert(1)</script>',
      'http://localhost:5173',
      'showtime',
    );
    expect(showtime404).toContain('Không tìm thấy suất chiếu');
    expect(showtime404).toContain('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(showtime404).not.toContain('<script>');
  });
});

describe('Share repository guards & SSR Express routes', () => {
  it('validates UUID format and short-circuits empty/non-UUID repository queries without hitting DB', async () => {
    expect(isUuid(MOVIE_ID)).toBe(true);
    expect(isUuid('trai-giam-hanh-phuc')).toBe(false);
    expect(isUuid('<script>alert(1)</script>')).toBe(false);

    const dbSpy = vi.fn();
    const repo = createKnexShareRepository(dbSpy as unknown as Knex);

    expect(await repo.findMovieByIdOrSlug('   ')).toBeNull();
    expect(await repo.findShowtimeById('not-a-uuid')).toBeNull();
    expect(await repo.findShowtimeById('<script>alert(1)</script>')).toBeNull();
    expect(dbSpy).not.toHaveBeenCalled();
  });

  it('returns 404 when createApp has no database or shareRepository (no hardcoded fallback movies)', async () => {
    const app = createApp({
      env: createTestEnv(),
      logger: createLogger({ level: 'silent' }),
    });

    const res = await request(app).get('/share/movies/hanh-trinh-ngan-ha');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('serves /share/movies/:idOrSlug and /share/showtimes/:showtimeId from ShareRepository with CSP & canonical og:url', async () => {
    const sampleMovie: ShareMovieData = {
      id: MOVIE_ID,
      slug: 'trai-giam-hanh-phuc',
      title: 'Trại Giam Hạnh Phúc <script>alert(1)</script>',
      synopsis: 'Tóm tắt "hay"',
      durationMinutes: 127,
      ageRating: 'T16',
      releaseDate: '2026-11-28',
      director: 'Trung Lùn',
      posterUrl: '/posters/trai-giam-hanh-phuc.jpg',
      upcomingShowtimes: [
        {
          id: SHOWTIME_ID,
          cinemaName: 'AURA Làng Đại Học',
          screenName: 'Phòng 01',
          format: '2D',
          startsAt: '2026-12-20T12:30:00.000Z',
          minPriceVnd: 90000,
        },
      ],
    };

    const sampleShowtime: ShareShowtimeData = {
      id: SHOWTIME_ID,
      movieId: MOVIE_ID,
      movieSlug: 'trai-giam-hanh-phuc',
      movieTitle: 'Trại Giam Hạnh Phúc',
      movieSynopsis: 'Tóm tắt phim',
      movieAgeRating: 'T16',
      movieDurationMinutes: 127,
      moviePosterUrl: 'https://cdn.example.com/poster.jpg',
      cinemaId: '11111111-1111-4111-8111-111111111101',
      cinemaName: 'AURA Làng Đại Học',
      cinemaAddress: 'Khu phố 6, Thủ Đức',
      cinemaCity: 'TP. Hồ Chí Minh',
      screenName: 'Phòng 01',
      format: '2D',
      startsAt: '2026-12-20T12:30:00.000Z',
      endsAt: '2026-12-20T14:37:00.000Z',
      status: 'on_sale',
      minPriceVnd: 90000,
      seatPricesVnd: {
        standard: 90000,
        vip: 110000,
        couple: 120000,
      },
    };

    const shareRepository: ShareRepository = {
      findMovieByIdOrSlug: vi.fn(async (idOrSlug) =>
        idOrSlug === sampleMovie.id || idOrSlug === sampleMovie.slug ? sampleMovie : null,
      ),
      findShowtimeById: vi.fn(async (id) => (id === sampleShowtime.id ? sampleShowtime : null)),
    };

    const app = createApp({
      env: createTestEnv(),
      logger: createLogger({ level: 'silent' }),
      shareRepository,
    });

    const movieRes = await request(app).get(
      '/share/movies/trai-giam-hanh-phuc?xss="><script>alert(1)</script>',
    );
    expect(movieRes.status).toBe(200);
    expect(movieRes.headers['content-type']).toContain('text/html');
    expect(movieRes.headers['x-content-type-options']).toBe('nosniff');
    expect(movieRes.headers['content-security-policy']).toContain("script-src 'none'");
    expect(movieRes.headers['cache-control']).toBe('private, max-age=60');
    expect(String(movieRes.headers['vary'] ?? '').toLowerCase()).toContain('host');
    expect(movieRes.text).toContain('Trại Giam Hạnh Phúc &lt;script&gt;alert(1)&lt;/script&gt;');
    expect(movieRes.text).toContain('19:30');
    expect(movieRes.text).toContain('90.000\u00a0₫');
    expect(movieRes.text).not.toContain('?xss=');
    expect(movieRes.text).not.toContain('<script>');

    const movie404Res = await request(app).get('/share/movies/%3Cscript%3Ealert(1)%3C%2Fscript%3E');
    expect(movie404Res.status).toBe(404);
    expect(movie404Res.headers['content-type']).toContain('text/html');
    expect(movie404Res.headers['cache-control']).toBe('no-store');
    expect(movie404Res.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(movie404Res.text).not.toContain('<script>');

    const showtimeRes = await request(app).get(
      `/share/showtimes/${SHOWTIME_ID}?q="><script>alert(1)</script>`,
    );
    expect(showtimeRes.status).toBe(200);
    expect(showtimeRes.headers['content-type']).toContain('text/html');
    expect(showtimeRes.headers['x-content-type-options']).toBe('nosniff');
    expect(showtimeRes.headers['content-security-policy']).toContain("script-src 'none'");
    expect(showtimeRes.headers['cache-control']).toBe('private, max-age=60');
    expect(String(showtimeRes.headers['vary'] ?? '').toLowerCase()).toContain('host');
    expect(showtimeRes.text).toContain('19:30 – 21:37');
    expect(showtimeRes.text).toContain('Chủ Nhật, 20/12/2026 (GMT+7)');
    expect(showtimeRes.text).toContain('90.000\u00a0₫');
    expect(showtimeRes.text).toContain('110.000\u00a0₫');
    expect(showtimeRes.text).toContain('120.000\u00a0₫');
    expect(showtimeRes.text).not.toContain('?q=');
    expect(showtimeRes.text).not.toContain('<script>');

    const showtime404Res = await request(app).get(
      '/share/showtimes/%3Cimg%20src=x%20onerror=alert(1)%3E',
    );
    expect(showtime404Res.status).toBe(404);
    expect(showtime404Res.headers['content-type']).toContain('text/html');
    expect(showtime404Res.headers['cache-control']).toBe('no-store');
    expect(showtime404Res.text).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(showtime404Res.text).not.toContain('<img src=x');
  });

  it('uses API_PUBLIC_URL for canonical og:url and public caching while ignoring spoofed Host headers', async () => {
    const sampleMovie: ShareMovieData = {
      id: MOVIE_ID,
      slug: 'trai-giam-hanh-phuc',
      title: 'Trại Giam Hạnh Phúc',
      synopsis: 'Tóm tắt phim',
      durationMinutes: 127,
      ageRating: 'T16',
      releaseDate: '2026-11-28',
      director: 'Trung Lùn',
      posterUrl: '/posters/trai-giam-hanh-phuc.jpg',
    };

    const sampleShowtime: ShareShowtimeData = {
      id: SHOWTIME_ID,
      movieId: MOVIE_ID,
      movieSlug: 'trai-giam-hanh-phuc',
      movieTitle: 'Trại Giam Hạnh Phúc',
      movieSynopsis: 'Tóm tắt phim',
      movieAgeRating: 'T16',
      movieDurationMinutes: 127,
      moviePosterUrl: '/posters/trai-giam-hanh-phuc.jpg',
      cinemaId: '11111111-1111-4111-8111-111111111101',
      cinemaName: 'AURA Làng Đại Học',
      cinemaAddress: 'Khu phố 6, Thủ Đức',
      cinemaCity: 'TP. Hồ Chí Minh',
      screenName: 'Phòng 01',
      format: '2D',
      startsAt: '2026-12-20T12:30:00.000Z',
      endsAt: '2026-12-20T14:37:00.000Z',
      status: 'on_sale',
      minPriceVnd: 90000,
    };

    const app = createApp({
      env: createTestEnv({
        API_PUBLIC_URL: 'https://api.aura.example.com/',
        TRUST_PROXY: 'true',
      }),
      logger: createLogger({ level: 'silent' }),
      shareRepository: {
        findMovieByIdOrSlug: vi.fn(async () => sampleMovie),
        findShowtimeById: vi.fn(async () => sampleShowtime),
      },
    });

    const movieRes = await request(app)
      .get('/share/movies/trai-giam-hanh-phuc')
      .set('Host', 'evil.example.com')
      .set('X-Forwarded-Host', 'evil.example.com')
      .set('X-Forwarded-Proto', 'http');

    expect(movieRes.status).toBe(200);
    expect(movieRes.headers['cache-control']).toBe('public, max-age=60');
    expect(String(movieRes.headers['vary'] ?? '').toLowerCase()).not.toContain('host');
    expect(movieRes.text).toContain(
      '<meta property="og:url" content="https://api.aura.example.com/share/movies/trai-giam-hanh-phuc" />',
    );
    expect(movieRes.text).not.toContain('evil.example.com');

    const showtimeRes = await request(app)
      .get(`/share/showtimes/${SHOWTIME_ID}`)
      .set('Host', 'evil.example.com')
      .set('X-Forwarded-Host', 'evil.example.com')
      .set('X-Forwarded-Proto', 'http');

    expect(showtimeRes.status).toBe(200);
    expect(showtimeRes.headers['cache-control']).toBe('public, max-age=60');
    expect(String(showtimeRes.headers['vary'] ?? '').toLowerCase()).not.toContain('host');
    expect(showtimeRes.text).toContain(
      `<meta property="og:url" content="https://api.aura.example.com/share/showtimes/${SHOWTIME_ID}" />`,
    );
    expect(showtimeRes.text).not.toContain('evil.example.com');

    expect(() => createShareRouter({ publicBaseUrl: 'javascript:alert(1)' })).toThrow(
      /ShareRouterOptions\.publicBaseUrl/,
    );
  });
});

interface CapturedSqlQuery {
  text: string;
  values: unknown[];
}

type QueryResponder = (sql: string, values: unknown[]) => Record<string, unknown>[];

function createMockPgKnex(responder: QueryResponder): {
  db: Knex;
  queries: CapturedSqlQuery[];
} {
  const queries: CapturedSqlQuery[] = [];
  const db = knex({
    client: 'pg',
    connection: { connectionString: 'postgres://mock:mock@127.0.0.1:5432/mock' },
    pool: { min: 0, max: 1 },
  });

  const client = db.client as unknown as {
    acquireConnection: () => Promise<{
      query: (
        cfg: { text: string; values?: unknown[] },
        cb: (
          err: Error | null,
          res?: { command: string; rows: unknown[]; rowCount: number },
        ) => void,
      ) => void;
    }>;
    releaseConnection: () => Promise<void>;
  };

  client.acquireConnection = async () => ({
    query(cfg, cb) {
      const values = cfg.values ?? [];
      queries.push({ text: cfg.text, values });
      try {
        const rows = responder(cfg.text, values);
        cb(null, { command: 'SELECT', rows, rowCount: rows.length });
      } catch (err) {
        cb(err instanceof Error ? err : new Error(String(err)));
      }
    },
  });
  client.releaseConnection = async () => {};

  return { db, queries };
}

describe('Knex ShareRepository SQL & Express integration (mock pg client)', () => {
  let activeDb: Knex | null = null;

  afterEach(async () => {
    if (activeDb) {
      await activeDb.destroy();
      activeDb = null;
    }
  });

  it('queries movies by slug ONLY for non-UUID input, loads genres/upcoming showtimes/pricing, and escapes stored XSS', async () => {
    const cinemaId = '11111111-1111-4111-8111-111111111101';
    const { db, queries } = createMockPgKnex((sql) => {
      if (sql.includes('from "movies"')) {
        return [
          {
            id: MOVIE_ID,
            slug: 'trai-giam-hanh-phuc',
            title: 'Trại Giam <script>alert("xss")</script>',
            synopsis: 'Mô tả & "nháy"',
            duration_minutes: 127,
            age_rating: 'T16',
            release_date: '2026-11-28',
            director: 'Trung Lùn',
            cast_members: 'Tuấn Trần',
            language: 'Tiếng Việt',
            subtitle: 'Phụ đề Anh',
            poster_url: '/posters/trai-giam-hanh-phuc.jpg',
            status: 'now_showing',
          },
        ];
      }
      if (sql.includes('"movie_genres"')) {
        return [{ name: 'Hài' }, { name: 'Tình cảm' }];
      }
      if (sql.includes('from "showtimes"') && !sql.includes('inner join "movies"')) {
        return [
          {
            id: SHOWTIME_ID,
            cinema_id: cinemaId,
            cinema_name: 'AURA Làng Đại Học',
            screen_name: 'Phòng 01',
            format: '2D',
            starts_at: new Date('2026-12-20T12:30:00.000Z'),
          },
        ];
      }
      if (sql.includes('from "pricing_rules"')) {
        return [
          {
            id: '88888888-8888-4888-8888-888888888802',
            name: 'Giá 2D Standard Weekend',
            cinema_id: null,
            format: '2D',
            seat_type: 'standard',
            day_type: 'weekend',
            time_slot: 'all_day',
            price_vnd: 90000,
            effective_from: '2026-01-01',
            effective_to: null,
            priority: 20,
            is_active: true,
            created_at: new Date('2026-01-01T00:00:00.000Z'),
            updated_at: new Date('2026-01-01T00:00:00.000Z'),
          },
        ];
      }
      if (sql.includes('from "holidays"')) {
        return [];
      }
      return [];
    });
    activeDb = db;

    const app = createApp({
      env: createTestEnv(),
      logger: createLogger({ level: 'silent' }),
      database: db,
    });

    const res = await request(app).get('/share/movies/trai-giam-hanh-phuc');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Trại Giam &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(res.text).toContain('Hài, Tình cảm');
    expect(res.text).toContain('19:30');
    expect(res.text).toContain('90.000\u00a0₫');
    expect(res.text).toContain('http://localhost:5173/posters/trai-giam-hanh-phuc.jpg');
    expect(res.text).not.toContain('<script>');

    const movieSelect = queries.find((q) => q.text.includes('from "movies"'));
    expect(movieSelect).toBeDefined();
    expect(movieSelect!.text).toContain('"movies"."slug" = $1');
    expect(movieSelect!.text).not.toContain('"movies"."id" =');
    expect(movieSelect!.values).toEqual(['trai-giam-hanh-phuc', 1]);
  });

  it('queries movies by UUID or slug when valid UUID is passed and returns 404 when missing', async () => {
    let returnRow = true;
    const { db, queries } = createMockPgKnex((sql) => {
      if (sql.includes('from "movies"')) {
        return returnRow
          ? [
              {
                id: MOVIE_ID,
                slug: 'hanh-trinh-ngan-ha',
                title: 'Hành Trình Ngân Hà',
                synopsis: null,
                duration_minutes: 132,
                age_rating: 'T13',
                release_date: '2026-12-25',
                director: 'Denis Villeneuve',
                cast_members: null,
                language: 'Tiếng Anh',
                subtitle: 'Phụ đề Việt',
                poster_url: null,
                status: 'coming_soon',
              },
            ]
          : [];
      }
      return [];
    });
    activeDb = db;

    const app = createApp({
      env: createTestEnv(),
      logger: createLogger({ level: 'silent' }),
      database: db,
    });

    const okRes = await request(app).get(`/share/movies/${MOVIE_ID}`);
    expect(okRes.status).toBe(200);
    expect(okRes.text).toContain('Hành Trình Ngân Hà');
    expect(okRes.text).toContain('25/12/2026');

    const movieSelect = queries.find((q) => q.text.includes('from "movies"'));
    expect(movieSelect!.text).toContain('"movies"."id" = $1 or "movies"."slug" = $2');

    returnRow = false;
    const missRes = await request(app).get(`/share/movies/${MOVIE_ID}`);
    expect(missRes.status).toBe(404);
    expect(missRes.text).toContain('Không tìm thấy phim');
  });

  it('queries showtimes with pricing/holidays, renders VN time + VND prices, and hides draft/missing showtimes as 404', async () => {
    const cinemaId = '11111111-1111-4111-8111-111111111101';
    let mockStatus: 'on_sale' | 'draft' | 'missing' = 'on_sale';

    const { db, queries } = createMockPgKnex((sql) => {
      if (sql.includes('from "showtimes"') && sql.includes('inner join "movies"')) {
        if (mockStatus === 'missing') return [];
        return [
          {
            id: SHOWTIME_ID,
            movie_id: MOVIE_ID,
            movie_slug: 'con-mat-thu-ba',
            movie_title: 'Con Mắt Thứ Ba <img src=x onerror=alert(1)>',
            movie_synopsis: 'Phim kinh dị',
            movie_age_rating: 'T18',
            movie_duration_minutes: 124,
            movie_poster_url: 'javascript:alert(1)',
            cinema_id: cinemaId,
            cinema_name: 'AURA Làng Đại Học',
            cinema_address: 'Khu phố 6, Thủ Đức',
            cinema_city: 'TP. Hồ Chí Minh',
            screen_name: 'Phòng IMAX',
            format: 'IMAX',
            starts_at: new Date('2026-12-25T12:30:00.000Z'),
            ends_at: new Date('2026-12-25T14:34:00.000Z'),
            status: mockStatus,
          },
        ];
      }
      if (sql.includes('from "pricing_rules"')) {
        return [
          {
            id: '88888888-8888-4888-8888-888888888821',
            name: 'IMAX Standard Holiday',
            cinema_id: null,
            format: 'IMAX',
            seat_type: 'standard',
            day_type: 'holiday',
            time_slot: 'all_day',
            price_vnd: 180000,
            effective_from: '2026-01-01',
            effective_to: null,
            priority: 30,
            is_active: true,
            created_at: new Date('2026-01-01T00:00:00.000Z'),
            updated_at: new Date('2026-01-01T00:00:00.000Z'),
          },
          {
            id: '88888888-8888-4888-8888-888888888824',
            name: 'IMAX VIP Holiday',
            cinema_id: null,
            format: 'IMAX',
            seat_type: 'vip',
            day_type: 'holiday',
            time_slot: 'all_day',
            price_vnd: 200000,
            effective_from: '2026-01-01',
            effective_to: null,
            priority: 30,
            is_active: true,
            created_at: new Date('2026-01-01T00:00:00.000Z'),
            updated_at: new Date('2026-01-01T00:00:00.000Z'),
          },
          {
            id: '88888888-8888-4888-8888-888888888827',
            name: 'IMAX Couple Holiday',
            cinema_id: null,
            format: 'IMAX',
            seat_type: 'couple',
            day_type: 'holiday',
            time_slot: 'all_day',
            price_vnd: 210000,
            effective_from: '2026-01-01',
            effective_to: null,
            priority: 30,
            is_active: true,
            created_at: new Date('2026-01-01T00:00:00.000Z'),
            updated_at: new Date('2026-01-01T00:00:00.000Z'),
          },
        ];
      }
      if (sql.includes('from "holidays"')) {
        return [{ holiday_date: '2026-12-25' }];
      }
      return [];
    });
    activeDb = db;

    const app = createApp({
      env: createTestEnv(),
      logger: createLogger({ level: 'silent' }),
      database: db,
    });

    const okRes = await request(app).get(`/share/showtimes/${SHOWTIME_ID}`);
    expect(okRes.status).toBe(200);

    const showtimeSelect = queries.find(
      (q) => q.text.includes('from "showtimes"') && q.text.includes('inner join "movies"'),
    );
    expect(showtimeSelect).toBeDefined();
    expect(showtimeSelect!.text).toContain('"cinemas"."is_active" = $2');
    expect(showtimeSelect!.text).toContain('"screens"."is_active" = $3');
    expect(showtimeSelect!.values).toEqual([SHOWTIME_ID, true, true, 1]);
    expect(okRes.text).toContain('Con Mắt Thứ Ba &lt;img src=x onerror=alert(1)&gt;');
    expect(okRes.text).toContain('19:30 – 21:34');
    expect(okRes.text).toContain('25/12/2026 (GMT+7)');
    expect(okRes.text).toContain('180.000\u00a0₫');
    expect(okRes.text).toContain('200.000\u00a0₫');
    expect(okRes.text).toContain('210.000\u00a0₫');
    expect(okRes.text).toContain(`http://localhost:5173/booking/${SHOWTIME_ID}/seats`);
    expect(okRes.text).not.toContain('javascript:alert(1)');
    expect(okRes.text).not.toContain('<img src=x');

    mockStatus = 'draft';
    const draftRes = await request(app).get(`/share/showtimes/${SHOWTIME_ID}`);
    expect(draftRes.status).toBe(404);
    expect(draftRes.text).toContain('Không tìm thấy suất chiếu');

    mockStatus = 'missing';
    const missingRes = await request(app).get(`/share/showtimes/${SHOWTIME_ID}`);
    expect(missingRes.status).toBe(404);
  });
});
