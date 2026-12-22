'use client';
// Blueprint builder: the stages from top to bottom, and under each one the places a record can go next. Press a place to choose its rules.
// Data, validation and actions are the same as before: a BlueprintDefinition checked by validateBlueprint here, on the server and in the database.
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { BlueprintDefinition, BlueprintRole, BlueprintSla, BlueprintTransition } from '../../lib/blueprints/types';
import { simulateTransition, validateBlueprint } from '../../lib/blueprints/validate';
import { publishBlueprintAction, saveBlueprintAction, toggleBlueprintAction } from '../../app/(app)/builder/blueprints/actions';
import { Dialog } from '../ui/Dialog';
import { Icon, type Tone } from '../ui/Icon';
import { Menu } from '../ui/Menu';
import { BlueprintCanvas } from './BlueprintCanvas';

const ALL_ROLES: BlueprintRole[] = ['owner', 'admin', 'manager', 'employee'];
const TONES: Tone[] = ['blue', 'sky', 'cyan', 'navy', 'steel', 'aqua'];
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** The checker speaks about states and transitions; people see stages and moves. */
const plain = (s: string) => s.replace(/\btransition/g, 'move').replace(/\bTransition/g, 'Move').replace(/\bstate/g, 'stage').replace(/\bMandatory field/g, 'Required field').replace(/\bSLA\b/g, 'Time limit');
const hoursText = (h: number) => (h % 24 === 0 ? `${h / 24} day${h === 24 ? '' : 's'}` : `${h} hour${h === 1 ? '' : 's'}`);
const defaultName = (to: string) => `Move to ${to}`;
const ruleCount = (t: BlueprintTransition) => [t.before?.only_owner, t.before?.roles && t.before.roles.length < ALL_ROLES.length, t.during?.require_note, t.during?.mandatory_fields?.length, t.during?.checklist?.length, t.after?.create_task, t.after?.notify].filter(Boolean).length;

