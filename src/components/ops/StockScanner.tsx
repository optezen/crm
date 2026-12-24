'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { callOps } from '../../app/(app)/work/ops-actions';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';

export interface ScanProduct {
  id: string;
  name: string;
  sku: string;
  onHand: number;
  unit: string;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<{ rawValue?: string }[]>;
}

export function StockScanner({
  products,
  locations,
  canReceive,
}: {
  products: ScanProduct[];
  locations: { id: string; name: string }[];
  canReceive: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [mode, setMode] = useState<'out' | 'in'>('out');
  const [locationId, setLocationId] = useState(locations[0]?.id ?? '');
  const [qty, setQty] = useState('1');
  const [note, setNote] = useState('');
  const [camActive, setCamActive] = useState(false);
  const [camStatus, setCamStatus] = useState<string | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamActive(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);
  useEffect(() => {
    if (!open) stopCamera();
  }, [open, stopCamera]);

  const startCamera = useCallback(async () => {
    setCamStatus(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCamStatus('Camera is not available in this browser. Type or use a handheld barcode scanner below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCamActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });

      const DetectorCtor = (window as unknown as { BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
      if (!DetectorCtor) {
        setCamStatus('Camera preview is active. Live barcode auto-read is supported in Chrome/Edge — you can also type or scan SKU below.');
        return;
      }
      const detector = new DetectorCtor({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a', 'upc_e'] });
      const scanFrame = async () => {
        if (!streamRef.current) return;
        const vid = videoRef.current;
        if (vid && vid.readyState >= 2) {
          try {
            const hits = await detector.detect(vid);
            const raw = hits[0]?.rawValue?.trim();
            if (raw) {
              setCode(raw);
              setCamStatus(`Scanned: ${raw}`);
              stopCamera();
              return;
            }
          } catch {
            // ignore transient frame read errors
          }
        }
        rafRef.current = requestAnimationFrame(() => { void scanFrame(); });
      };
      rafRef.current = requestAnimationFrame(() => { void scanFrame(); });
    } catch {
      setCamStatus('Camera permission was denied. Type or scan the barcode into the box below.');
      stopCamera();
    }
  }, [stopCamera]);

  const matched = useMemo(() => {
    const q = code.trim().toLowerCase();
    if (!q) return null;
    return (
      products.find((p) => p.sku.toLowerCase() === q) ??
      products.find((p) => p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)) ??
      null
    );
  }, [code, products]);

  function handleSubmit() {
    if (!matched || !locationId) return;
    const n = Number(qty);
    if (!Number.isFinite(n) || n <= 0) {
      setStatus({ ok: false, text: 'Enter a quantity greater than 0.' });
      return;
    }
    setStatus(null);
    start(async () => {
      const fn = mode === 'in' ? 'stock_receive' : 'stock_consume';
      const args =
        mode === 'in'
          ? { p_product: matched.id, p_location: locationId, p_qty: n, p_reason: note.trim() || 'Scanned stock in' }
          : { p_product: matched.id, p_location: locationId, p_qty: n, p_ref_type: null, p_ref_id: null, p_reason: note.trim() || 'Scanned stock out' };
      const res = await callOps(fn, args, mode === 'in' ? `Added ${n} ${matched.unit} to ${matched.name}.` : `Used ${n} ${matched.unit} of ${matched.name}.`);
      if (!res.ok) {
        setStatus({ ok: false, text: res.error });
        return;
      }
      setStatus({ ok: true, text: res.message });
      setCode('');
      setQty('1');
      setNote('');
      router.refresh();
    });
  }

  return (
    <>
      <button type="button" className="btn" onClick={() => { setOpen(true); setStatus(null); }}>
        <Icon name="search" size={16} />
        Scan barcode / SKU
      </button>

      <Dialog open={open} onClose={() => { if (!pending) setOpen(false); }} label="Scan stock barcode or SKU">
        <div className="dlg-head">
          <h2>Stock with scan</h2>
          <button type="button" className="btn quiet icon-only" aria-label="Close" disabled={pending} onClick={() => setOpen(false)}>
            <Icon name="close" />
          </button>
        </div>

        <div className="stack" style={{ gap: 14 }}>
          <div className="row between">
            <span className="muted small">Scan a barcode with your camera, a USB scanner, or type a SKU / product name.</span>
            <button type="button" className="btn sm" onClick={camActive ? stopCamera : startCamera}>
              {camActive ? 'Stop camera' : 'Use camera'}
            </button>
          </div>

          {camActive && (
            <div style={{ borderRadius: 12, overflow: 'hidden', background: '#000', maxHeight: 220 }}>
              <video ref={videoRef} muted playsInline style={{ width: '100%', maxHeight: 220, objectFit: 'cover', display: 'block' }} />
            </div>
          )}
          {camStatus && <p className="muted small">{camStatus}</p>}

          <div className="field">
            <label htmlFor="scan-code">Barcode / SKU or item name</label>
            <input
              id="scan-code"
              className="input"
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Scan barcode or type SKU…"
            />
          </div>

          {code.trim() && (
            matched ? (
              <div className="notice" role="status">
                <strong>{matched.name}</strong>
                <span>SKU: {matched.sku} · On hand: {matched.onHand} {matched.unit}</span>
              </div>
            ) : (
              <p className="err">No product matches “{code.trim()}”.</p>
            )
          )}

          <div className="row">
            <button type="button" className="btn sm" aria-pressed={mode === 'out'} onClick={() => setMode('out')}>
              Stock out (−)
            </button>
            {canReceive && (
              <button type="button" className="btn sm" aria-pressed={mode === 'in'} onClick={() => setMode('in')}>
                Stock in (+)
              </button>
            )}
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="scan-loc">Location</label>
              <select id="scan-loc" className="input" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="scan-qty">Quantity</label>
              <input id="scan-qty" className="input" type="number" min="0.001" step="1" value={qty} onChange={(e) => setQty(e.target.value)} />
            </div>
          </div>

          <div className="field">
            <label htmlFor="scan-note">Note (optional)</label>
            <input id="scan-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Counter sale, restock, etc." />
          </div>

          {status && <p className={status.ok ? 'ok' : 'err'} role="status">{status.text}</p>}

          <div className="row">
            <button type="button" className="btn primary" disabled={pending || !matched || !locationId} onClick={handleSubmit}>
              {pending ? 'Saving…' : mode === 'in' ? 'Record stock in' : 'Record stock out'}
            </button>
            <button type="button" className="btn" disabled={pending} onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
