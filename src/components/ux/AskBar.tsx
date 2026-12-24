'use client';
import { useState } from 'react';
import { Icon } from '../ui/Icon';

/** Opens the assistant panel and sends it a question. The panel listens for this event, so any screen can ask without owning the chat. */
export const ASK_EVENT = 'optezen:ask';
const ask = (question: string) => dispatchEvent(new CustomEvent<string>(ASK_EVENT, { detail: question }));

export function AskBar() {
  const [text, setText] = useState('');
  return <form className="askbar" onSubmit={e => { e.preventDefault(); if (text.trim()) { ask(text.trim()); setText(''); } }}>
    <Icon name="sparkle" /><label className="sr-only" htmlFor="ask-home">Ask Optezen</label>
    <input id="ask-home" value={text} maxLength={1000} onChange={e => setText(e.target.value)} placeholder="Ask anything, such as “Which leads have not been called yet?”" />
    <button className="btn primary">Ask</button></form>;
}
export function AskButton({ question, children }: { question: string; children: string }) {
  return <button type="button" className="btn" onClick={() => ask(question)}><Icon name="sparkle" size={16} />{children}</button>;
}
