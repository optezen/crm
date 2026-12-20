'use client';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';

/** Menu item that switches the colour mode. The saved choice is applied before first paint by the root layout. */
export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => { setDark(document.documentElement.dataset.theme === 'dark'); }, []);
  const flip = () => { const next = !dark; document.documentElement.dataset.theme = next ? 'dark' : 'light'; try { localStorage.setItem('optezen-theme', next ? 'dark' : 'light'); } catch {} setDark(next); };
  return <button type="button" onClick={flip}><Icon name={dark ? 'sun' : 'moon'} />{dark ? 'Light mode' : 'Dark mode'}</button>;
}
