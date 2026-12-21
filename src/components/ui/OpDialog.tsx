'use client';
import type { ComponentProps } from 'react';
import { OpForm } from '../OpForm';
import { FormDialog } from './FormDialog';
/** An operations form (stock, payments, credit notes) behind a button, so a page shows its data first and its forms on request. */
export function OpDialog({ label, title = label, note, primary = false, ...form }: { label: string; title?: string; note?: string; primary?: boolean } & ComponentProps<typeof OpForm>) {
  return <FormDialog label={label} title={title} primary={primary}>{note && <p className="muted">{note}</p>}<OpForm {...form} /></FormDialog>;
}
