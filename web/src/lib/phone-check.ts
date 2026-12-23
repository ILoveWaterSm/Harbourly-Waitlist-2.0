import 'server-only';
import { allowed, visitorIp } from './limits';
import { phone } from './services/phone';

/** Texts a code to a number, within the limits. Returns what to tell the person if it can't be sent. */
export async function textCode(id: string, number: string): Promise<string | undefined> {
  if (!(await allowed(['codeGap', id]))) return 'We texted you a moment ago. Give it half a minute to arrive.';
  if (!(await allowed(['codeUser', id], ['codeUserDay', id], ['codePhone', number], ['codeIp', await visitorIp()]))) return 'That’s a lot of codes in a short time. Try again in an hour.';
  const sent = await phone().sendCode(number);
  if (sent === 'refused') return 'We can’t text that number. Check it, or use another mobile number.';
  if (sent === 'wait') return 'That number has had several codes already. Wait 10 minutes, then try again.';
}
/** Checks a code. Nothing back means it was right. */
export async function tryCode(id: string, number: string, code: unknown): Promise<string | undefined> {
  if (!/^\d{6}$/.test(String(code))) return 'Enter the 6 digits from the text message.';
  if (!(await allowed(['codeTry', id], ['codeTry', number]))) return 'Too many wrong codes. Try again in an hour.';
  const answer = await phone().checkCode(number, String(code));
  if (answer === 'wrong') return 'That code doesn’t match. Check the latest text and try again.';
  if (answer === 'expired') return 'That code has run out. Send a new one.';
  if (answer === 'wait') return 'Too many wrong codes. Wait 10 minutes, then send a new one.';
}
