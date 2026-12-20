'use client';

import { useEffect, useState } from 'react';

export function ThemeToggle() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem('optezen-theme') === 'dark';
    document.documentElement.dataset.theme = saved ? 'dark' : 'light';
    setDark(saved);
  }, []);

  const select = (mode: 'light' | 'dark') => {
    document.documentElement.dataset.theme = mode;
    localStorage.setItem('optezen-theme', mode);
    setDark(mode === 'dark');
  };

  return <div className="theme-switch" role="group" aria-label="Color mode">
    <button type="button" aria-label="Light mode" aria-pressed={!dark} onClick={() => select('light')}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/></svg>
    </button>
    <button type="button" aria-label="Dark mode" aria-pressed={dark} onClick={() => select('dark')}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z"/></svg>
    </button>
  </div>;
}
