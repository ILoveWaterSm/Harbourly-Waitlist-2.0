import { RespondPage, respondMetadata } from '@/app/sessions/ReportPage';

export const metadata = respondMetadata;
export default async function Page({ params }: PageProps<'/sessions/[id]/respond'>) {
  return <RespondPage role="gamer" id={(await params).id} />;
}
