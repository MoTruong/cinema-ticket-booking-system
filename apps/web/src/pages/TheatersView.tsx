import { MapPin } from 'lucide-react';
import { Link } from 'react-router';
import type { CatalogCinema } from '@/data/catalog.mock';

/** First step of /showtimes: pick a cinema, then see its showtimes. */
export function TheatersView({ cinemas }: { cinemas: CatalogCinema[] }) {
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 md:gap-6">
        <h1 className="text-brand-dark text-3xl font-extrabold tracking-tight md:text-5xl">
          Chọn rạp
        </h1>
        <p className="flex shrink-0 items-center gap-2 rounded-full bg-purple-100 px-4 py-2 text-gray-800 md:px-5 md:py-2.5">
          <MapPin className="text-brand h-5 w-5" aria-hidden />
          TP. Hồ Chí Minh
        </p>
      </div>

      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 md:gap-7">
        {cinemas.map((c) => (
          <li key={c.id} className="overflow-hidden rounded-2xl bg-white shadow-sm">
            <img
              src={c.imageUrl}
              alt=""
              loading="lazy"
              width={640}
              height={320}
              onError={(e) => {
                if (!e.currentTarget.src.endsWith('/theaters/lang-dai-hoc.jpg')) {
                  e.currentTarget.src = '/theaters/lang-dai-hoc.jpg';
                }
              }}
              className="aspect-[2/1] w-full object-cover"
              draggable={false}
            />
            <div className="px-5 pt-4 pb-5 md:px-7 md:pb-6">
              <h2 className="text-xl font-bold text-gray-900 md:text-2xl">{c.name}</h2>
              <p className="text-muted-foreground mt-1 text-sm">{c.address}</p>
              <Link
                to={`/showtimes?cinemaId=${c.id}`}
                aria-label={`Xem lịch chiếu ${c.name}`}
                className="bg-brand hover:bg-brand-dark focus-visible:ring-ring mt-4 inline-flex items-center gap-2 rounded-lg px-6 py-2.5 font-semibold text-white transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
              >
                Xem lịch chiếu <span aria-hidden="true">→</span>
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
