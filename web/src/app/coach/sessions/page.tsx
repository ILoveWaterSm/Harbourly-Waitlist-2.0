import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SessionsPage } from '@/app/sessions/List';
import { requireViewer } from '@/lib/viewer';

export const metadata: Metadata = { title: 'Coach sessions' };
export default async function CoachSessions({ searchParams }: PageProps<'/coach/sessions'>) {
  const viewer = await requireViewer('/coach/sessions');
  if (!viewer.coach) redirect('/coach/apply');
  return <SessionsPage viewer={viewer} role="coach" show={(await searchParams).show} />;
}
