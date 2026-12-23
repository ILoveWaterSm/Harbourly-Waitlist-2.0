import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/sora/index.css';
import '@fontsource-variable/geist/index.css';
import '@fontsource-variable/geist-mono/index.css';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Harbourly', template: '%s | Harbourly' },
  description: 'One-hour, 1-on-1 esports coaching in Southeast Asia, with coaches whose identity is checked.',
};
export const viewport: Viewport = { themeColor: '#030b17', colorScheme: 'dark' };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en-GB"><body>{children}</body></html>;
}
