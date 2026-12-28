import { getTimeSlot, nextVnDates, vnDateKey, type TimeSlot } from '@/lib/vn-time';

// shortcut: in-memory catalog shaped like the @ctbs/shared Movie / Cinema / ShowtimeDetail schemas so
// the S2-12 screens can be built before the public API exists; S2-16 replaces every export here with
// TanStack Query hooks on GET /movies, /movies/autocomplete, /cinemas and /showtimes.

export type ScreenFormat = '2D' | '3D' | 'IMAX';
export const SCREEN_FORMATS: ScreenFormat[] = ['2D', '3D', 'IMAX'];

export interface CatalogMovie {
  id: string;
  title: string;
  synopsis: string | null;
  durationMinutes: number;
  releaseDate: string;
  ageRating: 'P' | 'K' | 'T13' | 'T16' | 'T18' | 'C';
  subtitle: string | null;
  director: string | null;
  /** Comma-separated, as MovieSchema.castMembers. */
  castMembers: string | null;
  posterUrl: string | null;
  trailerUrl?: string | null;
  status: 'now_showing' | 'coming_soon';
  genres: { id: string; name: string }[];
}

export interface CatalogCinema {
  id: string;
  name: string;
  address: string;
  city: string;
  imageUrl: string;
}

export interface CatalogShowtime {
  id: string;
  movieId: string;
  cinemaId: string;
  cinemaName: string;
  screenName: string;
  format: ScreenFormat;
  startsAt: string;
  minPriceVnd: number;
}

const genre = (name: string) => ({ id: name.toLowerCase(), name });

export const CINEMAS: CatalogCinema[] = [
  {
    id: 'lang-dai-hoc',
    name: 'AURA Làng Đại Học',
    address: 'Khu phố 6, Linh Trung, Thủ Đức',
    city: 'TP. Hồ Chí Minh',
    imageUrl: '/theaters/lang-dai-hoc.jpg',
  },
  {
    id: 'tan-phu',
    name: 'AURA Tân Phú',
    address: '30 Tân Thắng, Tân Phú',
    city: 'TP. Hồ Chí Minh',
    imageUrl: '/theaters/tan-phu.jpg',
  },
  {
    id: 'ben-thanh',
    name: 'AURA Bến Thành',
    address: '26 Lê Lợi, Quận 1',
    city: 'TP. Hồ Chí Minh',
    imageUrl: '/theaters/ben-thanh.jpg',
  },
  {
    id: 'binh-chanh',
    name: 'AURA Bình Chánh',
    address: '1 Nguyễn Văn Linh, Bình Chánh',
    city: 'TP. Hồ Chí Minh',
    imageUrl: '/theaters/binh-chanh.jpg',
  },
  {
    id: 'tan-binh',
    name: 'AURA Tân Bình',
    address: '20 Cộng Hòa, Tân Bình',
    city: 'TP. Hồ Chí Minh',
    imageUrl: '/theaters/tan-binh.jpg',
  },
];

