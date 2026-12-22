const OUTCOME: Record<string, string> = { answered: 'answered', no_answer: 'no answer', voicemail: 'left a voicemail', busy: 'line was busy', wrong_number: 'wrong number', meeting_booked: 'meeting booked' };
/** One logged call as a sentence: "Called them, no answer. Try after 6." */
export function callLine(c: { direction: string; outcome: string | null; duration_sec: number | null; notes: string | null }): string {
  const min = c.duration_sec ? Math.max(1, Math.round(c.duration_sec / 60)) : 0;
  return `${c.direction === 'inbound' ? 'They called' : 'Called them'}${c.outcome ? `, ${OUTCOME[c.outcome] ?? c.outcome}` : ''}${min ? `, ${min} min` : ''}${c.notes ? `. ${c.notes}` : ''}`;
}
