'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { Dialog } from './Dialog';
import { Icon } from './Icon';

/** A button that opens a form in a dialog. `openOnLoad` lets a link such as ?new=1 land on the page with the form already open. */
export function FormDialog({ label, title, openOnLoad, primary = true, icon, children }: { label: string; title: string; openOnLoad?: boolean; primary?: boolean; icon?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (openOnLoad) setOpen(true); }, [openOnLoad]);
  const close = () => { setOpen(false); if (openOnLoad) history.replaceState(null, '', location.pathname); };
  return <><button type="button" className={`btn${primary ? ' primary' : ''}`} onClick={() => setOpen(true)}>{icon && <Icon name="plus" size={16} />}{label}</button>
    <Dialog open={open} onClose={close} label={title}><div className="dlg-head"><h2>{title}</h2><button type="button" className="btn quiet icon-only" aria-label="Close" onClick={close}><Icon name="close" /></button></div>{children}</Dialog></>;
}