export function BlueprintStudio({ initialId, initialName, initialModuleKey, initialStageField, initialEnabled, publishedVersion, initialDefinition, availableFields }: {
  initialId: string | null; initialName: string; initialModuleKey: string; initialStageField: string; initialEnabled: boolean; publishedVersion: number | null; initialDefinition: BlueprintDefinition; availableFields: { key: string; label: string }[];
}) {
  const router = useRouter();
  const [bpId, setBpId] = useState(initialId), [name, setName] = useState(initialName), [enabled, setEnabled] = useState(initialEnabled), [published, setPublished] = useState(!!publishedVersion);
  const [def, setDef] = useState<BlueprintDefinition>(initialDefinition);
  const [saved, setSaved] = useState(() => JSON.stringify([initialName, initialDefinition]));
  const [openMove, setOpenMove] = useState<string | null>(null), [openStage, setOpenStage] = useState<string | null>(null);
  // the map on a computer, stage cards on a phone (a wide drawing is hard to use there); anyone can switch
  const [view, setView] = useState<'map' | 'cards'>('map'); useEffect(() => { if (matchMedia('(max-width: 860px)').matches) setView('cards'); }, []);
  const [newStage, setNewStage] = useState(''), [newCheck, setNewCheck] = useState('');
  const [panel, setPanel] = useState<'try' | 'ai' | null>(null), [askOn, setAskOn] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [pending, start] = useTransition();
  const focusNext = useRef<string | null>(null);
  useEffect(() => { const t = focusNext.current; if (!t) return; focusNext.current = null; const el = document.getElementById(t); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'nearest' }); });

  const check = validateBlueprint(def), dirty = !bpId || JSON.stringify([name, def]) !== saved;
  const common = def.transitions.filter(t => t.common);

  // ----- editing -----
  const patch = (id: string, p: Partial<BlueprintTransition>) => setDef(d => ({ ...d, transitions: d.transitions.map(t => (t.id === id ? { ...t, ...p } : t)) }));
  const addMove = (from: string | undefined, to: string) => {
    const id = `tr_${Date.now().toString(36)}`;
    setDef(d => ({ ...d, transitions: [...d.transitions, { id, name: defaultName(to), from, to, common: !from, before: { roles: [...ALL_ROLES] }, during: {}, after: {} }] }));
    setOpenMove(id); setNewCheck(''); focusNext.current = `move-${id}`;
  };
  const removeMove = (id: string) => { setDef(d => ({ ...d, transitions: d.transitions.filter(t => t.id !== id) })); setOpenMove(null); };
  const addStage = () => { const s = newStage.trim(); if (!s) return; if (def.states.some(x => x.toLowerCase() === s.toLowerCase())) { setMsg({ ok: false, text: `There is already a stage called ${s}.` }); return; } setDef(d => ({ ...d, states: [...d.states, s] })); setNewStage(''); setMsg(undefined); };
  const removeStage = (s: string) => { setDef(d => ({ states: d.states.filter(x => x !== s), transitions: d.transitions.filter(t => t.to !== s && (t.common || t.from !== s)), slas: d.slas?.filter(x => x.state !== s) })); setOpenStage(null); setOpenMove(null); };
  const setLimit = (state: string, l: Omit<BlueprintSla, 'state'> | null) => setDef(d => { const cur = d.slas ?? []; const at = cur.findIndex(x => x.state === state);
    return { ...d, slas: !l ? cur.filter(x => x.state !== state) : at < 0 ? [...cur, { state, ...l }] : cur.map((x, i) => (i === at ? { ...x, ...l } : x)) }; });

  // ----- saving -----
  const persist = async (): Promise<string | null> => { const r = await saveBlueprintAction({ blueprintId: bpId, name, moduleKey: initialModuleKey, stageField: initialStageField, definition: def }); if (!r.ok) { setMsg({ ok: false, text: plain(r.error) }); return null; } setBpId(r.id); setSaved(JSON.stringify([name, def])); return r.id; };
  const save = () => start(async () => { const id = await persist(); if (!id) return; setMsg({ ok: true, text: enabled ? 'Saved. Press Update to use it.' : 'Saved. It is not on yet.' }); if (!initialId) router.replace(`/builder/blueprints/${id}`); });
  const publish = () => start(async () => {
    const id = await persist(); if (!id) return; const r = await publishBlueprintAction(id, true); if (!r.ok) { setMsg({ ok: false, text: plain(r.error) }); return; }
    setEnabled(true); setPublished(true); setAskOn(false); setMsg({ ok: true, text: 'It is on. Your team follows these steps from now on.' }); if (!initialId) router.replace(`/builder/blueprints/${id}`);
  });
  const toggle = () => start(async () => { const r = await toggleBlueprintAction(bpId!, !enabled); if (!r.ok) { setMsg({ ok: false, text: plain(r.error) }); return; } setEnabled(!enabled); setMsg({ ok: true, text: enabled ? 'Paused. Leads can move freely.' : 'It is on.' }); });

  // ----- one move and its rules -----
  const chip = (t: BlueprintTransition) => { const n = ruleCount(t); return <button key={t.id} id={`move-${t.id}`} type="button" className="move" aria-expanded={openMove === t.id} aria-controls={openMove === t.id ? `rules-${t.id}` : undefined} onClick={() => { setOpenMove(o => (o === t.id ? null : t.id)); setNewCheck(''); }}><Icon name="next" size={16} />{t.to}{n > 0 && <small>{n} rule{n === 1 ? '' : 's'}</small>}</button>; };
  const addChip = (from: string | undefined) => { const has = def.transitions.filter(t => (from ? !t.common && t.from === from : t.common)).map(t => t.to), left = def.states.filter(s => s !== from && !has.includes(s));
    return left.length > 0 && <Menu align="left" label={from ? `Add a place to go after ${from}` : 'Add a place to go from any stage'} buttonClass="btn quiet" summary={<><Icon name="plus" size={16} />Add</>}>{left.map(s => <button key={s} type="button" data-close onClick={() => addMove(from, s)}>{s}</button>)}</Menu>; };
  const rules = (t: BlueprintTransition) => { const list = t.during?.checklist ?? [], roles = t.before?.roles ?? ALL_ROLES, need = t.during?.mandatory_fields ?? [];
    const during = (p: object) => patch(t.id, { during: { ...t.during, ...p } }), after = (p: object) => patch(t.id, { after: { ...t.after, ...p } });
    const addItem = () => { const x = newCheck.trim(); if (x && !list.includes(x)) during({ checklist: [...list, x] }); setNewCheck(''); };
    return <section className="rules" id={`rules-${t.id}`} aria-label={`Rules for moving to ${t.to}`}>
      <div className="ed-head"><h2>{t.common ? 'Any stage' : t.from} to {t.to}</h2><button type="button" className="btn quiet icon-only" aria-label="Close rules" onClick={() => { setOpenMove(null); focusNext.current = `move-${t.id}`; }}><Icon name="close" /></button></div>
      <div className="form-grid"><div className="field"><label htmlFor="tr-name">What should the button say?</label><input id="tr-name" className="input" maxLength={60} value={t.name} onChange={e => patch(t.id, { name: e.target.value })} /></div>
        <div className="field"><label htmlFor="tr-to">Where does it go?</label><select id="tr-to" className="input" value={t.to} onChange={e => patch(t.id, { to: e.target.value, ...(t.name === defaultName(t.to) ? { name: defaultName(e.target.value) } : {}) })}>{def.states.filter(s => s !== t.from).map(s => <option key={s}>{s}</option>)}</select></div></div>
      <fieldset><legend>Who can do this?</legend><div className="ticks">{ALL_ROLES.map(r => <label key={r} className="tick"><input type="checkbox" checked={roles.includes(r)} onChange={e => patch(t.id, { before: { ...t.before, roles: e.target.checked ? [...roles, r] : roles.filter(x => x !== r) } })} />{cap(r)}s</label>)}</div>
        <label className="tick"><input type="checkbox" checked={!!t.before?.only_owner} onChange={e => patch(t.id, { before: { ...t.before, only_owner: e.target.checked } })} />Only the person looking after the lead</label></fieldset>
      <fieldset><legend>What must they do first?</legend>
        <div className="ticks"><label className="tick"><input type="checkbox" checked={!!t.during?.require_note} onChange={e => during({ require_note: e.target.checked })} />Write a note</label>
          {availableFields.map(f => <label key={f.key} className="tick"><input type="checkbox" checked={need.includes(f.key)} onChange={e => during({ mandatory_fields: e.target.checked ? [...need, f.key] : need.filter(x => x !== f.key) })} />Fill in {f.label.toLowerCase()}</label>)}</div>
        {list.length > 0 && <ul className="plain">{list.map(x => <li key={x} className="row"><Icon name="check" /><span className="grow">{x}</span><button type="button" className="btn quiet icon-only" aria-label={`Remove ${x}`} onClick={() => during({ checklist: list.filter(y => y !== x) })}><Icon name="close" size={16} /></button></li>)}</ul>}
        <form className="inline" onSubmit={e => { e.preventDefault(); addItem(); }}><div className="field"><label htmlFor="tr-check">Something to tick off (optional)</label><input id="tr-check" className="input" placeholder="Checked the budget" value={newCheck} onChange={e => setNewCheck(e.target.value)} /></div><button className="btn" disabled={!newCheck.trim()}>Add</button></form>
        <div className="field"><label htmlFor="tr-msg">A tip to show them (optional)</label><input id="tr-msg" className="input" value={t.during?.message ?? ''} onChange={e => during({ message: e.target.value })} /></div></fieldset>
      <fieldset><legend>What happens next?</legend><div className="form-grid">
        <div className="field"><label htmlFor="tr-task">Add a to-do (optional)</label><input id="tr-task" className="input" placeholder="Call them back" value={t.after?.create_task?.title ?? ''} onChange={e => after({ create_task: e.target.value ? { title: e.target.value, due_in_days: t.after?.create_task?.due_in_days ?? 1 } : undefined })} /></div>
        {t.after?.create_task && <div className="field"><label htmlFor="tr-due">In how many days?</label><input id="tr-due" className="input" type="number" min={0} max={365} value={t.after.create_task.due_in_days} onChange={e => after({ create_task: { title: t.after!.create_task!.title, due_in_days: Number(e.target.value) || 0 } })} /></div>}
        <div className="field"><label htmlFor="tr-notify">Tell the team (optional)</label><input id="tr-notify" className="input" placeholder="We won one" value={t.after?.notify?.title ?? ''} onChange={e => after({ notify: e.target.value ? { title: e.target.value, body: t.after?.notify?.body ?? '' } : undefined })} /></div></div></fieldset>
      <div className="step-foot"><button type="button" className="btn primary" onClick={() => { setOpenMove(null); focusNext.current = `move-${t.id}`; }}>Done</button><button type="button" className="btn quiet danger end" onClick={() => removeMove(t.id)}>Remove this move</button></div>
    </section>; };

  const stageBody = (s: string, i: number) => { const limit = def.slas?.find(x => x.state === s); return <div className="step-body">
        <label className="tick"><input type="checkbox" checked={!!limit} onChange={e => setLimit(s, e.target.checked ? { hours: 24, escalate_role: 'manager' } : null)} />Tell someone if a lead waits here too long</label>
        {limit && <div className="form-grid"><div className="field"><label htmlFor="sl-h">After how many hours?</label><input id="sl-h" className="input" type="number" min={1} max={720} value={limit.hours || ''} onChange={e => setLimit(s, { ...limit, hours: Number(e.target.value) })} /></div>
          <div className="field"><label htmlFor="sl-r">Who should know?</label><select id="sl-r" className="input" value={limit.escalate_role ?? 'manager'} onChange={e => setLimit(s, { ...limit, escalate_role: e.target.value as BlueprintSla['escalate_role'] })}><option value="manager">Managers</option><option value="admin">Admins</option><option value="owner">Owners</option></select></div></div>}
        <div className="step-foot"><button type="button" className="btn primary" onClick={() => { setOpenStage(null); focusNext.current = `stage-${i}`; }}>Done</button><button type="button" className="btn quiet danger end" disabled={def.states.length <= 2} onClick={() => removeStage(s)}>Remove this stage</button></div></div>; };

  const stage = (s: string, i: number) => { const limit = def.slas?.find(x => x.state === s), moves = def.transitions.filter(t => !t.common && t.from === s), open = moves.find(t => t.id === openMove), isOpen = openStage === s;
    return <li key={s}><section className={`step${isOpen || open ? ' open' : ''}`} aria-label={`Stage ${i + 1}: ${s}`}>
      <div className="step-top"><button type="button" id={`stage-${i}`} className="step-open" aria-expanded={isOpen} onClick={() => setOpenStage(isOpen ? null : s)}>
        <span className={`tile lg t-${TONES[i % TONES.length]}`} style={{ fontSize: 24 }} aria-hidden="true">{i + 1}</span>
        <span className="step-text"><span className="step-title">{s}</span>{limit && <span className="step-sub">Tell {limit.escalate_role ?? 'manager'}s if it waits here for {hoursText(limit.hours)}</span>}</span>
        <span className="step-edit">{isOpen ? 'Close' : 'Change'}</span></button></div>
      {isOpen && stageBody(s, i)}
      <div className="moves"><span className="step-kind">{moves.length ? 'Can go to' : 'Nothing comes after this'}</span>{moves.map(chip)}{addChip(s)}</div>
      {open && rules(open)}
    </section><div className="join line" aria-hidden="true" /></li>; };

  const openCommon = common.find(t => t.id === openMove);
  const addStageForm = <form className="pick" style={{ margin: 0 }} onSubmit={e => { e.preventDefault(); addStage(); }}><div className="inline"><div className="field"><label htmlFor="new-stage">Add another stage</label><input id="new-stage" className="input" placeholder="Stage name" value={newStage} maxLength={60} onChange={e => setNewStage(e.target.value)} /></div><button className="btn" disabled={!newStage.trim() || def.states.length >= 20}><Icon name="plus" />Add stage</button></div></form>;
  // ----- the map with one settings panel beside it -----
  const picked = def.transitions.find(t => t.id === openMove), at = openStage ? def.states.indexOf(openStage) : -1;
  const mapView = <div className="bm">
    <section className="bm-map" aria-label="Map"><BlueprintCanvas definition={def} moveId={openMove} stage={openStage} ruleCount={ruleCount} onMove={id => { setOpenStage(null); setNewCheck(''); setOpenMove(id); }} onStage={x => { setOpenMove(null); setOpenStage(o => (o === x ? null : x)); }} />
      <div className="bm-any"><span className="step-kind">From any stage</span>{common.map(chip)}{addChip(undefined)}</div></section>
    <aside className="bm-side" aria-label="Settings">{picked ? rules(picked) : openStage && at >= 0 ? <div className="stack"><div className="ed-head"><h2>{openStage}</h2><button type="button" className="btn quiet icon-only" aria-label="Close stage" onClick={() => { setOpenStage(null); focusNext.current = `stage-${at}`; }}><Icon name="close" /></button></div>
      <div className="bm-next"><span className="step-kind">Can go to</span>{def.transitions.filter(t => !t.common && t.from === openStage).map(t => <button key={t.id} type="button" className="move" onClick={() => { setOpenStage(null); setOpenMove(t.id); }}><Icon name="next" size={16} />{t.to}</button>)}{addChip(openStage)}</div>
      {stageBody(openStage, at)}</div>
      : <div className="stack"><h2>How to use the map</h2><p className="muted">Press a stage to set a time limit or add a step after it. Press the name on a line to choose its rules.</p>{addStageForm}</div>}</aside>
  </div>;
  return <div className={`ed${panel ? ' open' : ''}${view === 'map' ? ' wide' : ''}`}>
    <div className="ed-main">
      <div className="ed-bar"><label htmlFor="bp-name" className="sr-only">Blueprint name</label><input id="bp-name" className="input title-input" value={name} onChange={e => setName(e.target.value)} />
        <span className={`badge ${dirty && bpId ? 'warn' : enabled ? 'ok' : published ? 'warn' : ''}`} role="status">{dirty && bpId ? 'Not saved yet' : enabled ? 'On' : published ? 'Paused' : 'Off'}</span></div>
      <div className="ed-bar" role="toolbar" aria-label="Blueprint toolbar">
        <button type="button" className="btn" aria-pressed={panel === 'try'} onClick={() => setPanel(p => (p === 'try' ? null : 'try'))}>Try it</button>
        <button type="button" className="btn" aria-pressed={panel === 'ai'} onClick={() => setPanel(p => (p === 'ai' ? null : 'ai'))}>Ask AI</button>
        <span className="seg" role="group" aria-label="How to show it"><button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>Map</button><button type="button" aria-pressed={view === 'cards'} onClick={() => setView('cards')}>Cards</button></span>
        <span className="end row">{bpId && published && <button type="button" className="btn quiet" disabled={pending} onClick={toggle}>{enabled ? 'Pause it' : 'Start it again'}</button>}
          <button type="button" className="btn" disabled={pending || !check.ok || !dirty} onClick={save}>Save</button>
          <button type="button" className="btn primary" disabled={pending || !check.ok} onClick={() => setAskOn(true)}>{enabled ? 'Update' : 'Turn on'}</button></span></div>
      {!check.ok && <section className="fix" role="alert"><strong>Fix this first</strong><ul>{check.errors.map(e => <li key={e}><span>{plain(e)}</span></li>)}</ul></section>}

      {view === 'map' ? mapView : <><p className="say">Each card is a stage. Under it you see where a lead can go next. Press a place to choose its rules.</p>
      <ol className="flow" aria-label="Stages">{def.states.map(stage)}</ol>
      {addStageForm}
      <section className={`step${openCommon ? ' open' : ''}`} aria-label="From any stage"><div className="step-top"><div className="step-open"><span className="tile lg plain" aria-hidden="true"><Icon name="overview" size={26} /></span><span className="step-text"><span className="step-title">From any stage</span><span className="step-sub">These buttons always show, wherever the lead is</span></span></div></div>
        <div className="moves">{common.map(chip)}{addChip(undefined)}</div>{openCommon && rules(openCommon)}</section></>}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`toast${msg.ok ? '' : ' err'}`}>{msg.text}<button type="button" className="btn quiet icon-only sm end" aria-label="Dismiss message" onClick={() => setMsg(undefined)}><Icon name="close" size={16} /></button></p>}
    </div>
    {panel && <aside className="ed-side" aria-label={panel === 'try' ? 'Try it' : 'Ask AI'}>
      <div className="ed-head"><h2>{panel === 'try' ? 'Try it' : 'Ask AI'}</h2><button type="button" className="btn quiet icon-only" aria-label="Close" onClick={() => setPanel(null)}><Icon name="close" /></button></div>
      {panel === 'try' ? <TryMove def={def} fields={availableFields} picked={openMove} /> : <AskAi def={def} moduleKey={initialModuleKey} fields={availableFields} onChange={(d, n) => { setDef(d); if (n && !bpId) setName(n); setOpenMove(null); setOpenStage(null); }} />}
    </aside>}
    <Dialog open={askOn} onClose={() => setAskOn(false)} label={enabled ? 'Update this blueprint' : 'Turn this on'}>
      <h2>{enabled ? 'Use these changes?' : 'Turn this on?'}</h2><p>Your team will only be able to move leads the way these cards show.</p>
      {askOn && msg && !msg.ok && <p className="err" role="alert">{msg.text}</p>}
      <div className="row"><button type="button" className="btn primary big" disabled={pending} onClick={publish}>{pending ? 'One moment…' : enabled ? 'Yes, update it' : 'Yes, turn it on'}</button><button type="button" className="btn big" onClick={() => setAskOn(false)}>Not now</button></div>
    </Dialog>
  </div>;
}

