'use client';
import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

const EVERY = 20_000;
/** Nothing is fetched while the person is typing, has a window open, or is looking at another tab. */
const busy = () => { const a = document.activeElement; return document.hidden || !navigator.onLine || !!document.querySelector('dialog[open]') || (a instanceof HTMLElement && a.matches('input, textarea, select, [contenteditable="true"]')); };
/** Keeps the numbers on this screen up to date by themselves. */
export function LiveRefresh() {
  const router = useRouter(), [pending, start] = useTransition(), [online, setOnline] = useState(true);
  useEffect(() => {
    let last = Date.now(); const go = () => { if (busy()) return; last = Date.now(); start(() => router.refresh()); };
    const t = setInterval(go, EVERY), seen = () => { if (!document.hidden && Date.now() - last > 5000) go(); }, net = () => setOnline(navigator.onLine);
    document.addEventListener('visibilitychange', seen); addEventListener('online', net); addEventListener('offline', net); net();
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); removeEventListener('online', net); removeEventListener('offline', net); };
  }, [router]);
  return <span className={`live${online ? '' : ' off'}${pending ? ' now' : ''}`} title={online ? 'This screen updates by itself every 20 seconds' : 'No internet. It will update when you are back online.'}><i />{online ? 'Live' : 'Offline'}</span>;
}
