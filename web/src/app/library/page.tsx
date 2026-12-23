import { notFound } from 'next/navigation';
import { Button, ButtonLink, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { SelectField, TextAreaField, TextField } from '@/components/Field';
import { Blank, Notice, Skeleton } from '@/components/Notice';
import { Avatar, Flag, NewCoach } from '@/components/Person';
import { Rating, Stars } from '@/components/Rating';
import { Shell } from '@/components/Shell';
import { Status, type BookingStatus } from '@/components/Status';
import { getViewer } from '@/lib/viewer';
import s from './page.module.css';

/** Every shared component on one page, for checking by eye. Test environments only. */
export default async function Library() {
  if (process.env.TEST_LOGIN !== '1') notFound();
  const statuses: BookingStatus[] = ['pending_payment', 'confirmed', 'in_session', 'pending_confirmation', 'completed', 'disputed', 'refunded', 'cancelled'];
  return (
    <Shell viewer={await getViewer()}>
      <h1>Components</h1>
      <div className={s.grid}>
        <Card lit as="section"><h2>Buttons</h2>
          <div className={s.row}><Button>Book a session</Button><Button look="secondary">Choose a time</Button><Button look="warning">Cancel booking</Button></div>
          <div className={s.row}><Button busy>Holding your time</Button><Button disabled>Join session</Button><ButtonLink small look="secondary" href="/coaches">View session</ButtonLink></div>
          <div className={s.row}><TextLink href="/coaches">Report a problem</TextLink><TextLink quiet href="/coaches">Choose another time</TextLink></div>
        </Card>
        <Card as="section"><h2>People and status</h2>
          <div className={s.row}><Avatar name="Kairo" size={72} /><Avatar name="Vexa" size={56} /><Avatar name="snapking" /><Flag code="PH" /><Flag code="SG" /><Flag code="MY" /><NewCoach /></div>
          <div className={s.row}><Rating value={4.9} count={57} /><Rating value={null} count={0} /><Stars value={4} /></div>
          <div className={s.statuses}>{statuses.map((x) => <Status key={x} status={x} />)}<Status status="confirmed" note="Reschedule requested" /></div>
        </Card>
        <Card as="section"><h2>Fields</h2>
          <TextField label="Username" name="username" defaultValue="snapking" hint="Shown on your reviews and to coaches you book." />
          <TextField label="Email" name="email" type="email" defaultValue="snapking@" error="That email address isn’t complete. Check the part after the @." />
          <SelectField label="Game" name="game"><option>Mobile Legends</option><option>Valorant</option></SelectField>
          <TextAreaField label="What went well?" name="text" optional placeholder="Up to 500 characters" />
        </Card>
        <Card as="section"><h2>Messages</h2>
          <Notice title="Screen sharing needs a computer">On a phone you can talk, chat and watch.</Notice>
          <Notice warn title="Your payment didn’t go through">Your time is still held. Try again, or use another card.</Notice>
          <Blank mascot title="No sessions coming up" action={<ButtonLink look="secondary" href="/coaches">Browse coaches</ButtonLink>}>When you book a session, it shows here.</Blank>
          <Skeleton w="60%" h={18} /><Skeleton /><Skeleton w="80%" />
        </Card>
      </div>
    </Shell>
  );
}
