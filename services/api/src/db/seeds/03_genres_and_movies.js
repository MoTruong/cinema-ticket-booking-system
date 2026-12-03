import { SEED_IDS } from '../seed-ids.js';

/**
 * Seed genres, sample movies, and movie_genres mappings (idempotent).
 * Uses relative poster paths to remain compatible with strict Helmet CSP (img-src 'self').
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  await knex('genres')
    .insert([
      { id: SEED_IDS.genres.action, name: 'Hành động', slug: 'hanh-dong' },
      { id: SEED_IDS.genres.romance, name: 'Tình cảm', slug: 'tinh-cam' },
      { id: SEED_IDS.genres.sciFi, name: 'Khoa học viễn tưởng', slug: 'khoa-hoc-vien-tuong' },
      { id: SEED_IDS.genres.animation, name: 'Hoạt hình', slug: 'hoat-hinh' },
      { id: SEED_IDS.genres.horror, name: 'Kinh dị', slug: 'kinh-di' },
    ])
    .onConflict('id')
    .ignore();

  await knex('movies')
    .insert([
      {
        id: SEED_IDS.movies.galaxyOdyssey,
        title: 'Hành Trình Ngân Hà',
        slug: 'hanh-trinh-ngan-ha',
        synopsis:
          'Một phi hành đoàn trẻ dấn thân vào vùng không gian chưa được khám phá để tìm kiếm hành tinh mới cho nhân loại.',
        duration_minutes: 132,
        release_date: '2026-11-20',
        end_date: '2027-01-15',
        age_rating: 'T13',
        language: 'Tiếng Anh',
        subtitle: 'Phụ đề Tiếng Việt',
        director: 'Denis Villeneuve',
        cast_members: 'Timothée Chalamet, Zendaya',
        poster_url: '/images/posters/hanh-trinh-ngan-ha.webp',
        trailer_url: 'https://www.youtube.com/watch?v=galaxy-odyssey-demo',
        status: 'now_showing',
      },
      {
        id: SEED_IDS.movies.maiReturn,
        title: 'Mùa Đông Ở Sài Gòn',
        slug: 'mua-dong-o-sai-gon',
        synopsis:
          'Câu chuyện tình cảm nhẹ nhàng giữa hai người bạn cũ tình cờ gặp lại vào những ngày cuối năm tại Sài Gòn.',
        duration_minutes: 115,
        release_date: '2026-11-25',
        end_date: '2027-01-20',
        age_rating: 'T16',
        language: 'Tiếng Việt',
        subtitle: 'Phụ đề Tiếng Anh',
        director: 'Trấn Thành',
        cast_members: 'Phương Anh Đào, Tuấn Trần',
        poster_url: '/images/posters/mua-dong-o-sai-gon.webp',
        trailer_url: 'https://www.youtube.com/watch?v=mua-dong-sai-gon-demo',
        status: 'now_showing',
      },
      {
        id: SEED_IDS.movies.saigonMidnight,
        title: 'Bí Ẩn Chuyến Tàu Đêm',
        slug: 'bi-an-chuyen-tau-dem',
        synopsis:
          'Chuyến tàu xuyên đêm mang theo bí mật bị chôn vùi suốt hai thập kỷ sắp mở màn vào dịp lễ sắp tới.',
        duration_minutes: 108,
        release_date: '2026-12-24',
        end_date: '2027-02-10',
        age_rating: 'T18',
        language: 'Tiếng Việt',
        subtitle: 'Phụ đề Tiếng Anh',
        director: 'Victor Vũ',
        cast_members: 'Quốc Huy, Đinh Ngọc Diệp',
        poster_url: '/images/posters/bi-an-chuyen-tau-dem.webp',
        trailer_url: 'https://www.youtube.com/watch?v=bi-an-chuyen-tau-dem-demo',
        status: 'coming_soon',
      },
    ])
    .onConflict('id')
    .ignore();

  await knex('movie_genres')
    .insert([
      { movie_id: SEED_IDS.movies.galaxyOdyssey, genre_id: SEED_IDS.genres.action },
      { movie_id: SEED_IDS.movies.galaxyOdyssey, genre_id: SEED_IDS.genres.sciFi },
      { movie_id: SEED_IDS.movies.maiReturn, genre_id: SEED_IDS.genres.romance },
      { movie_id: SEED_IDS.movies.saigonMidnight, genre_id: SEED_IDS.genres.horror },
    ])
    .onConflict(['movie_id', 'genre_id'])
    .ignore();
}
