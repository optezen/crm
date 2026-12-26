import type { ReactNode } from 'react';
import { LEAD_SOURCES, SOURCE_LABEL, type LeadRow, type MemberRow } from '../../../../lib/crm/types';
import { LEAD_FORM_SECTIONS, LEAD_INDUSTRIES, LEAD_RATINGS, ownFieldName, shownFields, type LeadFormSection, type OwnField, type OwnValues } from '../../../../lib/crm/lead-details';

const id = (name: string) => `lf-${name}`; // the lead page has other forms with a title and a phone
function Row({ name, label, required, wide, children }: { name: string; label: string; required?: boolean; wide?: boolean; children: ReactNode }) {
  return <div className={`zf-row${required ? ' must' : ''}${wide ? ' wide' : ''}`}><label htmlFor={id(name)}>{label}{required && <span className="sr-only"> (required)</span>}</label><div>{children}</div></div>;
}
function Pick({ name, value, options, required }: { name: string; value?: string | null; options: readonly string[]; required?: boolean }) {
  return <select id={id(name)} name={name} className="input" defaultValue={value ?? ''} required={required}><option value="">None</option>
    {value && !options.includes(value) && <option value={value}>{value}</option>}{options.map(o => <option key={o}>{o}</option>)}</select>;
}
/** One of the business's own fields. */
function Own({ f, value, currency }: { f: OwnField; value?: OwnValues[string]; currency: string }) {
  const name = ownFieldName(f.key), text = value === undefined ? '' : String(value), common = { id: id(name), name, className: 'input', required: f.required };
  return <Row name={name} label={f.kind === 'currency' ? `${f.label} (${f.currency ?? currency})` : f.label} required={f.required}>
    {f.kind === 'yes_no' ? <input id={id(name)} name={name} type="checkbox" defaultChecked={value === true} />
      : f.kind === 'choice' ? <Pick name={name} value={text} options={f.options ?? []} required={f.required} />
        : f.kind === 'long_text' ? <textarea {...common} rows={1} maxLength={2000} defaultValue={text} />
          : <input {...common} defaultValue={text} autoComplete="off" maxLength={f.kind === 'text' ? 2000 : undefined} type={{ text: 'text', number: 'number', currency: 'number', date: 'date', datetime: 'datetime-local' }[f.kind]} step={f.kind === 'currency' ? '0.01' : f.kind === 'number' ? 'any' : undefined} />}
  </Row>;
}

/** Every field of a lead, in the same sections for a new lead and for changing one: the standard ones first, then the business's own. A new lead also takes a stage, an owner, a follow-up date and where it came from. */
export function LeadFields({ lead, stage, stages, members, userId, manager, own = [], values = {}, currency = 'INR' }: { lead?: LeadRow; stage?: string; stages?: readonly string[]; members?: MemberRow[]; userId?: string; manager?: boolean; own?: readonly OwnField[]; values?: OwnValues; currency?: string }) {
  const text = (name: string, label: string, value?: string | number | null, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => <Row name={name} label={label} required={more.required}><input id={id(name)} name={name} className="input" autoComplete="off" defaultValue={value ?? ''} {...more} /></Row>;
  const mine = (s: LeadFormSection) => shownFields(own, s).map(f => <Own key={f.key} f={f} value={values[f.key]} currency={currency} />);
  const standard: Record<LeadFormSection, ReactNode> = {
    lead: <>
      {members && <Row name="assignedTo" label="Lead owner"><select id={id('assignedTo')} name="assignedTo" className="input" defaultValue=""><option value="">Unassigned</option>
        {members.filter(m => manager || m.userId === userId).map(m => <option key={m.userId} value={m.userId}>{m.userId === userId ? `Me (${m.email})` : m.email}</option>)}</select></Row>}
      {stages && <Row name="stage" label="Lead status"><select id={id('stage')} name="stage" className="input" defaultValue={stage && stages.includes(stage) ? stage : stages[0]}>{stages.map(s => <option key={s}>{s}</option>)}</select></Row>}
      {lead ? text('fullName', 'Name', lead.fullName, { required: true, maxLength: 120 }) : <>{text('firstName', 'First name', null, { required: true, maxLength: 60 })}{text('lastName', 'Last name', null, { maxLength: 59 })}</>}
      {lead?.contactHidden ? <p className="muted wide">Phone and email are hidden by your role, so they cannot be edited here. They are kept as they are.</p> : <>
        {text('phone', 'Phone', lead?.phone, { type: 'tel' })}{text('mobile', 'Mobile', lead?.mobile, { type: 'tel' })}
        {text('email', 'Email', lead?.email, { type: 'email' })}{text('secondaryEmail', 'Second email', lead?.secondaryEmail, { type: 'email' })}</>}
      {text('company', 'Company', lead?.company, { maxLength: 150 })}{text('title', 'Job title', lead?.title, { maxLength: 120 })}
      <Row name="source" label="Lead source"><select id={id('source')} name="source" className="input" defaultValue={lead?.source ?? 'phone'}>{LEAD_SOURCES.map(s => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</select></Row>
      {text('website', 'Website', lead?.website, { maxLength: 300, inputMode: 'url' })}
      <Row name="industry" label="Industry"><Pick name="industry" value={lead?.industry} options={LEAD_INDUSTRIES} /></Row>
      <Row name="rating" label="Rating"><Pick name="rating" value={lead?.rating} options={LEAD_RATINGS} /></Row>
      {text('employeesCount', 'No. of employees', lead?.employeesCount, { inputMode: 'numeric' })}{text('annualRevenue', `Annual revenue (${currency})`, lead?.annualRevenue, { inputMode: 'decimal' })}
      {!lead && text('nextFollowUp', 'Next follow up', null, { type: 'date' })}
      <Row name="emailOptOut" label="Email opt out"><input type="hidden" name="emailOptOutPresent" value="1" /><input id={id('emailOptOut')} name="emailOptOut" type="checkbox" defaultChecked={!!lead?.emailOptOut} /></Row></>,
    address: <>{text('street', 'Street', lead?.street, { maxLength: 250 })}{text('city', 'City', lead?.city, { maxLength: 120 })}{text('state', 'State', lead?.state, { maxLength: 120 })}{text('zipCode', 'Zip code', lead?.zipCode, { maxLength: 30 })}{text('country', 'Country', lead?.country, { maxLength: 120 })}</>,
    description: <Row name="summary" label="Description" wide><textarea id={id('summary')} name="summary" className="input" rows={2} maxLength={2000} defaultValue={lead?.summary ?? ''} /></Row>,
    tracking: lead ? null : <>{text('utmCampaign', 'UTM campaign', null, { maxLength: 200 })}{text('utmAdSet', 'UTM ad set', null, { maxLength: 200 })}{text('utmSource', 'UTM source', null, { maxLength: 200 })}{text('utmAdName', 'UTM ad name', null, { maxLength: 200 })}{text('utmMedium', 'UTM medium', null, { maxLength: 200 })}</>,
  };
  return <div className="zf">{shownFields(own).length > 0 && <input type="hidden" name="ownFieldsPresent" value="1" />}
    {LEAD_FORM_SECTIONS.map(([key, label]) => { const extra = mine(key); return standard[key] || extra.length ? <fieldset key={key} className="zf-sec"><legend>{label}</legend><div className="zf-grid">{standard[key]}{extra}</div></fieldset> : null; })}
  </div>;
}
