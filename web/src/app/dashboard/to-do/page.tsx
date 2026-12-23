import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Blank, Skeleton } from '@/components/Notice';
import { Retry } from '@/components/Retry';
import { Shell } from '@/components/Shell';
import { requireViewer, type Viewer } from '@/lib/viewer';
import { load } from '../load';
import { TodoBox } from '../Todo';
import s from '../dashboard.module.css';

export const metadata: Metadata = { title: 'To do' };
export default async function TodoPage() {
  const viewer = await requireViewer('/dashboard/to-do');
  return (
    <Shell viewer={viewer}>
      <p className={s.back}><TextLink quiet href="/dashboard">Back to Dashboard</TextLink></p>
      <h1>To do</h1>
      <div className={s.all}><Suspense fallback={<div role="status" aria-label="Loading your to-do list"><Card lit><Skeleton w="50%" h={20} /></Card></div>}><All viewer={viewer} /></Suspense></div>
    </Shell>
  );
}
async function All({ viewer }: { viewer: Viewer }) {
  const loaded = await load(viewer).catch((e: unknown) => { console.error(e); return null; });
  if (!loaded) return <div role="alert"><Blank mascot title="We couldn’t load your to-do list" action={<Retry />}>Something went wrong on our side. Your bookings and payments aren’t affected.</Blank></div>;
  return <TodoBox items={loaded[0].todo} level={2} zone={viewer.zone} now={new Date()} currencies={loaded[1].currencies} />;
}
