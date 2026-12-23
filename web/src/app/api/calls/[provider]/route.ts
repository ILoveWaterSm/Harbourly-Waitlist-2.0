import { takeCallMessage } from '@/lib/live';
import { BadCallMessage, calls } from '@/lib/services/calls';
import { standInsAllowed } from '@/lib/services/standin';

/** Where LiveKit says who joined and left. Anything but a 2xx makes it try again. */
export async function POST(request: Request, { params }: RouteContext<'/api/calls/[provider]'>) {
  const { provider } = await params;
  if (provider !== 'livekit' && !(provider === 'test' && standInsAllowed())) return new Response(null, { status: 404 });
  try {
    const service = calls();
    if (service.name !== provider) return new Response(null, { status: 404 });      // never the stand-in at the real address
    const message = await service.read(await request.text(), request.headers);
    if (message) await takeCallMessage(message);
    return new Response(null, { status: 200 });
  } catch (e) {
    console.error(`Message from ${provider} not handled:`, e);
    return new Response(null, { status: e instanceof BadCallMessage ? 400 : 500 });
  }
}
