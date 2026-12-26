/** The business's logo, or its first letters until there is one. Decorative: the name is always written beside it. */
export function BrandMark({ name, logo, size }: { name: string; logo?: string; size?: 'lg' | 'xl' }) {
  const cls = `bmark${size ? ` ${size}` : ''}`;
  // eslint-disable-next-line @next/next/no-img-element -- already small, and served with a permanent cache
  if (logo) return <span className={`${cls} has-logo`} aria-hidden="true"><img src={logo} alt="" /></span>;
  const words = name.trim().split(/\s+/).filter(Boolean);
  return <span className={cls} aria-hidden="true">{((words[0]?.[0] ?? '?') + (words[1]?.[0] ?? '')).toUpperCase()}</span>;
}
