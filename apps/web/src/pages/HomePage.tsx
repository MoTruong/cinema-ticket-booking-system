import { useState } from 'react';
import { useNavigate } from 'react-router';
import { MOVIES, searchMovies } from '@/data/catalog.mock';
import { HomeView } from './HomeView';

// shortcut: reads the in-memory catalog; S2-16 swaps in useMovies / useMovieAutocomplete queries
export function Component() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const nowShowing = MOVIES.filter((m) => m.status === 'now_showing');

  return (
    <HomeView
      featured={nowShowing[0]}
      nowShowing={nowShowing}
      comingSoon={MOVIES.filter((m) => m.status === 'coming_soon')}
      search={search}
      onSearchChange={setSearch}
      suggestions={searchMovies(search)}
      onPickMovie={(movie) => navigate(`/movies?q=${encodeURIComponent(movie.title)}`)}
      onSubmitSearch={(q) => navigate(q ? `/movies?q=${encodeURIComponent(q)}` : '/movies')}
    />
  );
}
