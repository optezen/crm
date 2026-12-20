'use client';

import { useRef, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon } from '../ui/Icon';
import { Menu } from '../ui/Menu';
import { LEAD_SOURCES, SOURCE_LABEL, type LeadListParams } from '../../lib/crm/types';

type MemberOption = { userId: string; email: string };

export function LeadFilterBar({
  params,
  members,
  currentUserId,
  timeZone,
  filtered,
}: {
  params: LeadListParams;
  members: MemberOption[];
  currentUserId: string;
  timeZone: string;
  filtered: boolean;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [isPending, startTransition] = useTransition();

  const advanced = [
    params.email,
    params.phone,
    params.followup,
    params.createdFrom,
    params.createdTo,
    params.updatedFrom,
    params.updatedTo,
  ].filter(Boolean).length;

  function applyFromForm() {
    const form = formRef.current;
    if (!form) return;
    const fd = new FormData(form);
    const u = new URLSearchParams();
    for (const [k, v] of fd.entries()) {
      const s = String(v).trim();
      if (s) u.set(k, s);
    }
    const qs = u.toString();
    startTransition(() => {
      router.push(qs ? `/work/leads?${qs}` : '/work/leads');
    });
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    applyFromForm();
  }

  const formKey = [
    params.q,
    params.stage,
    params.source,
    params.assignee,
    params.email,
    params.phone,
    params.followup,
    params.createdFrom,
    params.createdTo,
    params.updatedFrom,
    params.updatedTo,
    params.sort,
    params.dir,
  ].join('|');

  const pick = (name: string, label: string, value: string | null | undefined, options: [string, string][]) => (
    <div className="field">
      <label htmlFor={`f-${name}`}>{label}</label>
      <select id={`f-${name}`} name={name} className="input" defaultValue={value ?? ''}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );

  const range = (title: string, from: string, to: string, a?: string | null, b?: string | null) => (
    <fieldset>
      <legend>{title}</legend>
      <div className="inline" style={{ flexWrap: 'nowrap' }}>
        <div className="field">
          <label htmlFor={`f-${from}`}>From</label>
          <input id={`f-${from}`} className="input" type="date" name={from} defaultValue={a ?? ''} />
        </div>
        <div className="field">
          <label htmlFor={`f-${to}`}>To</label>
          <input id={`f-${to}`} className="input" type="date" name={to} defaultValue={b ?? ''} />
        </div>
      </div>
    </fieldset>
  );

  return (
    <form
      key={formKey}
      ref={formRef}
      method="get"
      action="/work/leads"
      onSubmit={handleSubmit}
      className="toolbar"
      role="search"
      aria-label="Filter leads"
      aria-busy={isPending}
    >
      {params.stage && <input type="hidden" name="stage" value={params.stage} />}
      {params.sort && params.sort !== 'created' && <input type="hidden" name="sort" value={params.sort} />}
      {params.dir === 'asc' && <input type="hidden" name="dir" value="asc" />}

      <input
        name="q"
        type="search"
        className="input"
        aria-label="Search leads"
        defaultValue={params.q}
        placeholder="Name, phone or email"
      />

      <select
        name="assignee"
        className="input"
        aria-label="Owner"
        defaultValue={params.assignee ?? ''}
        onChange={() => applyFromForm()}
      >
        <option value="">Any owner</option>
        <option value="me">Me</option>
        <option value="unassigned">Unassigned</option>
        {members
          .filter((m) => m.userId !== currentUserId)
          .map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.email}
            </option>
          ))}
      </select>

      <select
        name="source"
        className="input"
        aria-label="Source"
        defaultValue={params.source ?? ''}
        onChange={() => applyFromForm()}
      >
        <option value="">Any source</option>
        {LEAD_SOURCES.map((s) => (
          <option key={s} value={s}>
            {SOURCE_LABEL[s]}
          </option>
        ))}
      </select>

      <Menu
        align="left"
        panel
        summary={
          <>
            <Icon name="filter" size={16} />
            More filters{advanced > 0 && ` (${advanced})`}
          </>
        }
      >
        {pick('followup', 'Follow-ups', params.followup, [
          ['', 'Any'],
          ['open', 'Has an open follow-up'],
          ['none', 'No open follow-up'],
        ])}
        {pick('email', 'Email', params.email, [
          ['', 'Any'],
          ['present', 'Has email'],
          ['missing', 'No visible email'],
        ])}
        {pick('phone', 'Phone', params.phone, [
          ['', 'Any'],
          ['present', 'Has phone'],
          ['missing', 'No visible phone'],
        ])}
        {range('Created', 'createdFrom', 'createdTo', params.createdFrom, params.createdTo)}
        {range('Modified', 'updatedFrom', 'updatedTo', params.updatedFrom, params.updatedTo)}
        <span className="hint">Dates use the {timeZone} time zone.</span>
        <button type="submit" className="btn primary">
          Apply filters
        </button>
      </Menu>

      <button type="submit" className="btn" disabled={isPending}>
        {isPending ? 'Filtering…' : 'Apply'}
      </button>
      {filtered && (
        <Link className="btn quiet" href="/work/leads">
          Clear
        </Link>
      )}
    </form>
  );
}
