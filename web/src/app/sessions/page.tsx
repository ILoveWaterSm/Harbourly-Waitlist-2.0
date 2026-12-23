import type { Metadata } from 'next';
import { requireViewer } from '@/lib/viewer';
import { SessionsPage } from './List';

export const metadata: Metadata = { title: 'My sessions' };
export default async function MySessions({ searchParams }: PageProps<'/sessions'>) {
  return <SessionsPage viewer={await requireViewer('/sessions')} role="gamer" show={(await searchParams).show} />;
}
