'use client';
import { useRef, type ReactNode } from 'react';

/** A GET form whose menus act as soon as they change. Only controls marked data-auto submit by themselves; the rest wait for a button. */
export function AutoForm({ action, className, label, children }: { action: string; className?: string; label?: string; children: ReactNode }) {
  const ref = useRef<HTMLFormElement>(null);
  return <form ref={ref} action={action} className={className} aria-label={label} onChange={e => { if ((e.target as unknown as HTMLElement).hasAttribute('data-auto')) ref.current?.requestSubmit(); }}>{children}</form>;
}