/** Pretend to make a move and see whether it is allowed. Runs the pure checker; no record changes. */
function TryMove({ def, fields, picked }: { def: BlueprintDefinition; fields: { key: string; label: string }[]; picked: string | null }) {
  const [id, setId] = useState(picked ?? def.transitions[0]?.id ?? ''), [role, setRole] = useState<BlueprintRole>('employee'), [mine, setMine] = useState(true), [note, setNote] = useState('');
  const [vals, setVals] = useState<Record<string, string>>({}), [ticked, setTicked] = useState<string[]>([]), [anyFrom, setAnyFrom] = useState(def.states[0] ?? '');
  const t = def.transitions.find(x => x.id === id) ?? def.transitions[0]; if (!t) return <p className="muted">Add a place to go first.</p>;
  const from = t.common ? anyFrom : t.from!, r = simulateTransition(def, { currentState: from, transitionId: t.id, role, isOwner: mine, fields: vals, note, checkedItems: ticked });
  return <><p className="notice good"><strong>Just pretend.</strong>No leads are changed.</p>
    <div className="field"><label htmlFor="sim-tr">Which move?</label><select id="sim-tr" className="input" value={t.id} onChange={e => setId(e.target.value)}>{def.transitions.map(x => <option key={x.id} value={x.id}>{x.common ? 'Any stage' : x.from} to {x.to}</option>)}</select></div>
    {t.common && <div className="field"><label htmlFor="sim-st">Where is the lead now?</label><select id="sim-st" className="input" value={anyFrom} onChange={e => setAnyFrom(e.target.value)}>{def.states.map(s => <option key={s}>{s}</option>)}</select></div>}
    <div className="field"><label htmlFor="sim-role">Who is doing it?</label><select id="sim-role" className="input" value={role} onChange={e => setRole(e.target.value as BlueprintRole)}>{ALL_ROLES.map(x => <option key={x} value={x}>{cap(x)}</option>)}</select></div>
    <label className="tick"><input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)} />They look after this lead</label>
    {(t.during?.mandatory_fields ?? []).map(f => <div className="field" key={f}><label htmlFor={`sim-${f}`}>{fields.find(x => x.key === f)?.label ?? f}</label><input id={`sim-${f}`} className="input" value={vals[f] ?? ''} onChange={e => setVals(x => ({ ...x, [f]: e.target.value }))} /></div>)}
    {t.during?.require_note && <div className="field"><label htmlFor="sim-note">Note</label><input id="sim-note" className="input" value={note} onChange={e => setNote(e.target.value)} /></div>}
    {(t.during?.checklist ?? []).map(x => <label key={x} className="tick"><input type="checkbox" checked={ticked.includes(x)} onChange={e => setTicked(c => (e.target.checked ? [...c, x] : c.filter(y => y !== x)))} />{x}</label>)}
    <div className={`notice ${r.ok ? 'good' : 'bad'}`} role="status"><strong>{r.ok ? `Yes. The lead moves to ${r.nextState}.` : 'Not yet'}</strong>{r.reasons.length > 0 && <ul>{r.reasons.map(x => <li key={x}>{plain(x)}</li>)}</ul>}{r.ok && r.afterSummary.length > 0 && <ul>{r.afterSummary.map(x => <li key={x}>{plain(x)}</li>)}</ul>}</div></>;
}

