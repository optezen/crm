'use client';
import { useEffect, useRef, useState } from 'react';
import { LocalTime } from '../ui/LocalTime';

export type Move = { id: number; product: string; delta: number; kind: string; note: string | null; at: string };
const KIND: Record<string, string> = { receipt: 'Stock in', consumption: 'Used', adjustment: 'Count corrected', transfer_in: 'Moved in', transfer_out: 'Moved out' };
/** The latest ins and outs. When the screen updates by itself, the rows that just arrived light up for a moment. */
export function MovesList({ moves }: { moves: Move[] }) {
  const top = useRef(moves[0]?.id ?? 0), [after, setAfter] = useState(Infinity), newest = moves[0]?.id ?? 0;
  useEffect(() => { if (newest <= top.current) return; setAfter(top.current); top.current = newest; const t = setTimeout(() => setAfter(Infinity), 4000); return () => clearTimeout(t); }, [newest]);
  return moves.length === 0 ? <p className="muted">Nothing has moved yet.</p> : <ul className="moves-list">{moves.map(m => <li key={m.id} className={m.id > after ? 'fresh' : undefined}><b className={m.delta < 0 ? 'danger-text' : 'success-text'}>{m.delta > 0 ? '+' : ''}{m.delta}</b><span><strong>{m.product}</strong><small className="muted">{KIND[m.kind] ?? 'Changed'}{m.note ? `, ${m.note}` : ''}</small></span><small className="muted"><LocalTime iso={m.at} /></small></li>)}</ul>;
}
