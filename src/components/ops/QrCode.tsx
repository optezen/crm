import { qrPath } from '../../lib/operations/qr';
/** Always dark on white, in dark mode too, because scanners need it that way. */
export function QrCode({ value, label }: { value: string; label: string }) { const { d, size } = qrPath(value); return <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges"><rect width={size} height={size} fill="#fff" /><path d={d} fill="#111" /></svg>; }