export const MOVIES: CatalogMovie[] = [
  {
    id: 'trai-giam-hanh-phuc',
    title: 'Trại Giam Hạnh Phúc',
    synopsis:
      'Phúc (Tuấn Trần), từ một giáo viên hiền lành, tốt bụng vì muốn cứu em gái (Sally Hồng Anh) mà trở thành sát nhân, phải vào tù. Cuộc sống sau song sắt vô cùng khắc nghiệt nhưng Phúc cố gắng nhẫn nhịn, mong sớm được trở về với tự do. Nhờ bản tính lương thiện, anh khiến người cán bộ quản giáo vô cùng nguyên tắc tên Tú (Ma Ran Đô) và các phạm nhân khác dần thay đổi theo hướng tích cực, hòa hợp và đồng cảm với nhau hơn.\n\n' +
      'Trong lúc "giáo án đặc biệt nhất" đang được viết trong nhà tù thì em gái của Phúc cũng phải đối diện với một cuộc sống đầy thử thách khi không còn anh trai bên cạnh. Còn tên tù nhân sừng sỏ Long (Lương Thế Thành) cũng luôn rập rình chực chờ trả thù Phúc.',
    durationMinutes: 127,
    releaseDate: '2026-11-18',
    ageRating: 'T16',
    subtitle: 'Phụ đề Anh',
    director: 'Trung Lùn',
    castMembers: 'Tuấn Trần, Ma Ran Đô, Lương Thế Thành, Tiến Luật, Hoàng Phi',
    posterUrl: '/posters/trai-giam-hanh-phuc.jpg',
    status: 'now_showing',
    genres: [genre('Hài'), genre('Tình cảm'), genre('Gia đình')],
  },
  {
    id: 'me-min',
    title: 'Mẹ Mìn: Giao Kèo Với Quỷ',
    synopsis:
      'Mẹ Mìn – một nhân vật bí ẩn – có khả năng ban phát điều ước cho mọi người, nhưng điều ước nào cũng sẽ đi kèm điều kiện của nó.\n\n' +
      'Chính vì vậy, hãy cẩn thận với những điều mình ước.\n\n' +
      'Mẹ Mìn là tác phẩm trở lại điện ảnh của Minh Hằng sau thời gian dài vắng bóng, hợp tác cùng Khương Lê và Rima Thanh Vy.',
    durationMinutes: 113,
    releaseDate: '2026-12-02',
    ageRating: 'T18',
    subtitle: 'Phụ đề Việt',
    director: null,
    castMembers: null,
    posterUrl: '/posters/me-min.jpg',
    status: 'now_showing',
    genres: [genre('Chính kịch'), genre('Bí ẩn')],
  },
  {
    id: 'con-mat-thu-ba',
    title: 'Con Mắt Thứ Ba',
    synopsis:
      'Một người dẫn podcast tâm linh nhận ra cô đang gián tiếp truyền cảm hứng cho tên đồ tể cuồng tín mang dấu ấn “con mắt thứ ba”. Tai ương bắt nguồn từ khi cô kể những câu chuyện của một người bạn có khả năng nhìn thấy và giúp đỡ được hồn ma.',
    durationMinutes: 125,
    releaseDate: '2026-12-03',
    ageRating: 'T18',
    subtitle: 'Phụ đề Việt',
    director: 'Hàm Trần',
    castMembers: 'Đoàn Minh Anh, Quang Tuấn, Trần Nghĩa, Ngọc Phước, Ba Tây',
    posterUrl: '/posters/con-mat-thu-ba.jpg',
    status: 'now_showing',
    genres: [genre('Kinh dị')],
  },
  {
    id: 'bat-ca-ba-tay',
    title: 'Bắt Cá Ba Tay',
    synopsis:
      'Trong Bắt Cá Ba Tay, sau một lần cầu duyên, Yên (Thúy Ngân) bất ngờ chứng kiến cả ba người yêu cũ là Tùng (Steven Nguyễn), Phong (Ngô Kiến Huy) và Minh (Otis) đồng loạt muốn nối lại tình xưa. Đứng trước ba chàng trai với ba tính cách và ba màu sắc tình yêu khác biệt, Yên quyết định cho cả ba cơ hội cùng lúc. Nhưng khi những cuộc hẹn chồng chéo và bí mật dần có nguy cơ bị phanh phui, liệu cô nàng có thể tìm được tình yêu đích thực hay sẽ nhận về một cú "nghiệp quật" nhớ đời?',
    durationMinutes: 119,
    releaseDate: '2026-12-03',
    ageRating: 'T16',
    subtitle: 'Phụ đề Việt',
    director: 'Như Trang',
    castMembers: 'Thúy Ngân, Steven Nguyễn, Ngô Kiến Huy, Otis',
    posterUrl: '/posters/bat-ca-ba-tay.jpg',
    status: 'now_showing',
    genres: [genre('Tình cảm'), genre('Hài')],
  },
  {
    id: 'hanh-trinh-ngan-ha',
    title: 'Hành Trình Ngân Hà',
    synopsis: 'Phi hành đoàn trẻ dấn thân vào vùng không gian chưa được khám phá.',
    durationMinutes: 132,
    releaseDate: '2026-12-25',
    ageRating: 'T13',
    subtitle: 'Phụ đề Việt',
    director: null,
    castMembers: null,
    posterUrl: '/posters/hanh-trinh-ngan-ha.jpg',
    status: 'coming_soon',
    genres: [genre('Khoa học viễn tưởng'), genre('Phiêu lưu')],
  },
  {
    id: 'meo-may-di-lac',
    title: 'Mèo Mây Đi Lạc',
    synopsis: 'Chú mèo nhỏ lạc khỏi nhà và cuộc phiêu lưu xuyên thành phố để tìm đường về.',
    durationMinutes: 95,
    releaseDate: '2027-01-01',
    ageRating: 'P',
    subtitle: 'Lồng tiếng Việt',
    director: null,
    castMembers: null,
    posterUrl: '/posters/meo-may-di-lac.jpg',
    status: 'coming_soon',
    genres: [genre('Hoạt hình'), genre('Gia đình')],
  },
  {
    id: 'dem-trang-cuoi',
    title: 'Đêm Trăng Cuối',
    synopsis: null,
    durationMinutes: 108,
    releaseDate: '2027-01-15',
    ageRating: 'T16',
    subtitle: 'Phụ đề Việt',
    director: null,
    castMembers: null,
    posterUrl: '/posters/dem-trang-cuoi.jpg',
    status: 'coming_soon',
    genres: [genre('Tình cảm')],
  },
];

