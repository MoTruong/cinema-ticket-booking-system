import { useState } from 'react';
import { Clock, Film } from 'lucide-react';
import { Link } from 'react-router';
import type { CatalogMovie } from '@/data/catalog.mock';
import { formatVnDate } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Yellow age-rating chip (P, K, T13, T16, T18, C) used on posters and showtime rows. */
export function AgeRatingBadge({ rating, className }: { rating: string; className?: string }) {
  return (
    <span
      className={cn('rounded bg-yellow-400 px-1.5 py-0.5 text-xs font-bold text-black', className)}
      aria-label={`Phân loại ${rating}`}
    >
      {rating}
    </span>
  );
}

/** Poster with a fixed 2:3 frame, so the grid never shifts while images load. */
export function MoviePoster({ movie, className }: { movie: CatalogMovie; className?: string }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!movie.posterUrl || imgFailed) {
    return (
      <div
        role="img"
        aria-label={`Poster phim ${movie.title} (chưa có ảnh)`}
        className={cn(
          'flex aspect-[2/3] w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-purple-200 to-brand p-3 text-center text-white',
          className,
        )}
      >
        <Film className="h-8 w-8 opacity-80" aria-hidden />
        <span className="text-sm font-semibold">{movie.title}</span>
      </div>
    );
  }
  return (
    <img
      src={movie.posterUrl}
      alt={`Poster phim ${movie.title}`}
      loading="lazy"
      decoding="async"
      width={400}
      height={600}
      onError={() => setImgFailed(true)}
      className={cn('aspect-[2/3] w-full object-cover', className)}
    />
  );
}

/** Movie card linking to the movie detail page (S2-13). */
export function MovieCard({ movie }: { movie: CatalogMovie }) {
  return (
    <Link
      to={`/movies/${movie.id}`}
      className="group focus-visible:ring-ring flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:outline-none"
    >
      <div className="relative overflow-hidden">
        <MoviePoster
          movie={movie}
          className="transition-transform duration-300 group-hover:scale-105"
        />
        <AgeRatingBadge rating={movie.ageRating} className="absolute top-2 left-2" />
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <h3 className="text-brand-dark line-clamp-2 text-sm font-bold md:text-base">
          {movie.title}
        </h3>
        <p className="text-muted-foreground line-clamp-1 text-xs">
          {movie.genres.map((g) => g.name).join(', ')}
        </p>
        <p className="text-muted-foreground mt-auto flex items-center gap-1 pt-1 text-xs">
          <Clock className="h-3.5 w-3.5" aria-hidden />
          {movie.durationMinutes} phút
          {movie.status === 'coming_soon' && <> · Khởi chiếu {formatVnDate(movie.releaseDate)}</>}
        </p>
      </div>
    </Link>
  );
}
