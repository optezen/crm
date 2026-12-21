// Match home_summary's calendar day and UTC fallback for overdue tasks.
export function workspaceDate(timeZone: string, now = new Date()) {
  try {
    return new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}