const BASE_TIMES: Record<string, { time: string; price: number }[]> = {
  'trai-giam-hanh-phuc': [
    { time: '09:30', price: 60000 },
    { time: '14:30', price: 70000 },
    { time: '16:30', price: 70000 },
    { time: '19:00', price: 85000 },
  ],
  'me-min': [
    { time: '10:15', price: 60000 },
    { time: '15:30', price: 75000 },
    { time: '18:00', price: 75000 },
    { time: '22:50', price: 50000 },
  ],
  'con-mat-thu-ba': [
    { time: '13:00', price: 70000 },
    { time: '19:00', price: 85000 },
    { time: '21:30', price: 85000 },
    { time: '23:15', price: 60000 },
  ],
  'bat-ca-ba-tay': [
    { time: '11:00', price: 60000 },
    { time: '17:45', price: 80000 },
    { time: '20:30', price: 85000 },
  ],
};

const FORMAT_SURCHARGE: Record<ScreenFormat, number> = { '2D': 0, '3D': 30000, IMAX: 80000 };

export const SHOWTIME_DATES = nextVnDates(5);

export const SHOWTIMES: CatalogShowtime[] = CINEMAS.flatMap((cinema, ci) =>
  SHOWTIME_DATES.flatMap((date) =>
    Object.entries(BASE_TIMES).flatMap(([movieId, times], mi) =>
      times.map(({ time, price }, ti) => {
        const format = SCREEN_FORMATS[(ci + mi + ti) % SCREEN_FORMATS.length]!;
        return {
          id: `${cinema.id}-${date}-${movieId}-${time.replace(':', '')}`,
          movieId,
          cinemaId: cinema.id,
          cinemaName: cinema.name,
          screenName: `Phòng ${String(mi + 1).padStart(2, '0')}`,
          format,
          startsAt: `${date}T${time}:00+07:00`,
          minPriceVnd: price + FORMAT_SURCHARGE[format],
        };
      }),
    ),
  ),
);

export interface ShowtimeFilters {
  cinemaId?: string | null;
  date?: string | null;
  format?: string | null;
  timeSlot?: string | null;
}

/** Mirrors the GET /showtimes query filters (cinemaId, date, format, timeSlot). */
export function filterShowtimes(filters: ShowtimeFilters): CatalogShowtime[] {
  return SHOWTIMES.filter(
    (s) =>
      (!filters.cinemaId || s.cinemaId === filters.cinemaId) &&
      (!filters.date || vnDateKey(s.startsAt) === filters.date) &&
      (!filters.format || s.format === filters.format) &&
      (!filters.timeSlot || getTimeSlot(s.startsAt) === (filters.timeSlot as TimeSlot)),
  );
}

/** Lowercase without Vietnamese diacritics, so "me min" finds "Mẹ Mìn". */
export const foldVietnamese = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();

/** Mirrors GET /movies/autocomplete?q=&limit=8. */
export function searchMovies(q: string, limit = 8): CatalogMovie[] {
  const needle = foldVietnamese(q);
  if (!needle) return [];
  return MOVIES.filter((m) => foldVietnamese(m.title).includes(needle)).slice(0, limit);
}

export const findShowtime = (id: string) => SHOWTIMES.find((s) => s.id === id);
export const findMovie = (id: string) => MOVIES.find((m) => m.id === id);

export type ComboCategory = 'solo' | 'doi' | 'nhom';

/** ConcessionItem (GET /concessions) fields the booking screens show, plus a UI-only tab category. */
export interface CatalogCombo {
  id: string;
  name: string;
  description: string;
  priceVnd: number;
  imageUrl: string;
  // shortcut: the API has no category, so the combo tabs read this mock field; derive it from the
  // name or ask the API owner for a field once combos come from GET /concessions
  category: ComboCategory;
}

const combo = (
  id: string,
  name: string,
  description: string,
  priceVnd: number,
  category: ComboCategory,
): CatalogCombo => ({ id, name, description, priceVnd, category, imageUrl: `/snacks/${id}.webp` });

export const COMBOS: CatalogCombo[] = [
  combo('aura-solo', 'AURA Solo', '1 bắp bơ M · 1 nước L', 95000, 'solo'),
  combo('solo-phomai', 'Solo Phô Mai', '1 bắp phô mai M · 1 nước L', 110000, 'solo'),
  combo('solo-caramel', 'Solo Caramel', '1 bắp caramel M · 1 nước L', 105000, 'solo'),
  combo('aura-duo', 'AURA Duo', '1 bắp bơ L · 2 nước M', 155000, 'doi'),
  combo('duo-phomai', 'Duo Phô Mai', '1 bắp phô mai L · 2 nước M', 170000, 'doi'),
  combo('duo-caramel', 'Duo Caramel', '1 bắp caramel L · 2 nước M', 175000, 'doi'),
  combo('duo-mix', 'Duo Mix', '1 bắp mix L · 2 nước M', 185000, 'doi'),
  combo('aura-friends', 'AURA Friends', '2 bắp bơ L · 4 nước M', 310000, 'nhom'),
  combo('friends-mix', 'Friends Mix', '2 bắp mix L · 4 nước M', 350000, 'nhom'),
  combo('aura-party', 'AURA Party', '3 bắp bơ L · 6 nước M', 460000, 'nhom'),
];

export const findCombo = (id: string) => COMBOS.find((c) => c.id === id);
