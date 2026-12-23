import { takeMessage } from '@/lib/bookings';
import { BadMessage, paymentsNamed } from '@/lib/services/payments';
import { standInsAllowed } from '@/lib/services/standin';

/** Where Stripe and Xendit send their messages. Anything but a 2xx makes them send it again. */
export async function POST(request: Request, { params }: RouteContext<'/api/payments/[provider]'>) {
  const { provider } = await params;
  if (provider !== 'stripe' && provider !== 'xendit' && !(provider === 'test' && standInsAllowed())) return new Response(null, { status: 404 });
  const body = await request.text();
  try {
    // Never the stand-in at a real provider's address, whichever keys are missing.
    const service = paymentsNamed(provider as 'stripe' | 'xendit' | 'test');
    if (service.name !== provider) return new Response(null, { status: 404 });
    const message = await service.read(body, request.headers);
    if (message) await takeMessage(service.name, message);
    return new Response(null, { status: 200 });
  } catch (e) {
    console.error(`Message from ${provider} not handled:`, e);
    return new Response(null, { status: e instanceof BadMessage ? 400 : 500 });
  }
}
