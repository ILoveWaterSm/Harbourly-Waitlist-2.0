import type { Metadata } from 'next';
import { SessionPage, sessionTitle } from '@/app/sessions/SessionPage';

type Props = PageProps<'/coach/sessions/[id]'>;
export const generateMetadata = ({ params }: Props): Promise<Metadata> => sessionTitle('coach', params);
export default async function Page({ params, searchParams }: Props) {
  return <SessionPage role="coach" id={(await params).id} step={(await searchParams).step} />;
}
