import type { CSSProperties, ReactNode } from 'react';
import { axis, shortMoney } from '../../lib/operations/metrics';
import { money } from '../../lib/operations/format';

const whole = (v: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(v);
type Fmt = { currency?: string; unit?: string };
const full = (v: number, f: Fmt) => (f.currency ? money(v, f.currency) : `${whole(v)}${f.unit ? ` ${f.unit}` : ''}`);
const short = (v: number, f: Fmt) => (f.currency ? shortMoney(v, f.currency) : new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(v));
const Grid = ({ ticks, f }: { ticks: number[]; f: Fmt }) => <div className="oc-grid" aria-hidden="true">{ticks.map(t => <i key={t} style={{ bottom: `${(t / ticks[ticks.length - 1]) * 100}%` }}><b>{short(t, f)}</b></i>)}</div>;
const Table = ({ head, rows }: { head: string[]; rows: string[][] }) => <details className="oc-table"><summary>Show as a table</summary><div className="table-wrap" role="region" aria-label={head.join(', ')} tabIndex={0}><table><thead><tr>{head.map((h, i) => <th key={h} scope="col" className={i ? 'right' : undefined}>{h}</th>)}</tr></thead><tbody>{rows.map(r => <tr key={r[0]}>{r.map((c, i) => <td key={i} className={i ? 'right' : undefined}>{c}</td>)}</tr>)}</tbody></table></div></details>;

/** Two measures side by side for each month or day, on one scale. Drawn on the server and grown with CSS, so it costs the browser no script. Hover or tab to a column for its exact figures. */
export function PairBars({ data, a, b, format: f, every = 1 }: { data: { key: string; label: string; a: number; b: number }[]; a: string; b: string; format: Fmt; every?: number }) {
  const ticks = axis(Math.max(0, ...data.flatMap(d => [d.a, d.b]))), top = ticks[ticks.length - 1], h = (v: number) => ({ '--h': `${(Math.max(0, v) / top) * 100}%` }) as CSSProperties;
  return <div className="oc">
    <ul className="oc-legend"><li><i className="s1" />{a}</li><li><i className="s2" />{b}</li></ul>
    <div className="oc-plot"><Grid ticks={ticks} f={f} />
      <div className="oc-cols">{data.map((d, i) => <div key={d.key} className="oc-col" tabIndex={0} role="img" aria-label={`${d.label}: ${a} ${full(d.a, f)}, ${b} ${full(d.b, f)}`} style={{ '--i': i } as CSSProperties}>
        <span className="oc-bars"><i className="s1" style={h(d.a)} /><i className="s2" style={h(d.b)} /></span>
        <small aria-hidden="true">{(data.length - 1 - i) % every === 0 ? d.label : ''}</small>
        <span className="oc-tip" aria-hidden="true"><strong>{d.label}</strong><span><i className="s1" />{a}<b>{full(d.a, f)}</b></span><span><i className="s2" />{b}<b>{full(d.b, f)}</b></span></span></div>)}</div></div>
    <Table head={[f.currency ? 'Month' : 'Day', a, b]} rows={data.map(d => [d.label, full(d.a, f), full(d.b, f)])} />
  </div>;
}

/** One line over time with a soft fill under it. */
export function LevelLine({ data, name, format: f }: { data: { key: string; label: string; value: number }[]; name: string; format: Fmt }) {
  const ticks = axis(Math.max(0, ...data.map(d => d.value))), top = ticks[ticks.length - 1], n = data.length, y = (v: number) => 100 - (Math.max(0, v) / top) * 100, x = (i: number) => ((i + 0.5) / n) * 100;
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)} ${y(d.value).toFixed(2)}`).join(' ');
  return <div className="oc"><div className="oc-plot"><Grid ticks={ticks} f={f} />
    <svg className="oc-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path className="fill" d={`${line} L${x(n - 1)} 100 L${x(0)} 100 Z`} /><path className="stroke" d={line} pathLength={1} /></svg>
    <div className="oc-cols tight">{data.map((d, i) => <div key={d.key} className="oc-col" tabIndex={0} role="img" aria-label={`${d.label}: ${full(d.value, f)}`}><span className="oc-bars"><em style={{ bottom: `${100 - y(d.value)}%` }} /></span><small aria-hidden="true">{(n - 1 - i) % 7 === 0 ? d.label : ''}</small><span className="oc-tip" aria-hidden="true"><strong>{d.label}</strong><span>{name}<b>{full(d.value, f)}</b></span></span></div>)}</div></div>
    <Table head={['Day', name]} rows={data.map(d => [d.label, full(d.value, f)])} /></div>;
}

/** One bar cut into parts of a whole, light to dark as it gets later, with each part named underneath. */
export function AgeBar({ parts, currency }: { parts: { label: string; amount: number; bills: number }[]; currency: string }) {
  const sum = parts.reduce((s, p) => s + p.amount, 0);
  return <div className="oc-age">{sum > 0 && <div className="oc-ageb" role="img" aria-label={parts.map(p => `${p.label} ${money(p.amount, currency)}`).join(', ')}>{parts.map((p, i) => p.amount > 0 && <i key={p.label} className={`g${i}`} style={{ flexGrow: p.amount }} title={`${p.label}: ${money(p.amount, currency)}`} />)}</div>}
    <ul>{parts.map((p, i) => <li key={p.label}><i className={`g${i}`} /><span>{p.label}<small className="muted">{p.bills} {p.bills === 1 ? 'bill' : 'bills'}</small></span><b className="num">{money(p.amount, currency)}</b></li>)}</ul></div>;
}

/** A ranked list where a thin bar behind each row shows its share of the biggest. */
export function RankList({ rows, empty }: { rows: { key: string; name: ReactNode; note?: ReactNode; value: number; text: string }[]; empty: string }) {
  const top = Math.max(...rows.map(r => r.value), 0) || 1;
  return rows.length === 0 ? <p className="muted">{empty}</p> : <ol className="oc-rank">{rows.map(r => <li key={r.key}><div><strong>{r.name}</strong><b className="num">{r.text}</b></div><span className="track"><i style={{ '--w': `${(r.value / top) * 100}%` } as CSSProperties} /></span>{r.note && <small className="muted">{r.note}</small>}</li>)}</ol>;
}
/** "12% more than ..." with an arrow; nothing when there was nothing before to compare with. */
export const Delta = ({ value, than }: { value: number | null; than: string }) => value == null ? <>{than.startsWith('vs') ? 'Nothing to compare yet' : ''}</> : <><span className={value < 0 ? 'delta down' : 'delta'}>{value > 0 ? '▲' : value < 0 ? '▼' : ''} {Math.abs(value)}%</span> {than}</>;
