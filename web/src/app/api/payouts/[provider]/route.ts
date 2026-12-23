import { payoutAccountsNamed, payoutChanged } from '@/lib/payouts';
import { BadMessage } from '@/lib/services/payments';
import { standInsAllowed } from '@/lib/services/standin';

/** Where Stripe says a coach's own account has changed. Anything but a 2xx makes it send that again. */
export async function POST(request: Request, { params }: RouteContext<'/api/payouts/[provider]'>) {
  const { provider } = await params;
  if (provider !== 'stripe' && !(provider === 'test' && standInsAllowed())) return new Response(null, { status: 404 });
  const body = await request.text();
  try {
    const service = payoutAccountsNamed(provider);
    if (service.name !== provider) return new Response(null, { status: 404 });
    const account = await service.read(body, request.headers);
    if (account) await payoutChanged(service, account);
    return new Response(null, { status: 200 });
  } catch (e) {
    console.error(`Payout message from ${provider} not handled:`, e);
    return new Response(null, { status: e instanceof BadMessage ? 400 : 500 });
  }
}
