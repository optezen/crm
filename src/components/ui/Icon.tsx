// One outline icon set (24x24 grid) for the whole application, so no screen falls back to emoji or text glyphs.
const PATHS = {
  home: 'M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10',
  lead: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  contact: 'M5 3h14v18H5zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM8 17a4 4 0 018 0',
  account: 'M4 21V5l8-2v18M12 8l8 2v11M2 21h20M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2',
  deal: 'M3 8h18v12H3zM9 8V5h6v3M3 13h18',
  check: 'M9 11l2 2 4-4M5 4h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1z',
  tick: 'M5 12l5 5L19 7',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  box: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  chart: 'M5 20V11M12 20V4M19 20v-6M3 20h18',
  report: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6',
  table: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 10v9',
  overview: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  form: 'M4 4h16v5H4zM4 13h16v7H4zM7 6.5h4M7 16.5h7',
  pipeline: 'M4 5h4v14H4zM10 5h4v10h-4zM16 5h4v6h-4z',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  blueprint: 'M4 4h6v6H4zM14 14h6v6h-6zM10 7h5a2 2 0 012 2v5',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  sequence: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  team: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2 20a7 7 0 0114 0M17 4.5a3.5 3.5 0 010 6.5M22 20a6 6 0 00-4-5.6',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3A4 4 0 0011 18.700l1-1',
  pulse: 'M3 12h4l3-8 4 16 3-8h4',
  assistant: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  bell: 'M6 9a6 6 0 0112 0c0 6 2 7 2 7H4s2-1 2-7zM10 20a2 2 0 004 0',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  minus: 'M5 12h14',
  star: 'M12 3.500l2.600 5.400 5.900.800-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.500 9.700l5.900-.800z',
  plus: 'M12 5v14M5 12h14',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6L6 18',
  sparkle: 'M10 4l1.8 5.2L17 11l-5.2 1.8L10 18l-1.8-5.2L3 11l5.200-1.800zM18 15v5M15.500 17.500h5',
  eye: 'M2 12s3.600-6.500 10-6.500S22 12 22 12s-3.600 6.500-10 6.500S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  eyeoff: 'M4 4l16 16M9.900 5.700A10 10 0 0112 5.500c6.400 0 10 6.500 10 6.500a17 17 0 01-3 3.600M6.200 7.600A17 17 0 002 12s3.600 6.500 10 6.500a10 10 0 004-.800M9.900 9.900a3 3 0 004.200 4.200',
  forward: 'M5 12h14M13 6l6 6-6 6',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  up: 'M6 14l6-6 6 6',
  down: 'M6 10l6 6 6-6',
  filter: 'M4 5h16l-6 8v5l-4 2v-7z',
  columns: 'M4 5h16v14H4zM9.5 5v14M14.5 5v14',
  phone: 'M6.6 10.800a15 15 0 006.6 6.600l2.2-2.200a1 1 0 011-.25 11 11 0 003.5.56 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.500a1 1 0 011 1c0 1.2.2 2.4.56 3.500a1 1 0 01-.25 1z',
  message: 'M4 20l1.3-4A8 8 0 118.5 19zM9 10h6M9 13h4',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  moon: 'M20.5 14.500A8.5 8.5 0 019.5 3.500a8.5 8.5 0 1011 11z',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.500M17.5 17.500L19 19M19 5l-1.5 1.500M6.5 17.500L5 19',
  signout: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
  panel: 'M4 4h16v16H4zM9 4v16',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  mic: 'M12 15a3 3 0 003-3V6a3 3 0 00-6 0v6a3 3 0 003 3zM6 11a6 6 0 0012 0M12 17v4',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  download: 'M12 4v12M7 11l5 5 5-5M4 20h16',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return <svg className={className ? `icon ${className}` : 'icon'} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 3.2 : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

export type Tone = 'blue' | 'sky' | 'cyan' | 'navy' | 'aqua' | 'steel' | 'good' | 'bad' | 'wait' | 'plain';
/** An icon on a bright square. Each area of the app has one colour, so people can find it by colour as well as by name. */
export function Tile({ icon, tone = 'blue', size = 'md', className }: { icon: IconName; tone?: Tone; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return <span aria-hidden="true" className={`tile ${tone === 'plain' ? 'plain' : `t-${tone}`}${size === 'md' ? '' : ` ${size}`}${className ? ` ${className}` : ''}`}><Icon name={icon} size={size === 'sm' ? 18 : size === 'lg' ? 28 : 23} /></span>;
}
