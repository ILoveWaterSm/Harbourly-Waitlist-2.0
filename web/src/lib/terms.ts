/** Change this when new Terms of Service go live. Everyone is then asked to accept them before carrying on. */
export const TERMS_VERSION = '2026-12';
const site = process.env.NEXT_PUBLIC_MARKETING_URL ?? 'https://www.harbourly.gg';
export const TERMS_URL = `${site}/terms-of-service.html`, PRIVACY_URL = `${site}/privacy-policy.html`;
export const SUPPORT_EMAIL = 'support@harbourly.gg';
