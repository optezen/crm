import type { ReactNode } from 'react';
import { Archivo, Inter } from 'next/font/google';
import './globals.css';

/** Brand type: Inter for reading, Archivo for headings and big numbers. Self-hosted by next/font, so no request leaves the app. */
const body = Inter({ subsets: ['latin'], variable: '--font-body', display: 'swap' });
const display = Archivo({ subsets: ['latin'], variable: '--font-display', display: 'swap' });

export const metadata = { title: { default: 'Optezen CRM', template: '%s | Optezen CRM' }, description: 'Leads, deals, follow-ups, appointments and billing in one workspace.' };

/** Applies the saved colour mode before the first paint, so a reload never flashes the other theme. */
const BOOT = `try{document.documentElement.dataset.theme=localStorage.getItem('optezen-theme')==='dark'?'dark':'light'}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: BOOT }} /></head>
      <body>{children}</body>
    </html>
  );
}
