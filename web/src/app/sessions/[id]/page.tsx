import type { Metadata } from 'next';
import { SessionPage, sessionTitle } from '@/app/sessions/SessionPage';

type Props = PageProps<'/sessions/[id]'>;
export const generateMetadata = ({ params }: Props): Promise<Metadata> => sessionTitle('gamer', params);
export default async function Page({ params, searchParams }: Props) {
  return <SessionPage role="gamer" id={(await params).id} step={(await searchParams).step} />;
}
