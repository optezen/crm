'use client';
import { useState } from 'react';
import { saveReportAction } from '../../app/(app)/reports/actions';
import { RANGES, type CatalogSource } from '../../lib/analytics/types';
import { ActionForm } from '../ui/ActionForm';
import { Field } from '../ui/Field';
import { FormDialog } from '../ui/FormDialog';

/** Make a report by answering four questions. Only choices that fit the picked records are offered. */
export function NewReport({ sources, charts, folders, canShare }: { sources: CatalogSource[]; charts: [string, string][]; folders: string[]; canShare: boolean }) {
  const [source, setSource] = useState(sources.some(s => s.source === 'leads') ? 'leads' : sources[0]?.source ?? ''), [agg, setAgg] = useState('count');
  const s = sources.find(x => x.source === source); if (!s) return null;
  const groups = s.fields.filter(f => f.groupable && f.type !== 'date' && f.type !== 'timestamp'), numbers = s.fields.filter(f => f.aggregatable);
  const dates = s.fields.filter(f => f.type === 'date' || f.type === 'timestamp'), date = dates.find(f => f.field === 'created_at') ?? dates[0];
  return <FormDialog label="New report" title="New report">
    <ActionForm action={saveReportAction} submit="Save and open">
      <Field id="rp-name" name="name" label="Report name" required maxLength={100} />
      <div className="form-grid" key={source}>
        <div className="field"><label htmlFor="rp-source">What is it about?</label><select id="rp-source" name="source" className="input" value={source} onChange={e => { setSource(e.target.value); setAgg('count'); }}>{sources.map(x => <option key={x.source} value={x.source}>{x.label}</option>)}</select></div>
        <div className="field"><label htmlFor="rp-group">Split it by</label><select id="rp-group" name="groupBy" className="input" defaultValue={groups[0]?.field ?? ''}>{groups.map(f => <option key={f.field} value={f.field}>{f.label}</option>)}<option value="">Do not split</option></select></div>
        <div className="field"><label htmlFor="rp-metric">Show</label><select id="rp-metric" name="metricOp" className="input" value={agg} onChange={e => setAgg(e.target.value)}><option value="count">How many</option>{numbers.length > 0 && <><option value="sum">Total of</option><option value="avg">Average of</option></>}</select></div>
        {agg !== 'count' && <div className="field"><label htmlFor="rp-field">Which number?</label><select id="rp-field" name="metricField" className="input">{numbers.map(f => <option key={f.field} value={f.field}>{f.label}</option>)}</select></div>}
        <input type="hidden" name="dateField" value={date?.field ?? ''} />
        {date && <div className="field"><label htmlFor="rp-range">Period</label><select id="rp-range" name="range" className="input" defaultValue="this_month">{RANGES.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select></div>}
        <div className="field"><label htmlFor="rp-chart">Draw it as</label><select id="rp-chart" name="chartType" className="input" defaultValue="bar">{charts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      </div>
      <details className="ld-more"><summary>More options</summary><div className="form-grid">
        <div className="field"><label htmlFor="rp-folder">Folder</label><input id="rp-folder" name="folder" className="input" list="rp-folders" defaultValue="Custom Reports" maxLength={60} /><datalist id="rp-folders">{folders.map(f => <option key={f} value={f} />)}</datalist></div>
        <Field id="rp-desc" name="description" label="Description" maxLength={500} />
      </div></details>
      {canShare && <label className="chk"><input type="checkbox" name="isShared" defaultChecked />Let everyone in the workspace see it</label>}
    </ActionForm>
  </FormDialog>;
}
