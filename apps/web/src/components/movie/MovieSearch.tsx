import { Search } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { CatalogMovie } from '@/data/catalog.mock';
import { cn } from '@/lib/utils';

interface MovieSearchProps {
  value: string;
  onValueChange: (value: string) => void;
  /** Autocomplete matches for `value` (GET /movies/autocomplete, at most 8). */
  suggestions: CatalogMovie[];
  onPick: (movie: CatalogMovie) => void;
  /** Enter with no highlighted suggestion. */
  onSubmit?: (value: string) => void;
  className?: string;
}

/** Search box with an autocomplete dropdown, following the WAI-ARIA combobox pattern. */
export function MovieSearch({
  value,
  onValueChange,
  suggestions,
  onPick,
  onSubmit,
  className,
}: MovieSearchProps) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [draft, setDraft] = useState(value);
  const isComposingRef = useRef(false);
  const expanded = open && draft.trim() !== '';

  useEffect(() => {
    if (!isComposingRef.current) {
      setDraft(value);
    }
  }, [value]);

  const pick = (movie: CatalogMovie) => {
    setOpen(false);
    setActive(-1);
    setDraft(movie.title);
    onPick(movie);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || isComposingRef.current) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!suggestions.length) return;
      setOpen(true);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + step + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const movie = expanded ? suggestions[active] : undefined;
      if (movie) pick(movie);
      else {
        setOpen(false);
        onSubmit?.(draft.trim());
      }
    } else if (e.key === 'Escape') {
      if (expanded) setOpen(false);
      else {
        setDraft('');
        onValueChange('');
      }
      setActive(-1);
    }
  };

  return (
    <div className={cn('relative', className)}>
      <label className="flex items-center gap-2 rounded-xl border border-purple-300 bg-white px-3 py-2.5 focus-within:ring-2 focus-within:ring-brand">
        <Search className="text-brand h-4 w-4 shrink-0" aria-hidden />
        <span className="sr-only">Tìm phim</span>
        <input
          type="search"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          placeholder="Tìm tên phim…"
          value={draft}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={(e) => {
            isComposingRef.current = false;
            const next = e.currentTarget.value;
            setDraft(next);
            onValueChange(next);
            setOpen(true);
            setActive(-1);
          }}
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            setOpen(true);
            setActive(-1);
            const nativeComposing = Boolean(
              (e.nativeEvent as { isComposing?: boolean }).isComposing,
            );
            if (!isComposingRef.current && !nativeComposing) {
              onValueChange(next);
            }
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          className="w-full bg-transparent text-sm outline-none placeholder:text-gray-400"
        />
      </label>

      {expanded && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Gợi ý phim"
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-auto rounded-xl border border-purple-100 bg-white py-1 shadow-lg"
        >
          {suggestions.length === 0 ? (
            <li className="text-muted-foreground px-3 py-2 text-sm">
              Không tìm thấy phim phù hợp.
            </li>
          ) : (
            suggestions.map((movie, i) => (
              <li
                key={movie.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                // mousedown + preventDefault keeps focus in the input, so blur does not close the list first
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(movie);
                }}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  'flex cursor-pointer items-center gap-3 px-3 py-2 text-sm',
                  i === active && 'bg-secondary',
                )}
              >
                {movie.posterUrl ? (
                  <img
                    src={movie.posterUrl}
                    alt=""
                    className="h-12 w-8 rounded object-cover"
                    loading="lazy"
                  />
                ) : (
                  <span
                    className="to-brand h-12 w-8 rounded bg-gradient-to-br from-purple-200"
                    aria-hidden
                  />
                )}
                <span>
                  <span className="text-brand-dark block font-semibold">{movie.title}</span>
                  <span className="text-muted-foreground text-xs">
                    {movie.status === 'now_showing' ? 'Đang chiếu' : 'Sắp chiếu'} ·{' '}
                    {movie.ageRating}
                  </span>
                </span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
