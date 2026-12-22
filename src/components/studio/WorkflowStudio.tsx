'use client';
// Automation builder: a plain list of steps, read from top to bottom. "When this happens" comes first, then what Optezen should do.
// It edits a graph that compiles to the SAME AutomationDefinition the AI produces; it is saved with saveVisualAction (validated again on the server and in the
// database) and published through automation_publish like any other automation. This file is layout and interaction only: every rule lives in lib/builder/workflowGraph.ts.
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { TRIGGERS, scopeOf, type Action, type ActionType, type AutomationDefinition } from '../../lib/automation/types';
import { actionsFor, addNode, blankAction, chainOf, connect, definitionToGraph, graphToDefinition, moveInChain, nextId, relayout, removeNode, updateNode, type Graph, type GraphNode, type Layout, type WaitAction } from '../../lib/builder/workflowGraph';
import { describeStep, issueMap, problemsOf, summarize } from '../../lib/builder/workflowText';
import { commit, history, redo, undo, type History } from '../../lib/builder/history';
import { PreviewPanel } from './PreviewPanel';
import { AiDraftPanel } from './AiDraftPanel';
import { Dialog } from '../ui/Dialog';
import { Menu } from '../ui/Menu';
import { Tile, type IconName, type Tone } from '../ui/Icon';
import { ActionFields, ConditionsEditor, fieldOptionsFor, type MemberOption, type ModuleOption } from '../automation/fields';
import { discardAutomationDraftAction, setEnabledAction } from '../../app/(app)/automations/actions';
import { deleteWipAction, publishVisualAction, saveVisualAction, saveWipAction, type VisualResult } from '../../app/(app)/automations/visual-actions';
import { Icon } from '../ui/Icon';

type Panel = 'try' | 'ai' | null;
const START: AutomationDefinition = { trigger: { event: 'lead.created' }, actions: [{ type: 'assign_round_robin' }, { type: 'create_task', title: 'Call {{lead.full_name}}', due_in_days: 1, owner: 'lead_assignee' }] };
const NEW_NAME = 'New lead follow-up';

/** What each kind of step is called, in everyday words, with its picture and colour. */
const LOOK: Record<ActionType | 'condition' | 'trigger', { title: string; help: string; icon: IconName; tone: Tone }> = {
  trigger: { title: 'When this happens', help: '', icon: 'bolt', tone: 'blue' },
  condition: { title: 'Only if…', help: 'Carry on only when something is true', icon: 'filter', tone: 'steel' },
  assign_round_robin: { title: 'Share leads fairly', help: 'Give the lead to the next person in turn', icon: 'team', tone: 'sky' },
  assign_lead: { title: 'Give the lead to one person', help: 'Always the same person', icon: 'lead', tone: 'sky' },
  create_task: { title: 'Add a to-do', help: 'Ask someone to do something', icon: 'check', tone: 'navy' },
  update_task_status: { title: 'Tick off the to-do', help: 'Mark it done, or open it again', icon: 'tick', tone: 'navy' },
  update_record: { title: 'Change some details', help: 'Fill in a field on the record', icon: 'form', tone: 'steel' },
  notify: { title: 'Tell someone', help: 'Send a note inside Optezen', icon: 'bell', tone: 'cyan' },
  wait: { title: 'Wait', help: 'Pause, then carry on', icon: 'clock', tone: 'aqua' },
  request_integration: { title: 'Send a message', help: 'WhatsApp, SMS, email or webhook', icon: 'message', tone: 'cyan' },
};
const AREAS: Record<string, string> = { lead: 'Leads', task: 'To-dos', record: 'Your own lists', appointment: 'Appointments', inventory: 'Stock', invoice: 'Invoices', payment: 'Payments' };
const lookOf = (n: GraphNode) => LOOK[n.kind === 'action' || n.kind === 'delay' ? n.action.type : n.kind];

