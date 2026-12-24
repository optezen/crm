'use client';
import { useEffect, useState } from 'react';
/** Good morning, afternoon or evening by the clock of the person reading it. The server does not know their time, so it says Hello until the page is ready. */
export function Greeting({ name }: { name: string }) {
  const [part, setPart] = useState('Hello');
  useEffect(() => { const h = new Date().getHours(); setPart(h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'); }, []);
  return <>{part}{name && `, ${name}`}</>;
}
