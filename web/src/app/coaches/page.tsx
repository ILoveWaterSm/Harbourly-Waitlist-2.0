import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Shell } from '@/components/Shell';
import { browseHref, readFilters } from '@/lib/browse';
import { getReference } from '@/lib/coaches';
import { formatWhole, priceSteps } from '@/lib/money';
import { getLocale, getViewer } from '@/lib/viewer';
import { Filters } from './Filters';
import s from './page.module.css';
import { Results, ResultsLoading } from './Results';

export const metadata: Metadata = { title: 'Browse coaches' };

export default async function Coaches({ searchParams }: PageProps<'/coaches'>) {
  const viewer = await getViewer(), locale = await getLocale();
  const { games, currencies } = await getReference(viewer?.id ?? null);
  const mine = currencies.get(locale.currency)!, filters = readFilters(await searchParams, games, mine);
  return (
    <Shell viewer={viewer}>
      <h1>Browse coaches</h1>
      <p className={s.lead}>Book a one-hour, 1-on-1 session with a coach. Your payment is held until you confirm the session went ahead.</p>
      <Filters now={filters} games={games} prices={priceSteps(mine).map((value) => ({ value, label: formatWhole(value, mine) }))} />
      {/* A new filter shows the loading rows; loading more keeps the list on screen. */}
      <Suspense key={browseHref({ ...filters, show: 0 })} fallback={<ResultsLoading />}>
        <Results {...{ filters, games, currencies, mine }} zone={locale.zone} viewerId={viewer?.id ?? null} />
      </Suspense>
    </Shell>
  );
}
