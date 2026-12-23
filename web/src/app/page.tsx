import { redirect } from 'next/navigation';
import { getViewer } from '@/lib/viewer';

export default async function Home() {
  redirect((await getViewer()) ? '/dashboard' : '/coaches');
}
