import { standInPhone } from './phone.standin';
import { pick } from './standin';

/** Text-message codes. Twilio Verify makes, sends and checks them; we never see the code. Numbers are in +6591234567 form. */
export type Phone = {
  /** 'refused': this number can't get our texts. 'wait': too many texts to it just now. */
  sendCode(phone: string): Promise<'sent' | 'refused' | 'wait'>;
  /** 'expired': no code is waiting (10 minutes passed, or it was used). 'wait': too many wrong codes. */
  checkCode(phone: string, code: string): Promise<'right' | 'wrong' | 'expired' | 'wait'>;
};

export const phone = (): Phone => {
  const service = process.env.TWILIO_VERIFY_SERVICE_SID, key = process.env.TWILIO_API_KEY_SID, secret = process.env.TWILIO_API_KEY_SECRET;
  return pick('Phone codes', { TWILIO_VERIFY_SERVICE_SID: service, TWILIO_API_KEY_SID: key, TWILIO_API_KEY_SECRET: secret },
    () => twilioPhone(service!, key!, secret!), standInPhone);
};

// https://www.twilio.com/docs/verify/api/error-codes
const REFUSED = [60200, 60205, 60220, 60238, 60410, 60412], WAIT = [60202, 60203, 60207, 60212];

export function twilioPhone(service: string, key: string, secret: string): Phone {
  async function post(path: string, form: Record<string, string>) {
    const res = await fetch(`https://verify.twilio.com/v2/Services/${service}/${path}`, {
      method: 'POST', body: new URLSearchParams(form), signal: AbortSignal.timeout(10_000),
      headers: { Authorization: 'Basic ' + Buffer.from(`${key}:${secret}`).toString('base64') },
    });
    const body = await res.json().catch(() => ({})) as { status?: string; code?: number };
    return { http: res.status, status: body.status, code: body.code ?? 0 };
  }
  const failed = (r: { http: number; code: number }) => new Error(`Twilio Verify answered ${r.http}, code ${r.code}`);
  return {
    async sendCode(to) {
      const r = await post('Verifications', { To: to, Channel: 'sms' });
      if (r.http < 300) return 'sent';
      if (REFUSED.includes(r.code)) return 'refused';
      if (WAIT.includes(r.code)) return 'wait';
      throw failed(r);
    },
    async checkCode(to, code) {
      const r = await post('VerificationCheck', { To: to, Code: code });
      if (r.http < 300) return r.status === 'approved' ? 'right' : r.status === 'pending' ? 'wrong' : r.status === 'max_attempts_reached' ? 'wait' : 'expired';
      if (r.http === 404) return 'expired';
      if (WAIT.includes(r.code)) return 'wait';
      throw failed(r);
    },
  };
}
