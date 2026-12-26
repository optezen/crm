import qrcode from 'qrcode-generator';
/** The QR for a code as one SVG path on a (size x size) grid, with the four-module quiet edge scanners need. */
export function qrPath(text: string): { d: string; size: number } {
  const qr = qrcode(0, 'M'); qr.addData(unescape(encodeURIComponent(text)), 'Byte'); qr.make(); const n = qr.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (!qr.isDark(y, x)) continue; let w = 1; while (x + w < n && qr.isDark(y, x + w)) w++; d += `M${x + 4} ${y + 4}h${w}v1h-${w}z`; x += w; }
  return { d, size: n + 8 };
}
