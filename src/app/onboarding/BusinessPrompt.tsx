'use client';

import { useActionState, useState } from 'react';
import { startDashboard } from './start';
import styles from './prompt.module.css';

export function BusinessPrompt({ blocked }: { blocked?: string }) {
  const [text, setText] = useState('');
  const [error, action, pending] = useActionState(startDashboard, '');
  return <main className={styles.page}>
    <form action={action} className={styles.prompt}>
      <h1><label htmlFor="business">Tell us about your business</label></h1>
      <p id="hint">What do you sell, who are your customers, and what would you like to track?</p>
      <div className={styles.box}>
        <textarea id="business" name="description" aria-describedby="hint" rows={5} required
          placeholder="We’re Bloom, a floral studio. We handle wedding enquiries, send quotes and track bookings and delivery dates."
          maxLength={1000} value={text} readOnly={pending} onChange={event => setText(event.target.value)} />
        <div className={styles.footer}>
          <span>{text.length} / 1,000</span>
          <button disabled={pending || !!blocked || !text.trim()}>
            {pending ? 'Building your dashboard…' : 'Create my dashboard'}
            {!pending && <span aria-hidden="true">→</span>}
          </button>
        </div>
      </div>
      <div className={styles.note} role="status">{blocked || error || (pending
        ? 'Setting up your records and pipeline…'
        : 'Leave out private customer details. You can edit your dashboard later.')}</div>
    </form>
  </main>;
}
