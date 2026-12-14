import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMovieAutocompleteQuery, useMoviesQuery } from '@/hooks/use-catalog';
import { HomeView } from './HomeView';

export function Component() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');

  const nowShowingQuery = useMoviesQuery({ status: 'now_showing', limit: 12 });
  const comingSoonQuery = useMoviesQuery({ status: 'coming_soon', limit: 12 });
  const autocompleteQuery = useMovieAutocompleteQuery(search);

  const nowShowing = nowShowingQuery.data?.items ?? [];
  const comingSoon = comingSoonQuery.data?.items ?? [];

  return (
    <HomeView
      featured={nowShowing[0]}
      nowShowing={nowShowing}
      comingSoon={comingSoon}
      search={search}
      onSearchChange={setSearch}
      suggestions={autocompleteQuery.data ?? []}
      onPickMovie={(movie) => navigate(`/movies/${encodeURIComponent(movie.id)}`)}
      onSubmitSearch={(q) => navigate(q ? `/movies?q=${encodeURIComponent(q)}` : '/movies')}
    />
  );
}
