'use client';
import type { ReactNode } from 'react';

type Msg = { ok: boolean; text: string; conflict?: boolean } | undefined;
/** The one save-and-publish bar every settings editor uses: what state the edits are in, what is wrong, and what publishing would change. */
export function PublishBar({ children, dirty, hasDraft, errors, changes, pending, canPublish, onSave, onPublish, onDiscard, msg }: { children?: ReactNode; dirty: boolean; hasDraft: boolean; errors: string[]; changes: string[]; pending: boolean; canPublish: boolean; onSave: () => void; onPublish: () => void; onDiscard: () => void; msg: Msg }) {
  return <section className="pubbar" aria-label="Save and publish">
    <div className="studio-bar">{children}
      <span className="save-state" role="status">{dirty ? 'Unsaved changes' : hasDraft ? 'Saved, not live yet' : 'This is live'}</span>
      <span className="end row">
        <button type="button" className="btn quiet" disabled={pending || (!dirty && !hasDraft)} onClick={onDiscard}>{hasDraft ? 'Throw away changes' : 'Undo changes'}</button>
        <button type="button" className={`btn${dirty ? ' primary' : ''}`} disabled={pending || errors.length > 0 || !dirty} onClick={onSave}>Save for later</button>
        <button type="button" className={`btn${dirty ? '' : ' primary'}`} disabled={pending || !canPublish} onClick={onPublish}>Make it live</button></span></div>
    {errors.length > 0 && <div role="alert" className="notice bad"><strong>Please fix this first</strong><ul>{errors.map(e => <li key={e}>{e}</li>)}</ul></div>}
    {errors.length === 0 && changes.length > 0 && <details><summary>{changes.length} {changes.length === 1 ? 'change' : 'changes'} from the live version</summary><ul>{changes.map(c => <li key={c}>{c}</li>)}</ul></details>}
    {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'ok' : 'err'}>{msg.text} {msg.conflict && <button type="button" className="btn sm" onClick={() => location.reload()}>Reload latest</button>}</p>}
  </section>;
}
