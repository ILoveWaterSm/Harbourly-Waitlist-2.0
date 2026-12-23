import { ReportPage, reportMetadata } from '@/app/sessions/ReportPage';

export const metadata = reportMetadata;
export default async function Page({ params, searchParams }: PageProps<'/sessions/[id]/report'>) {
  return <ReportPage role="gamer" id={(await params).id} asked={(await searchParams).reason} />;
}
