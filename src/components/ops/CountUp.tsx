'use client';
import { useLayoutEffect, useRef } from 'react';
import { money } from '../../lib/operations/format';

let loaded = false;
const text = (v: number, currency?: string) => (currency ? money(v, currency) : new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(v));
/** A number that runs up to its value when you open the screen, and from the old value to the new one when it changes. The first page load shows it at once, so nothing flashes; screen readers only ever hear the final value. */
export function CountUp({ value, currency }: { value: number; currency?: string }) {
  const ref = useRef<HTMLSpanElement>(null), from = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return; const start = from.current ?? (loaded ? 0 : value); from.current = value;
    const done = () => { el.textContent = text(value, currency); };
    if (start === value || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
    const t0 = performance.now(); let raf = 0; const whole = Number.isInteger(value);
    const step = (t: number) => { const p = Math.min(1, (t - t0) / 650), e = 1 - (1 - p) ** 3, v = start + (value - start) * e; if (p >= 1) return done(); el.textContent = text(whole ? Math.round(v) : v, currency); raf = requestAnimationFrame(step); };
    el.textContent = text(start, currency); raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); done(); };
  }, [value, currency]);
  useLayoutEffect(() => { const t = setTimeout(() => { loaded = true; }, 0); return () => clearTimeout(t); }, []);
  return <><span ref={ref} aria-hidden="true">{text(value, currency)}</span><span className="sr-only">{text(value, currency)}</span></>;
}
