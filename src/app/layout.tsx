import type { ReactNode } from 'react';
import './globals.css';
import './palette.css';
import './glass.css';
import './night.css';
import './studio.css';

export const metadata = { title: 'Optezen — Configuration Studio', description: 'AI-first configurable business operating system' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
