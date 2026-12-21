'use client';
import { useEffect, useRef, type ReactNode } from 'react';

/** A disclosure menu. It opens with a native <details>, so it works with the keyboard and before hydration; this adds closing on Escape, outside click and after choosing a link. */
export function Menu({ summary, label, buttonClass = 'btn', align = 'right', panel, children }: { summary: ReactNode; label?: string; buttonClass?: string; align?: 'left' | 'right'; panel?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: PointerEvent) => { const d = ref.current; if (d?.open && !d.contains(e.target as Node)) d.open = false; };
    const key = (e: KeyboardEvent) => { const d = ref.current; if (e.key === 'Escape' && d?.open) { d.open = false; d.querySelector('summary')?.focus(); } };
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', key); };
  }, []);
  return <details ref={ref} className="menu" onClick={e => { if ((e.target as HTMLElement).closest('.menu-pop a,.menu-pop [data-close]')) ref.current!.open = false; }}>
    <summary className={buttonClass} aria-label={label} title={label}>{summary}</summary>
    <div className={`menu-pop${align === 'left' ? ' left' : ''}${panel ? ' menu-panel' : ''}`}>{children}</div>
  </details>;
}
