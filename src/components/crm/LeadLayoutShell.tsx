'use client';

import { useEffect, useState, useTransition, type ReactNode } from 'react';
import {
  DEFAULT_LEAD_LAYOUT,
  LEAD_FIELD_KEYS,
  LEAD_FIELD_LABELS,
  LEAD_SECTION_LABELS,
  normalizeLeadLayout,
  type LeadFieldKey,
  type LeadLayoutMode,
  type LeadPageLayout,
  type LeadSectionKey,
} from '../../lib/crm/lead-layout';
import { saveLeadLayoutAction } from '../../app/(app)/work/leads/layout-actions';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';

export interface LeadAboutFieldItem {
  /** A standard field, or `own:<key>` for one of the business's own. */
  key: LeadFieldKey | `own:${string}`;
  node: ReactNode;
  /** Heading it is listed under. Without one it is in the first group. */
  group?: string;
  /** Nothing filled in: shown as a dash, and left out when someone hides the empty fields. */
  empty?: boolean;
}

export function LeadLayoutShell({
  initialLayout,
  sections,
  aboutFields,
  aboutEditor,
  groupActions,
  updated,
  tabs,
  besideNext,
}: {
  initialLayout: LeadPageLayout;
  tabs?: ReactNode;
  /** Open activities without the next one, used while the Next action section already shows it. */
  besideNext?: ReactNode;
  sections: Partial<Record<LeadSectionKey, ReactNode>>;
  aboutFields: LeadAboutFieldItem[];
  aboutEditor?: ReactNode;
  /** A link beside the heading of a group of details. */
  groupActions?: Record<string, ReactNode>;
  /** When the lead last changed. */
  updated?: ReactNode;
}) {
  const [layout, setLayout] = useState<LeadPageLayout>(() => normalizeLeadLayout(initialLayout));
  const [draft, setDraft] = useState<LeadPageLayout>(() => normalizeLeadLayout(initialLayout));
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saving, startSave] = useTransition();

  function openEditor() {
    setDraft(structuredClone(layout));
    setError(null);
    setOpen(true);
  }

  function moveWithin(col: 'left' | 'main', idx: number, dir: -1 | 1) {
    setDraft((prev) => {
      const list = [...prev[col]];
      const target = idx + dir;
      if (target < 0 || target >= list.length) return prev;
      [list[idx], list[target]] = [list[target]!, list[idx]!];
      return { ...prev, [col]: list };
    });
  }

  function moveAcross(from: 'left' | 'main', key: LeadSectionKey) {
    const to = from === 'left' ? 'main' : 'left';
    setDraft((prev) => ({
      ...prev,
      [from]: prev[from].filter((k) => k !== key),
      [to]: [...prev[to], key],
    }));
  }

  function hideSection(from: 'left' | 'main', key: LeadSectionKey) {
    setDraft((prev) => ({
      ...prev,
      [from]: prev[from].filter((k) => k !== key),
      hidden: prev.hidden.includes(key) ? prev.hidden : [...prev.hidden, key],
    }));
  }

  function restoreSection(key: LeadSectionKey) {
    const targetCol = DEFAULT_LEAD_LAYOUT.left.includes(key) ? 'left' : 'main';
    setDraft((prev) => ({
      ...prev,
      hidden: prev.hidden.filter((k) => k !== key),
      [targetCol]: [...prev[targetCol], key],
    }));
  }

  function toggleField(key: LeadFieldKey) {
    setDraft((prev) => {
      const isHidden = prev.hiddenFields.includes(key);
      return {
        ...prev,
        hiddenFields: isHidden
          ? prev.hiddenFields.filter((f) => f !== key)
          : [...prev.hiddenFields, key],
      };
    });
  }

  function handleReset() {
    setDraft(structuredClone(DEFAULT_LEAD_LAYOUT));
  }

  function handleSave() {
    setError(null);
    const clean = normalizeLeadLayout(draft);
    startSave(async () => {
      const res = await saveLeadLayoutAction(clean);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setLayout(res.layout);
      setOpen(false);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    });
  }

  const visibleAboutFields = aboutFields.filter((f) => !(layout.hiddenFields as string[]).includes(f.key));
  const [showEmpty, setShowEmpty] = useState(true);
  // each person's choice is remembered on their own device
  useEffect(() => { if (localStorage.getItem('lead-empty') === 'hide') setShowEmpty(false); }, []);
  const toggleEmpty = () => { const next = !showEmpty; setShowEmpty(next); localStorage.setItem('lead-empty', next ? 'show' : 'hide'); };
  const emptyCount = visibleAboutFields.filter((f) => f.empty).length;
  const listed = visibleAboutFields.filter((f) => showEmpty || !f.empty);
  const groups = [...new Set(listed.map((f) => f.group))];

  const renderSection = (key: LeadSectionKey) => {
    if (key === 'about') {
      return (
        <details key="about" id="details" className="card ld-about" open><summary><h2>Details</h2><Icon name="down" size={16} /></summary>
          {listed.length > 0 ? (
            groups.map((g) => (
              <div key={g ?? ''}>
                <div className="row between"><h3>{g ?? 'Lead information'}</h3>{g && groupActions?.[g]}</div>
                <dl className="ld-facts">{listed.filter((f) => f.group === g).map((f) => f.node)}</dl>
              </div>
            ))
          ) : (
            <p className="muted">All fields are hidden. Press Customize layout to show them.</p>
          )}
          {emptyCount > 0 && (
            <button type="button" className="btn quiet sm ld-empty" onClick={toggleEmpty}>
              {showEmpty ? 'Hide empty fields' : `Show ${emptyCount} empty ${emptyCount === 1 ? 'field' : 'fields'}`}
            </button>
          )}
          {aboutEditor}
        </details>
      );
    }
    const nextShown = Boolean(sections.next_action) && !layout.hidden.includes('next_action');
    const node = key === 'open_activities' && nextShown && besideNext ? besideNext : sections[key];
    if (!node) return null;
    return <div key={key}>{node}</div>;
  };

  const renderColumnList = (col: 'left' | 'main', title: string) => (
    <div className="ll-col">
      <h3>{title}</h3>
      {draft[col].length === 0 ? (
        <p className="muted small">No sections in this column.</p>
      ) : (
        <ul className="plain ll-list">
          {draft[col].map((key, idx) => (
            <li key={key} className="ll-item">
              <span className="grow">{LEAD_SECTION_LABELS[key]}</span>
              <span className="ll-btns">
                <button
                  type="button"
                  className="btn quiet sm"
                  disabled={idx === 0}
                  onClick={() => moveWithin(col, idx, -1)}
                  aria-label={`Move ${LEAD_SECTION_LABELS[key]} up`}
                  title="Move up"
                >
                  <Icon name="up" size={15} />
                </button>
                <button
                  type="button"
                  className="btn quiet sm"
                  disabled={idx === draft[col].length - 1}
                  onClick={() => moveWithin(col, idx, 1)}
                  aria-label={`Move ${LEAD_SECTION_LABELS[key]} down`}
                  title="Move down"
                >
                  <Icon name="down" size={15} />
                </button>
                {draft.mode !== 'single' && (
                  <button
                    type="button"
                    className="btn quiet sm"
                    onClick={() => moveAcross(col, key)}
                    aria-label={`Move ${LEAD_SECTION_LABELS[key]} to the ${col === 'left' ? 'main' : 'left'} column`}
                    title={col === 'left' ? 'Move to Main column' : 'Move to Left column'}
                  >
                    <Icon name={col === 'left' ? 'next' : 'back'} size={15} />
                  </button>
                )}
                <button
                  type="button"
                  className="btn quiet sm"
                  onClick={() => hideSection(col, key)}
                  aria-label={`Hide ${LEAD_SECTION_LABELS[key]}`}
                  title="Hide section"
                >
                  Hide
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const leftNodes = layout.left.map(renderSection).filter(Boolean);
  const mainNodes = layout.main.map(renderSection).filter(Boolean);

  // sections that start hidden are not news
  const hiddenCount = layout.hidden.filter((k) => !DEFAULT_LEAD_LAYOUT.hidden.includes(k)).length;
  // a side column with nothing but the related list only needs room for its links
  const slim = layout.mode === 'classic' && layout.left.every((k) => k === 'related');

  return (
    <div className="stack">
      <div className="ll-bar">
        {tabs}
        <span className="muted small" role="status">
          {savedNotice ? 'Layout saved.' : hiddenCount > 0 ? `${hiddenCount} ${hiddenCount === 1 ? 'section' : 'sections'} hidden` : ''}
        </span>
        {updated && <span className="muted small ll-upd">Last update: {updated}</span>}
        <button type="button" className="btn quiet sm" aria-label="Customize layout" title="Customize layout" onClick={openEditor}>
          <Icon name="settings" size={15} />
          <span>Customize layout</span>
        </button>
      </div>

      {layout.mode === 'single' || leftNodes.length === 0 ? (
        <div className="stack">
          {leftNodes}
          {mainNodes}
        </div>
      ) : (
        <div className={`ld-body${layout.mode === 'balanced' ? ' ld-balanced' : slim ? ' ld-slim' : ''}`}>
          <div className="stack">{leftNodes}</div>
          <div className="stack">{mainNodes}</div>
        </div>
      )}

      <Dialog open={open} onClose={() => { if (!saving) setOpen(false); }} label="Customize lead page">
        <div className="dlg-head">
          <h2>Customize lead page</h2>
          <button type="button" className="btn quiet icon-only" aria-label="Close" disabled={saving} onClick={() => setOpen(false)}>
            <Icon name="close" />
          </button>
        </div>

        <div className="ll-section">
          <span className="lbl-top">Page columns</span>
          <div className="row">
            {([
              ['classic', 'Side and main'],
              ['balanced', 'Two equal'],
              ['single', 'One column'],
            ] as [LeadLayoutMode, string][]).map(([m, label]) => (
              <button
                key={m}
                type="button"
                className="btn sm"
                aria-pressed={draft.mode === m}
                onClick={() => setDraft((p) => ({ ...p, mode: m }))}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="ll-cols">
          {renderColumnList('left', draft.mode === 'single' ? 'Top sections' : 'Left column')}
          {renderColumnList('main', draft.mode === 'single' ? 'Bottom sections' : 'Main column')}
        </div>

        {draft.hidden.length > 0 && (
          <div className="ll-section">
            <span className="lbl-top">Hidden sections</span>
            <div className="row">
              {draft.hidden.map((key) => (
                <button key={key} type="button" className="btn sm" onClick={() => restoreSection(key)}>
                  Show {LEAD_SECTION_LABELS[key]}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="ll-section">
          <span className="lbl-top">Visible fields in Details</span>
          <div className="ll-fields">
            {LEAD_FIELD_KEYS.map((fk) => {
              const checked = !draft.hiddenFields.includes(fk);
              return (
                <label key={fk} className="ll-field-chk">
                  <input type="checkbox" checked={checked} onChange={() => toggleField(fk)} />
                  <span>{LEAD_FIELD_LABELS[fk]}</span>
                </label>
              );
            })}
          </div>
        </div>

        {error && <p className="err" role="alert">{error}</p>}

        <div className="row between">
          <button type="button" className="btn quiet" disabled={saving} onClick={handleReset}>
            Reset to default
          </button>
          <div className="row">
            <button type="button" className="btn" disabled={saving} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn primary" disabled={saving} onClick={handleSave}>
              {saving ? 'Saving…' : 'Save layout'}
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
