// Dates are handled as plain "YYYY-MM-DD" text in the user's own time zone,
// so a lesson recorded at 11:30 pm in Cairo stays on that day.
import type { Lang } from './types';

const pad = (n: number) => String(n).padStart(2, '0');
export const toStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const todayStr = () => toStr(new Date());
export const addDays = (s: string, n: number) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return toStr(d);
};
/** Egyptian weeks start on Saturday. */
export const weekStart = (s: string) => {
  const dow = parse(s).getDay(); // Sun=0 ... Sat=6
  return addDays(s, -((dow + 1) % 7));
};
export const monthKey = (s: string) => s.slice(0, 7);
export const shiftMonth = (key: string, delta: number) => {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
export const daysInMonth = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};
/** Day of week of the 1st of the month, Sunday = 0. */
export const firstDow = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).getDay();
};
const loc = (lang: Lang) => (lang === 'ar' ? 'ar-EG' : 'en-GB');
export const fmtDate = (s: string, lang: Lang) =>
  new Intl.DateTimeFormat(loc(lang), { weekday: 'long', day: 'numeric', month: 'long' }).format(parse(s));
export const fmtShort = (s: string, lang: Lang) =>
  new Intl.DateTimeFormat(loc(lang), { day: 'numeric', month: 'short' }).format(parse(s));
export const fmtMonth = (key: string, lang: Lang) =>
  new Intl.DateTimeFormat(loc(lang), { month: 'long', year: 'numeric' }).format(parse(key + '-01'));
export const weekdayNames = (lang: Lang) => {
  const f = new Intl.DateTimeFormat(loc(lang), { weekday: 'short' });
  return [0, 1, 2, 3, 4, 5, 6].map((i) => f.format(new Date(2023, 0, 1 + i))); // 1 Jan 2023 was a Sunday
};
export const ageFrom = (birth: string | null) => {
  if (!birth) return null;
  const b = parse(birth);
  const n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a;
};
/** Whole days from a to b (b - a). */
export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
