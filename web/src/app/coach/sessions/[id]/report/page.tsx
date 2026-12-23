import { ReportPage, reportMetadata } from '@/app/sessions/ReportPage';

export const metadata = reportMetadata;
export default async function Page({ params, searchParams }: PageProps<'/coach/sessions/[id]/report'>) {
  return <ReportPage role="coach" id={(await params).id} asked={(await searchParams).reason} />;
}
