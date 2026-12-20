import type { ReactNode } from 'react';
import './globals.css';

export const metadata = { title: { default: 'Optezen CRM', template: '%s | Optezen CRM' }, description: 'Leads, deals, follow-ups, appointments and billing in one workspace.' };

/** Applies the saved colour mode before the first paint, so a reload never flashes the other theme. */
const BOOT = `try{document.documentElement.dataset.theme=localStorage.getItem('optezen-theme')==='dark'?'dark':'light'}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: BOOT }} /></head>
      <body>{children}</body>
    </html>
  );
}