/** Describe a change in words. The answer replaces the cards on screen; nothing is saved until the person saves. */
function AskAi({ def, moduleKey, fields, onChange }: { def: BlueprintDefinition; moduleKey: string; fields: { key: string; label: string }[]; onChange: (d: BlueprintDefinition, name?: string) => void }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [talk, setTalk] = useState<{ me: boolean; text: string }[]>([]);
  async function send() {
    const prompt = text.trim(); if (!prompt || busy) return; setBusy(true); setText(''); setTalk(t => [...t, { me: true, text: prompt }]);
    let reply: string;
    try {
      const res = await fetch('/api/blueprints/ai-draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, moduleKey, states: def.states, fields, currentDefinition: def }) });
      const j = await res.json().catch(() => ({ error: `The server answered with error ${res.status}.` })) as { definition?: BlueprintDefinition; name?: string; reply?: string; error?: string };
      if (res.ok && j.definition) { onChange(j.definition, j.name); reply = j.reply || 'Done. Check the cards.'; } else reply = j.error || 'That did not work. Try saying it another way.';
    } catch { reply = 'The assistant could not be reached. Try again in a moment.'; }
    setTalk(t => [...t, { me: false, text: reply }]); setBusy(false);
  }
  return <><p className="muted">Say what you want to change. Nothing is saved until you press Save.</p>
    {talk.length > 0 && <div className="stack" style={{ gap: 12 }} aria-live="polite">{talk.map((m, i) => <div key={i} className={`ai-msg${m.me ? ' user' : ''}`}><div className="ai-bubble">{m.text}</div></div>)}</div>}
    <div className="field"><label htmlFor="bp-ai">What should change?</label><textarea id="bp-ai" className="input" rows={4} value={text} placeholder="Only managers can move a lead to Won" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send(); }} /></div>
    <button type="button" className="btn primary" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Working…' : 'Change it for me'}</button></>;
}
