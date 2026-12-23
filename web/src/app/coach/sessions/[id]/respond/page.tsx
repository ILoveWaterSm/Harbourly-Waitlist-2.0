import { RespondPage, respondMetadata } from '@/app/sessions/ReportPage';

export const metadata = respondMetadata;
export default async function Page({ params }: PageProps<'/coach/sessions/[id]/respond'>) {
  return <RespondPage role="coach" id={(await params).id} />;
}
