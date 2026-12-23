import 'server-only';
import { getReference } from '@/lib/coaches';
import { getDashboard } from '@/lib/dashboard';
import { tidyHold } from '@/lib/sessions';
import { rehearse, type Viewer } from '@/lib/viewer';

export async function load(viewer: Viewer) {
  await rehearse();
  await tidyHold(viewer.id);
  return Promise.all([getDashboard(viewer.id), getReference(viewer.id)]);
}
