const TONES = ['sky', 'cyan', 'navy', 'steel', 'aqua', 'blue'];
/** Initials on a soft blue circle. The shade comes from the name, so the same person always looks the same. */
export function Avatar({ name, size }: { name: string; size?: 'lg' | 'sm' }) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = ((words[0]?.[0] ?? '?') + (words.length > 1 ? words.at(-1)![0] : '')).toUpperCase();
  const tone = TONES[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % TONES.length];
  return <span className={`av t-${tone}${size ? ` ${size}` : ''}`} aria-hidden="true">{initials}</span>;
}
