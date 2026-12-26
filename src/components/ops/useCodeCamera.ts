'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

type Reader = (video: HTMLVideoElement) => Promise<string | null>;
interface Detector { detect(source: HTMLVideoElement): Promise<{ rawValue?: string }[]> }
type DetectorCtor = { new (o?: { formats?: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };
const FORMATS = ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a', 'upc_e'];

/** The browser's own reader when it has one (barcodes and QR). Otherwise a small QR reader, fetched only then, which is what iPhones need. */
async function makeReader(): Promise<{ read: Reader; qrOnly: boolean }> {
  const Ctor = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  if (Ctor) try {
    const has = (await Ctor.getSupportedFormats?.()) ?? FORMATS, formats = FORMATS.filter(f => has.includes(f));
    if (formats.length) { const d = new Ctor({ formats }); return { qrOnly: false, read: async v => (await d.detect(v))[0]?.rawValue?.trim() || null }; }
  } catch { /* fall through to the QR reader */ }
  const { default: jsQR } = await import('jsqr'), canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  return { qrOnly: true, read: async v => {
    if (!ctx || !v.videoWidth) return null; const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
    canvas.width = Math.round(v.videoWidth * k); canvas.height = Math.round(v.videoHeight * k); ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height); return jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data.trim() || null;
  } };
}

/** Reads one code from the camera and then switches it off. `open` is the window it lives in: closing it always stops the camera, even when permission is given afterwards. */
export function useCodeCamera(open: boolean, onCode: (raw: string) => void) {
  const [active, setActive] = useState(false), [status, setStatus] = useState<string | null>(null);
  const openRef = useRef(false), video = useRef<HTMLVideoElement | null>(null), stream = useRef<MediaStream | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null), cb = useRef(onCode);
  useEffect(() => { cb.current = onCode; });
  const stop = useCallback(() => { if (timer.current) clearTimeout(timer.current); timer.current = null; stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; setActive(false); }, []);
  useEffect(() => { openRef.current = open; if (!open) { stop(); setStatus(null); } }, [open, stop]);
  useEffect(() => () => { openRef.current = false; stop(); }, [stop]);
  const start = useCallback(async () => {
    setStatus(null);
    if (!navigator.mediaDevices?.getUserMedia) { setStatus('Camera is not available in this browser. Type the code, or use a handheld scanner.'); return; }
    stop();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (!openRef.current || stream.current) { s.getTracks().forEach(t => t.stop()); return; }
      stream.current = s; setActive(true);
      requestAnimationFrame(() => { if (video.current && stream.current === s) { video.current.srcObject = s; video.current.play().catch(() => {}); } });
      const { read, qrOnly } = await makeReader(); if (stream.current !== s) return;
      setStatus(qrOnly ? 'Point at the QR code. This browser reads QR codes only, so type a barcode number instead.' : 'Point at the QR code or barcode.');
      const tick = async () => {
        if (stream.current !== s) return; let raw: string | null = null;
        try { if (video.current && video.current.readyState >= 2) raw = await read(video.current); } catch { /* one bad frame; try the next */ }
        if (stream.current !== s) return;
        if (raw) { navigator.vibrate?.(60); setStatus(`Scanned: ${raw}`); stop(); cb.current(raw); return; }
        timer.current = setTimeout(() => { void tick(); }, 120);
      };
      void tick();
    } catch { stop(); setStatus('The camera could not start. Allow it in the browser, or type the code instead.'); }
  }, [stop]);
  return { active, status, start, stop, video };
}
