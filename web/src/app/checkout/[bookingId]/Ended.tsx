import { ButtonLink } from '@/components/Button';
import { Blank } from '@/components/Notice';
import type { Booking } from '@/lib/bookings';
import { formatExact, type Currency } from '@/lib/money';
import { formatTime, inWords, LIMITS } from '@/lib/time';
import { bookHref } from '../../coaches/[username]/book/href';

/** The hold is over. If money came in too late, it says so and that it's going back. */
export function Ended({ b, zone, currency }: { b: Booking; zone: string; currency: Currency }) {
  const when = formatTime(b.startsAt, zone);
  return (
    <Blank mascot level={1} title="This time is no longer held" action={<ButtonLink href={bookHref(b.coachUsername, b.gameId)}>Choose another time</ButtonLink>}>
      {b.payment === 'returned'
        ? <>Your payment arrived after {when} with {b.coach} had been released, so you’re not booked. All of it, {formatExact(b.total, currency)}, is being refunded to the way you paid.</>
        : <>{when} with {b.coach} has been released. We hold a time for {inWords(LIMITS.hold)} while you pay, and you haven’t been charged. If it’s still free, you can choose it again.</>}
    </Blank>
  );
}
