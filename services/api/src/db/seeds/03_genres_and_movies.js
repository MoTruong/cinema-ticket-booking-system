import { SEED_IDS } from '../seed-ids.js';

export const CATALOG_MOVIES = [
  {
    id: SEED_IDS.movies.traiGiamHanhPhuc,
    title: 'Trại Giam Hạnh Phúc',
    slug: 'trai-giam-hanh-phuc',
    synopsis:
      'Một nhóm phạm nhân lập ban nhạc để giành suất ân xá, và trại giam bỗng thành nơi vui nhất thành phố.',
    duration_minutes: 127,
    release_date: '2026-11-28',
    end_date: null,
    age_rating: 'T16',
    language: 'Không rõ',
    subtitle: 'Phụ đề Anh',
    director: null,
    cast_members: null,
    poster_url: '/posters/trai-giam-hanh-phuc.jpg',
    trailer_url: null,
    status: 'now_showing',
  },
  {
    id: SEED_IDS.movies.meMin,
    title: 'Mẹ Mìn: Giao Kèo Với Quỷ',
    slug: 'me-min',
    synopsis:
      'Người mẹ trẻ ký giao kèo với thế lực bóng tối để cứu con, rồi phải trả cái giá không ai ngờ.',
    duration_minutes: 113,
    release_date: '2026-11-21',
    end_date: null,
    age_rating: 'T18',
    language: 'Không rõ',
    subtitle: 'Phụ đề Việt',
    director: null,
    cast_members: null,
    poster_url: '/posters/me-min.jpg',
    trailer_url: null,
    status: 'now_showing',
  },
  {
    id: SEED_IDS.movies.conMatThuBa,
    title: 'Con Mắt Thứ Ba',
    slug: 'con-mat-thu-ba',
    synopsis:
      'Sau ca phẫu thuật mắt, cô gái bắt đầu nhìn thấy những thứ không thuộc về thế giới này.',
    duration_minutes: 124,
    release_date: '2026-12-05',
    end_date: null,
    age_rating: 'T18',
    language: 'Không rõ',
    subtitle: 'Phụ đề Việt',
    director: null,
    cast_members: null,
    poster_url: '/posters/con-mat-thu-ba.jpg',
    trailer_url: null,
    status: 'now_showing',
  },
  {
    id: SEED_IDS.movies.batCaBaTay,
    title: 'Bắt Cá Ba Tay',
    slug: 'bat-ca-ba-tay',
    synopsis: 'Anh chàng bắt cá ba tay bị cả ba cô bạn gái phát hiện trong cùng một buổi tối.',
    duration_minutes: 119,
    release_date: '2026-12-05',
    end_date: null,
    age_rating: 'T16',
    language: 'Không rõ',
    subtitle: 'Phụ đề Việt',
    director: null,
    cast_members: null,
    poster_url: '/posters/bat-ca-ba-tay.jpg',
    trailer_url: null,
    status: 'now_showing',
  },
  {
    id: SEED_IDS.movies.hanhTrinhNganHa,
    title: 'Hành Trình Ngân Hà',
    slug: 'hanh-trinh-ngan-ha',
    synopsis: 'Phi hành đoàn trẻ dấn thân vào vùng không gian chưa được khám phá.',
    duration_minutes: 132,
    release_date: '2026-12-25',
    end_date: null,
    age_rating: 'T13',
    language: 'Không rõ',
    subtitle: 'Phụ đề Việt',
    director: null,
    cast_members: null,
    poster_url: null,
    trailer_url: null,
    status: 'coming_soon',
  },
  {
    id: SEED_IDS.movies.meoMayDiLac,
    title: 'Mèo Mây Đi Lạc',
    slug: 'meo-may-di-lac',
    synopsis: 'Chú mèo nhỏ lạc khỏi nhà và cuộc phiêu lưu xuyên thành phố để tìm đường về.',
    duration_minutes: 95,
    release_date: '2027-01-01',
    end_date: null,
    age_rating: 'P',
    language: 'Không rõ',
    subtitle: 'Lồng tiếng Việt',
    director: null,
    cast_members: null,
    poster_url: null,
    trailer_url: null,
    status: 'coming_soon',
  },
  {
    id: SEED_IDS.movies.demTrangCuoi,
    title: 'Đêm Trăng Cuối',
    slug: 'dem-trang-cuoi',
    synopsis: null,
    duration_minutes: 108,
    release_date: '2027-01-15',
    end_date: null,
    age_rating: 'T16',
    language: 'Không rõ',
    subtitle: 'Phụ đề Việt',
    director: null,
    cast_members: null,
    poster_url: null,
    trailer_url: null,
    status: 'coming_soon',
  },
];

const MOVIE_GENRES = [
  [SEED_IDS.movies.traiGiamHanhPhuc, SEED_IDS.genres.comedy],
  [SEED_IDS.movies.traiGiamHanhPhuc, SEED_IDS.genres.drama],
  [SEED_IDS.movies.meMin, SEED_IDS.genres.drama],
  [SEED_IDS.movies.meMin, SEED_IDS.genres.mystery],
  [SEED_IDS.movies.conMatThuBa, SEED_IDS.genres.horror],
  [SEED_IDS.movies.batCaBaTay, SEED_IDS.genres.romance],
  [SEED_IDS.movies.batCaBaTay, SEED_IDS.genres.drama],
  [SEED_IDS.movies.hanhTrinhNganHa, SEED_IDS.genres.sciFi],
  [SEED_IDS.movies.hanhTrinhNganHa, SEED_IDS.genres.adventure],
  [SEED_IDS.movies.meoMayDiLac, SEED_IDS.genres.animation],
  [SEED_IDS.movies.meoMayDiLac, SEED_IDS.genres.family],
  [SEED_IDS.movies.demTrangCuoi, SEED_IDS.genres.romance],
].map(([movie_id, genre_id]) => ({ movie_id, genre_id }));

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
      { id: SEED_IDS.genres.comedy, name: 'Hài', slug: 'hai' },
      { id: SEED_IDS.genres.drama, name: 'Chính kịch', slug: 'chinh-kich' },
      { id: SEED_IDS.genres.mystery, name: 'Bí ẩn', slug: 'bi-an' },
      { id: SEED_IDS.genres.adventure, name: 'Phiêu lưu', slug: 'phieu-luu' },
      { id: SEED_IDS.genres.family, name: 'Gia đình', slug: 'gia-dinh' },
    ])
    .onConflict('id')
    .ignore();

  await knex('movies')
    .insert(CATALOG_MOVIES)
    .onConflict('id')
    .merge([
      'title',
      'slug',
      'synopsis',
      'duration_minutes',
      'release_date',
      'end_date',
      'age_rating',
      'language',
      'subtitle',
      'director',
      'cast_members',
      'poster_url',
      'trailer_url',
      'status',
    ]);

  await knex('movie_genres')
    .whereIn(
      'movie_id',
      CATALOG_MOVIES.map((movie) => movie.id),
    )
    .del();

  await knex('movie_genres').insert(MOVIE_GENRES).onConflict(['movie_id', 'genre_id']).ignore();
}
