// Which pipeline stages mean "a meeting has been agreed", so moving a lead there should ask for the day and time.
const MEETING = /consult|appointment|\bvisit|\bdemo\b|meeting|\bbooked\b/i;
const NOT_YET_OR_OVER = /\b(done|visited|held|completed?|attended|finished|over|missed|cancel\w*|no[\s-]?show|after|post|follow\w*|not|to book|needed|pending)\b/i;
export const isBookingStage = (stage: string): boolean => MEETING.test(stage) && !NOT_YET_OR_OVER.test(stage);

/** Clock time in a time zone -> the exact instant. Returns null for anything that is not a real date and time. */
export function zonedToIso(date: string, time: string, timeZone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const wall = Date.parse(`${date}T${time}:00Z`); if (Number.isNaN(wall) || new Date(wall).toISOString().slice(0, 10) !== date) return null;
  const offsetAt = (at: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(at)).map(x => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(at / 1000) * 1000;
  };
  const first = wall - offsetAt(wall);
  return new Date(wall - offsetAt(first)).toISOString();
}

/** "15:30" -> "3:30 pm" */
export const clock12 = (time: string): string => { const [h, m] = time.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
