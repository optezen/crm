'use client';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';
/** Narrows the sidebar to icons so tables get the whole width. The choice is remembered in this browser. Desktop only (phones use a menu). */
export function SideToggle() {
  const [hidden, setHidden] = useState<boolean | null>(null);
  useEffect(() => { try { setHidden(localStorage.getItem('side-hidden') === '1'); } catch { setHidden(false); } }, []);
  useEffect(() => { if (hidden === null) return; document.querySelector('.shell')?.toggleAttribute('data-side-hidden', hidden); try { localStorage.setItem('side-hidden', hidden ? '1' : '0'); } catch {} }, [hidden]);
  const text = hidden ? 'Show menu' : 'Hide menu';
  return <button type="button" className="btn side-toggle" onClick={() => setHidden(h => !h)} aria-pressed={!!hidden} aria-label={text} title={text}><Icon name="panel" /></button>;
}
