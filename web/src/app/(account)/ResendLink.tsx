'use client';
import { resendLink } from './actions';
import { Resend } from './Resend';

export const ResendLink = ({ wait }: { wait: number }) => <Resend wait={wait} label="Send another link" action={async () => (await resendLink()).error} />;