export function WorkflowStudio({ id, name: initName, enabled, publishedVersion, draft, published, initial, token: initToken, modules, members, proposalId, banner, aiAvailable = false, wip = null }: {
  id: string | null; name: string; enabled: boolean; publishedVersion: number | null; draft: AutomationDefinition | null; published: AutomationDefinition | null; initial: AutomationDefinition | null; layout: Layout | null; token: string | null;
  modules: ModuleOption[]; members: MemberOption[]; proposalId: string | null; banner: string | null; aiAvailable?: boolean; wip?: { id: string; name: string; graph: Graph; pos: Layout['pos'] } | null;
}) {
  const router = useRouter();
  const [first] = useState<Graph>(() => wip?.graph ?? definitionToGraph(draft ?? published ?? initial ?? START, null).graph);
  const [h, setH] = useState<History<Graph>>(() => history(first));
  const [name, setName] = useState(wip?.name || initName || NEW_NAME);
  const [wfId, setWfId] = useState(id), [token, setToken] = useState(initToken), [wipId, setWipId] = useState<string | null>(wip?.id ?? null);
  const [hasDraft, setHasDraft] = useState(!!draft);
  const [openId, setOpenId] = useState<string | null>(null); // the step being edited
  const [addAt, setAddAt] = useState<string | null>(null); // the step after which the "add a step" choices are showing
  const [panel, setPanel] = useState<Panel>(null), [askOn, setAskOn] = useState(false), [askDiscard, setAskDiscard] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; conflict?: boolean }>();
  const [pending, startT] = useTransition();
  const graph = h.present;

  const compiled = useMemo(() => graphToDefinition(graph), [graph]);
  const who = (uid: string) => members.find(m => m.id === uid)?.email ?? uid.slice(0, 8);
  const trig = graph.nodes.find((n): n is Extract<GraphNode, { kind: 'trigger' }> => n.kind === 'trigger');
  const scope = trig ? scopeOf(trig.event) : 'none';
  const fieldOptions = useMemo(() => fieldOptionsFor(scope, trig?.object, modules), [scope, trig?.object, modules]);
  const label = useMemo(() => (path: string) => fieldOptions.find(([k]) => k === path)?.[1] ?? path.replace(/^[a-z]+\./, '').replace(/_/g, ' '), [fieldOptions]);
  const problems = useMemo(() => problemsOf(graph, label), [graph, label]);
  const issues = useMemo(() => issueMap(problems), [problems]);
  const canSave = compiled.ok && problems.length === 0;
  const { chain, rest } = useMemo(() => chainOf(graph), [graph]);
  const summary = summarize(graph, who, label);
  const snap = (n: string, g: Graph) => JSON.stringify([n, g]);
  const [saved, setSaved] = useState(() => (wip ? '' : snap(initName || NEW_NAME, first)));
  const dirty = !wfId || snap(name, graph) !== saved;

  // ----- editing -----
  const edit = (g: Graph, key: string | null = null) => { if (g !== graph) setH(c => commit(c, g, key)); };
  const setNode = (n: GraphNode) => edit(updateNode(graph, n), `edit:${n.id}`);
  const focusNext = useRef<string | null>(null);
  useEffect(() => { const t = focusNext.current; if (!t) return; focusNext.current = null; const el = document.getElementById(t); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'nearest' }); });
  const show = (nid: string) => { setOpenId(nid); setAddAt(null); focusNext.current = `step-${nid}`; };
  const blank = (kind: 'condition' | ActionType): GraphNode => { const nid = nextId(graph);
    return kind === 'condition' ? { id: nid, kind, op: 'and', conditions: fieldOptions[0] ? [{ field: fieldOptions[0][0], op: 'eq', value: '' }] : [] }
      : kind === 'wait' ? { id: nid, kind: 'delay', action: blankAction('wait') as WaitAction } : { id: nid, kind: 'action', action: blankAction(kind) as never }; };
  const add = (kind: 'condition' | ActionType, after: string) => {
    const cond = graph.nodes.find(x => x.kind === 'condition'); // "only if" always sits right under "when this happens"; nothing may come between them
    const n = blank(kind), g = addNode(graph, n, kind === 'condition' ? trig?.id : after === trig?.id && cond ? cond.id : after);
    if (g === graph) { setMsg({ ok: false, text: 'That step cannot go there.' }); return; }
    edit(g); show(n.id); setMsg(undefined);
  };
  const remove = (n: GraphNode) => { const i = chain.findIndex(x => x.id === n.id); edit(removeNode(graph, n.id)); setOpenId(null); focusNext.current = i > 0 ? `step-${chain[i - 1]!.id}` : null; };
  const keys = (e: React.KeyboardEvent) => { // undo and redo work anywhere except inside a text field, which has its own
    if (!(e.metaKey || e.ctrlKey) || (e.target as HTMLElement).closest('input,textarea,select')) return;
    const k = e.key.toLowerCase(); if (k === 'z') { e.preventDefault(); setH(c => (e.shiftKey ? redo(c) : undo(c))); } else if (k === 'y') { e.preventDefault(); setH(c => redo(c)); }
  };

  // ----- saving and turning on -----
  const fail = (r: Extract<VisualResult, { ok: false }>) => setMsg({ ok: false, text: r.error, conflict: r.conflict });
  const saveDraft = async (): Promise<string | null> => {
    if (!compiled.ok || !canSave) return null;
    const layout: Layout = { v: 1, order: compiled.order, pos: relayout(graph, {}) };
    const r = await saveVisualAction({ id: wfId, name, definition: compiled.definition, layout, token, basePublished: publishedVersion, proposalId });
    if (!r.ok) { fail(r); return null; }
    const saveId = r.id ?? wfId; setSaved(snap(name, graph)); setHasDraft(true); if (r.token) setToken(r.token); if (saveId) setWfId(saveId);
    if (wipId) { void deleteWipAction(wipId); setWipId(null); }
    return saveId;
  };
  const goTo = (to: string) => router.replace(`/automations/${to}${proposalId ? `?proposal=${proposalId}` : ''}`);
  const save = () => startT(async () => {
    if (canSave) { const isNew = !wfId, to = await saveDraft(); if (!to) return; setMsg({ ok: true, text: 'Saved. It is not running yet.' }); if (isNew) goTo(to); return; }
    const r = await saveWipAction({ id: wipId, workflowId: wfId, name, graph: { nodes: graph.nodes, edges: graph.edges, pos: relayout(graph, {}) } }); // not finished: kept privately, it cannot run
    if (r.ok) { setWipId(r.id); setMsg({ ok: true, text: 'Saved for later. Fix the red steps when you are ready to turn it on.' }); } else setMsg({ ok: false, text: r.error });
  });
  const publish = (on: boolean) => startT(async () => {
    const isNew = !wfId, to = dirty ? await saveDraft() : wfId; if (!to) return;
    const r = await publishVisualAction(to, on, proposalId); if (!r.ok) { fail(r); return; }
    setToken('none'); setHasDraft(false); setAskOn(false); setMsg({ ok: true, text: on ? 'It is on. Optezen will take it from here.' : 'Ready, and still off.' }); if (isNew) goTo(to); else router.refresh();
  });
  const run = (fn: () => Promise<VisualResult>, text: string, after?: () => void) => startT(async () => { const r = await fn(); if (!r.ok) { fail(r); return; } setMsg({ ok: true, text }); after?.(); router.refresh(); });

  const live = !!publishedVersion && enabled;
  const status: [string, string] = dirty && (wfId || h.past.length) ? ['Not saved yet', 'warn'] : live ? [hasDraft ? 'On, with changes waiting' : 'On', 'ok'] : publishedVersion ? ['Paused', 'warn'] : ['Off', ''];
  const upToDate = live && !dirty && !hasDraft;
  const choices: ('condition' | ActionType)[] = [...(graph.nodes.some(n => n.kind === 'condition') || !fieldOptions.length ? [] : ['condition' as const]), ...actionsFor(trig?.event ?? '')];

  const picker = (after: string) => <div className="pick" role="group" aria-label="Choose a step">
    <div className="ed-head"><h2>What should happen next?</h2><button type="button" className="btn quiet icon-only" aria-label="Close choices" onClick={() => { setAddAt(null); focusNext.current = `add-${after}`; }}><Icon name="close" /></button></div>
    <div className="pick-grid">{choices.map(k => { const l = LOOK[k]; return <button key={k} type="button" className="pick-item" onClick={() => add(k, after)}><Tile icon={l.icon} tone={l.tone} /><span><strong>{l.title}</strong><small>{l.help}</small></span></button>; })}</div>
  </div>;

  const body = (n: GraphNode) => <>
    {issues[n.id] && n.kind !== 'condition' && <p className="err" role="alert">{issues[n.id]}</p>}
    {n.kind === 'trigger' && <>
      <div className="field"><label htmlFor="p-trig">What starts it?</label><select id="p-trig" className="input" value={n.event} onChange={e => { const ev = e.target.value; setNode({ ...n, event: ev, object: scopeOf(ev) === 'record' ? (modules[0]?.key ?? undefined) : undefined }); }}>
        {Object.entries(AREAS).map(([k, l]) => <optgroup key={k} label={l}>{TRIGGERS.filter(t => t.scope === k).map(t => <option key={t.event} value={t.event}>{t.label}</option>)}</optgroup>)}</select></div>
      {scope === 'record' && <div className="field"><label htmlFor="p-mod">In which list?</label><select id="p-mod" className="input" value={n.object ?? ''} onChange={e => setNode({ ...n, object: e.target.value || undefined })}><option value="">Any list</option>{modules.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}</select></div>}
      {(() => { const t = TRIGGERS.find(x => x.event === n.event); return t && 'module' in t ? <p className="muted">This needs {t.module} to be switched on in Settings.</p> : null; })()}</>}
    {n.kind === 'condition' && <>
      <p>Carry on only if this is true. If not, nothing else happens.</p>
      <ConditionsEditor op={n.op} conditions={n.conditions} fieldOptions={fieldOptions} onChange={(op, conditions) => setNode({ ...n, op, conditions })}
        errors={Object.fromEntries(n.conditions.map((c, i) => [i, c.op !== 'empty' && c.op !== 'not_empty' && String(c.value ?? '').trim() === '' ? 'Type something here, or choose “is empty”.' : ''] as const).filter(([, m]) => m))} />
      {n.conditions.length === 0 && issues[n.id] && <p className="err" role="alert">{issues[n.id]}</p>}</>}
    {(n.kind === 'action' || n.kind === 'delay') && <ActionFields a={n.action as Action} onChange={a => setNode({ ...n, action: a } as GraphNode)} scope={scope} object={trig?.object} modules={modules} members={members} fieldOptions={fieldOptions} />}
  </>;

  const card = (n: GraphNode, i: number) => {
    const l = lookOf(n), d = describeStep(n, who, label), isOpen = openId === n.id, bad = issues[n.id];
    const title = n.kind === 'action' ? l.title : d.title, kind = n.kind === 'trigger' ? 'When this happens' : n.kind === 'condition' ? 'Only if' : i === firstDo ? 'Do this' : 'Then';
    const up = moveInChain(graph, n.id, -1), down = moveInChain(graph, n.id, 1);
    return <section className={`step${isOpen ? ' open' : ''}${bad ? ' bad' : ''}`} aria-label={`Step ${i + 1}`} data-step={n.id}>
      <div className="step-top"><button type="button" id={`step-${n.id}`} className="step-open" aria-expanded={isOpen} aria-controls={isOpen ? `body-${n.id}` : undefined} onClick={() => { setOpenId(isOpen ? null : n.id); setAddAt(null); }}>
        <Tile icon={l.icon} tone={l.tone} size="lg" />
        <span className="step-text"><span className="step-kind">{kind}</span><span className="step-title">{title}</span>{!isOpen && d.sub && n.kind !== 'trigger' && <span className="step-sub">{d.sub}</span>}{!isOpen && bad && <span className="step-bad">{bad}</span>}</span>
        <span className="step-edit">{isOpen ? 'Close' : 'Change'}</span></button></div>
      {isOpen && <div className="step-body" id={`body-${n.id}`}>{body(n)}
        <div className="step-foot"><button type="button" className="btn primary" onClick={() => { setOpenId(null); focusNext.current = `step-${n.id}`; }}>Done</button>
          {(n.kind === 'action' || n.kind === 'delay') && <><button type="button" className="btn" disabled={up === graph} onClick={() => edit(up)}><Icon name="up" />Move up</button><button type="button" className="btn" disabled={down === graph} onClick={() => edit(down)}><Icon name="down" />Move down</button></>}
          {n.kind !== 'trigger' && <button type="button" className="btn quiet danger end" onClick={() => remove(n)}>Remove</button>}</div></div>}
    </section>;
  };
  const firstDo = chain.findIndex(n => n.kind === 'action' || n.kind === 'delay');

  return <div className={`ed${panel ? ' open' : ''}`} onKeyDown={keys}>
    <div className="ed-main">
      {banner && <p className="notice" role="note">{banner}</p>}
      <div className="ed-bar">
        <label htmlFor="wf-name" className="sr-only">Automation name</label><input id="wf-name" className="input title-input" value={name} maxLength={80} onChange={e => setName(e.target.value)} />
        <span className={`badge ${status[1]}`} role="status">{status[0]}</span>
      </div>
      <div className="ed-bar" role="toolbar" aria-label="Automation toolbar">
        <button type="button" className="btn" aria-pressed={panel === 'try'} onClick={() => setPanel(p => (p === 'try' ? null : 'try'))}>Try it</button>
        <button type="button" className="btn" aria-pressed={panel === 'ai'} onClick={() => setPanel(p => (p === 'ai' ? null : 'ai'))}>Ask AI</button>
        <button type="button" className="btn quiet" disabled={!h.past.length} onClick={() => setH(c => undo(c))} aria-keyshortcuts="Control+Z">Undo</button>
        {h.future.length > 0 && <button type="button" className="btn quiet" onClick={() => setH(c => redo(c))} aria-keyshortcuts="Control+Shift+Z">Redo</button>}
        <span className="end row">
          {wfId && (publishedVersion || hasDraft) && <Menu label="More choices" buttonClass="btn quiet" summary="More">
            {publishedVersion && <button type="button" data-close disabled={pending} onClick={() => run(() => setEnabledAction(wfId, !enabled) as Promise<VisualResult>, enabled ? 'Paused. It will not run until you turn it on.' : 'It is on.')}>{enabled ? 'Pause it' : 'Start it again'}</button>}
            {hasDraft && <button type="button" data-close disabled={pending} onClick={() => setAskDiscard(true)}>Throw away changes</button>}</Menu>}
          <button type="button" className="btn" disabled={pending || !dirty || !graph.nodes.length} onClick={save}>{canSave ? 'Save' : 'Save for later'}</button>
          <button type="button" className="btn primary" disabled={pending || !canSave || upToDate} onClick={() => setAskOn(true)}>{live ? 'Update' : 'Turn on'}</button>
        </span>
      </div>

      <section className="say" aria-label="Summary">{summary ? summary.text : 'Choose what starts this automation.'}</section>
      {problems.length > 0 && <section className="fix" aria-label="Problems to fix" aria-live="polite"><strong>{problems.length === 1 ? '1 thing to fix before you turn it on' : `${problems.length} things to fix before you turn it on`}</strong>
        <ul>{problems.slice(0, 3).map((p, k) => { const i = chain.findIndex(n => n.id === p.nodeId); return <li key={k}><span>{p.message}{p.fix ? ` ${p.fix}` : ''}</span>{p.nodeId && <button type="button" className="btn sm" onClick={() => show(p.nodeId!)}>Show me{i >= 0 ? ` step ${i + 1}` : ''}</button>}</li>; })}</ul>
        {problems.length > 3 && <span>And {problems.length - 3} more.</span>}</section>}

      {!trig && <div className="card empty-state"><strong>What starts it?</strong><button type="button" className="btn primary" onClick={() => { const n: GraphNode = { id: nextId(graph), kind: 'trigger', event: 'lead.created' }; edit({ nodes: [n, ...graph.nodes], edges: graph.edges }); show(n.id); }}>Choose what starts it</button></div>}
      <ol className="flow" aria-label="Steps">{chain.map((n, i) => { const last = i === chain.length - 1, next = chain[i + 1], fixed = n.kind === 'trigger' && next?.kind === 'condition';
        return <li key={n.id}>{card(n, i)}
          {!last && !fixed && <div className="join"><button type="button" id={`add-${n.id}`} aria-expanded={addAt === n.id} aria-label={`Add a step after step ${i + 1}`} title="Add a step here" onClick={() => setAddAt(a => (a === n.id ? null : n.id))}><Icon name="plus" /></button></div>}
          {fixed && <div className="join line" aria-hidden="true" />}
          {last && addAt !== n.id && <><div className="join line" aria-hidden="true" /><button type="button" id={`add-${n.id}`} className="btn big add-end" onClick={() => setAddAt(n.id)}><Icon name="plus" />Add a step</button></>}
          {addAt === n.id && picker(n.id)}</li>; })}</ol>
      {rest.filter(n => n.id !== trig?.id).length > 0 && <section className="stack" aria-label="Steps not used yet"><h2>Steps not used yet</h2>{rest.map(n => <div key={n.id} className="step bad"><div className="step-top"><div className="step-open"><Tile icon={lookOf(n).icon} tone={lookOf(n).tone} /><span className="step-text"><span className="step-title">{describeStep(n, who, label).title}</span></span></div>
        {chain.length > 0 && <button type="button" className="btn" onClick={() => { const alone = { ...graph, edges: graph.edges.filter(e => e.from !== n.id && e.to !== n.id) }; const g = connect(alone, n.kind === 'condition' ? trig!.id : chain[chain.length - 1]!.id, n.id); if (g === alone) setMsg({ ok: false, text: 'That step cannot go there.' }); else edit(g); }}>Use it</button>}
        <button type="button" className="btn quiet danger" onClick={() => edit(removeNode(graph, n.id))}>Remove</button></div></div>)}</section>}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`toast${msg.ok ? '' : ' err'}`}>{msg.text}{msg.conflict && <button type="button" className="btn sm" onClick={() => location.reload()}>Load the latest</button>}<button type="button" className="btn quiet icon-only sm end" aria-label="Dismiss message" onClick={() => setMsg(undefined)}><Icon name="close" size={16} /></button></p>}
    </div>

    {panel && <aside className="ed-side" aria-label={panel === 'try' ? 'Try it' : 'Ask AI'}>
      {panel === 'try' ? <PreviewPanel def={compiled.ok ? compiled.definition : null} fields={fieldOptions} who={who} label={label} onClose={() => setPanel(null)} /> : <AiDraftPanel available={aiAvailable} dirty={dirty} onClose={() => setPanel(null)} />}</aside>}

    <Dialog open={askOn} onClose={() => setAskOn(false)} label={live ? 'Update this automation' : 'Turn this on'}>
      <h2>{live ? 'Use these changes?' : 'Turn this on?'}</h2>
      {summary && <p className="say">{summary.text}</p>}
      <p className="muted">{live ? 'Anything already in progress finishes the old way.' : 'It works on new things from now on. You can pause it any time.'}</p>
      {askOn && msg && !msg.ok && <p className="err" role="alert">{msg.text}</p>}
      <div className="row"><button type="button" className="btn primary big" disabled={pending} onClick={() => publish(true)}>{pending ? 'One moment…' : live ? 'Yes, update it' : 'Yes, turn it on'}</button><button type="button" className="btn big" onClick={() => setAskOn(false)}>Not now</button>
        {!live && <button type="button" className="btn quiet" disabled={pending} onClick={() => publish(false)}>Publish, but keep it off</button>}</div>
    </Dialog>
    <Dialog open={askDiscard} onClose={() => setAskDiscard(false)} label="Throw away changes">
      <h2>Throw away your changes?</h2><p>{publishedVersion ? 'It goes back to the version you last turned on.' : 'The saved steps are removed.'}</p>
      <div className="row"><button type="button" className="btn danger" disabled={pending} onClick={() => run(() => discardAutomationDraftAction(wfId!) as Promise<VisualResult>, 'Changes thrown away.', () => setAskDiscard(false))}>Yes, throw away</button><button type="button" className="btn" onClick={() => setAskDiscard(false)}>Keep them</button></div>
    </Dialog>
  </div>;
}
