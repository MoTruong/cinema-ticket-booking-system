import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseApiEnv } from '../src/config/env.js';
import { createLogger } from '../src/lib/logger.js';
import { escapeHtml, sanitizeHttpUrl } from '../src/ssr/escape-html.js';
import { renderShareMovieHtml, renderShareNotFoundHtml } from '../src/ssr/share-template.js';

describe('SSR Share Page XSS Escaping', () => {
  it('escapes HTML special characters in dynamic strings', () => {
    const payload = `<script>alert("xss")</script>'`;
    expect(escapeHtml(payload)).toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;&#39;');
  });

  it('blocks javascript: and data: URLs while keeping https URLs', () => {
    expect(sanitizeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeHttpUrl('https://cdn.example.com/poster.jpg')).toBe(
      'https://cdn.example.com/poster.jpg',
    );
  });

  it('renders valid HTML5 with Open Graph meta tags and escapes all movie fields', () => {
    const html = renderShareMovieHtml(
      {
        id: 'mov-1',
        slug: 'test-movie',
        title: 'Phim <script>alert(1)</script>',
        synopsis: 'Mô tả "nguy hiểm" & <b>bold</b>',
        durationMinutes: 120,
        ageRating: 'T16',
        releaseDate: '2026-12-20',
        director: 'Đạo diễn <img src=x onerror=alert(1)>',
        posterUrl: 'javascript:alert(1)',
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
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('javascript:alert(1)');
    expect(html).toContain('http://localhost:5173/movies/test-movie');
  });

  it('renders escaped 404 SSR HTML when movie is missing', () => {
    const html = renderShareNotFoundHtml('<img src=x onerror=alert(1)>', 'http://localhost:5173');
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img src=x');
  });
});

describe('GET /share/movies/:idOrSlug integration on Express app', () => {
  const app = createApp({
    env: parseApiEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
    }),
    logger: createLogger({ level: 'silent' }),
  });

  it('returns 200 HTML with Open Graph tags for sample movie slug', async () => {
    const res = await request(app).get('/share/movies/hanh-trinh-ngan-ha');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.text).toContain('<meta property="og:title" content="Hành Trình Ngân Hà');
  });

  it('returns 404 escaped HTML when XSS payload is passed in URL', async () => {
    const res = await request(app).get('/share/movies/%3Cscript%3Ealert(1)%3C%2Fscript%3E');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(res.text).not.toContain('<script>');
  });
});
