'use client';
import { useRef, useState, useTransition } from 'react';
import { LOGO_BYTES, LOGO_SIDE } from '../lib/workspace/brand';
import type { FormState } from './ui/ActionForm';
import { BrandMark } from './ui/BrandMark';
import { Icon } from './ui/Icon';

/** Shrinks any picture the browser can open to a small PNG, so a phone photo of a sign works as well as a proper logo file. */
async function toPng(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const w0 = img.naturalWidth || LOGO_SIDE, h0 = img.naturalHeight || LOGO_SIDE;
    for (let side = LOGO_SIDE; side >= 80; side = Math.round(side * 0.75)) {
      const k = Math.min(1, side / Math.max(w0, h0)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
      const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
      const b64 = c.toDataURL('image/png').split(',')[1] ?? '';
      if (b64 && b64.length * 0.75 <= LOGO_BYTES) return b64;
    }
    throw new Error('large');
  } finally { URL.revokeObjectURL(url); }
}

export function LogoPicker({ name, logo, save }: { name: string; logo?: string; save: (png: string | null) => Promise<FormState> }) {
  const [state, setState] = useState<FormState>(null), [busy, start] = useTransition(), file = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState<string | undefined>(logo);
  const send = (png: string | null) => start(async () => { const r = await save(png); setState(r); if (r?.ok) setShown(png ? `data:image/png;base64,${png}` : undefined); });
  const pick = async (f?: File) => {
    if (!f) return; setState(null);
    try { send(await toPng(f)); } catch { setState({ error: 'That picture could not be opened. Try a PNG or JPG.' }); }
    if (file.current) file.current.value = '';
  };
  return <div className="logo-pick" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void pick(e.dataTransfer.files[0]); }}>
    <BrandMark name={name} logo={shown} size="xl" />
    <div className="stack" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn" disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" />{busy ? 'Saving…' : shown ? 'Change logo' : 'Upload logo'}</button>
        {shown && <button type="button" className="btn quiet" disabled={busy} onClick={() => send(null)}>Remove</button>}
      </div>
      <input ref={file} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label="Logo picture" onChange={e => void pick(e.target.files?.[0])} />
      <span className="hint">PNG or JPG. It appears in the menu, on bills and on your sign-in page.</span>
      {state?.error && <p className="err" role="alert">{state.error}</p>}{state?.ok && <p className="ok" role="status">{state.ok}</p>}
    </div>
  </div>;
}
