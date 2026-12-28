import { PROMOTIONS } from '@/data/promotions.mock';
import { useMoviesQuery } from '@/hooks/use-catalog';
import { HomeView } from './HomeView';

export function Component() {
  const nowShowingQuery = useMoviesQuery({ status: 'now_showing', limit: 12 });
  const comingSoonQuery = useMoviesQuery({ status: 'coming_soon', limit: 12 });

  return (
    <HomeView
      nowShowing={nowShowingQuery.data?.items ?? []}
      comingSoon={comingSoonQuery.data?.items ?? []}
      promotions={PROMOTIONS}
      loading={{ now_showing: nowShowingQuery.isPending, coming_soon: comingSoonQuery.isPending }}
    />
  );
}
