'use client';
import { useState } from 'react';
import { Icon, type IconName } from '../ui/Icon';

export type HistoryKind = 'created' | 'updated' | 'stage_changed' | 'assigned' | 'task_created' | 'task_completed' | 'note' | 'call' | 'appointment';
/** `day` and `time` are already in the business's time zone. */
export type HistoryItem = { id: string; kind: string; text: string; who: string; day: string; time: string };
const ICONS: Record<string, IconName> = { created: 'plus', updated: 'pencil', stage_changed: 'next', assigned: 'team', task_created: 'check', task_completed: 'tick', note: 'message', call: 'phone', appointment: 'calendar' };
const FILTERS: readonly [string, string, readonly string[]][] = [['all', 'Everything', []], ['stage', 'Stage', ['stage_changed', 'created']], ['details', 'Details and owner', ['updated', 'assigned']], ['tasks', 'To-dos', ['task_created', 'task_completed']], ['notes', 'Notes', ['note']], ['calls', 'Calls', ['call']], ['appointments', 'Appointments', ['appointment']]];
const TALKS = ['call', 'appointment'];

/** Everything that happened to a lead, newest first, by day. Interactions keeps only the times someone spoke with or met the person. */
export function LeadHistory({ items }: { items: HistoryItem[] }) {
  const [tab, setTab] = useState<'history' | 'talks'>('history'); const [filter, setFilter] = useState('all');
  const kinds = FILTERS.find(([k]) => k === filter)![2], shown = items.filter(i => tab === 'talks' ? TALKS.includes(i.kind) : !kinds.length || kinds.includes(i.kind));
  const days = [...new Set(shown.map(i => i.day))];
  return <section className="card lh"><h2 className="sr-only">Timeline</h2>
    <div className="lh-bar"><div className="seg" role="group" aria-label="What to show"><button type="button" aria-pressed={tab === 'history'} onClick={() => setTab('history')}>History</button><button type="button" aria-pressed={tab === 'talks'} onClick={() => setTab('talks')}>Interactions</button></div>
      {tab === 'history' && <label className="lh-filter"><Icon name="filter" size={15} /><span className="sr-only">Show only</span><select className="input" value={filter} onChange={e => setFilter(e.target.value)}>{FILTERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}</div>
    {shown.length === 0 ? <p className="muted">{tab === 'talks' ? 'No calls or appointments yet.' : 'Nothing like that yet.'}</p>
      : days.map(d => <div key={d} className="lh-day"><h3>{d}</h3><ol>{shown.filter(i => i.day === d).map(i => <li key={i.id}><time>{i.time}</time><span className="feed-ic"><Icon name={ICONS[i.kind] ?? 'message'} size={15} /></span><div><p>{i.text}</p><small className="muted">{i.who}</small></div></li>)}</ol></div>)}
  </section>;
}
