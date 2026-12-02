// Transparent, rule-based revision planning. No AI, no cost, and every rule is shown to teachers and parents.
//
// What counts as "revisable": a surah the child has actually been taught (published, attended lessons). Nothing else.
// When was it last touched?  the latest of: teaching it, the teacher recording a revision of it, or a home tick.
// When is it due?  last touch + an interval that depends on how the last revision went:
//    never revised after teaching ........ 3 days
//    last result "needs work" ............ 3 days
//    last result "some help" / home tick . 7 days
//    last result "solid" ................. 14 days
// Status: ok (not yet due), due (0-6 days past), overdue (7+ days past), neglected (30+ days since last touch).
import type { Lesson, Surah } from './types';
import { addDays, daysBetween } from './dates';
import { attended } from './progress';

export const INTERVALS = { never: 3, needs_work: 3, some_help: 7, home: 7, solid: 14 } as const;
export const OVERDUE_AFTER = 7;     // days past due
export const NEGLECTED_AFTER = 30;  // days since last touch

export type RevStatus = 'ok' | 'due' | 'overdue';
export type LastKind = 'taught' | 'solid' | 'some_help' | 'needs_work' | 'home';

export interface HomeTick { surah: number; revised_on: string }
export interface RevItem {
  surah: number;
  verses: number;             // verses taught so far
  lastTouch: string;          // YYYY-MM-DD
  lastKind: LastKind;
  lastTaught: string;
  revisedCount: number;       // teacher-recorded + home ticks
  solidCount: number;
  dueOn: string;
  status: RevStatus;
  daysOverdue: number;        // > 0 when past due
  daysSince: number;
  neglected: boolean;
  priority: number;           // higher = revise sooner
}

const published = (l: Lesson) => l.status === 'published';
const WEIGHT: Record<LastKind, number> = { needs_work: 10, taught: 6, some_help: 4, home: 2, solid: 0 };

export function revisionItems(lessons: Lesson[], home: HomeTick[], surahs: Surah[], today: string): RevItem[] {
  const by = new Map<number, { lastTaught: string; verses: Set<number>; events: { date: string; kind: LastKind }[] }>();
  const ensure = (n: number) => { let e = by.get(n); if (!e) { e = { lastTaught: '', verses: new Set(), events: [] }; by.set(n, e); } return e; };
  for (const l of lessons) {
    if (!published(l) || !attended(l) || l.lesson_date > today) continue;
    if (l.new_surah != null && l.new_from != null && l.new_to != null) {
      const e = ensure(l.new_surah);
      for (let v = l.new_from; v <= l.new_to; v++) e.verses.add(v);
      if (l.lesson_date > e.lastTaught) e.lastTaught = l.lesson_date;
      e.events.push({ date: l.lesson_date, kind: 'taught' });
    }
  }
  for (const l of lessons) {
    if (!published(l) || !attended(l) || l.lesson_date > today) continue;
    for (const r of l.lesson_revisions ?? []) {
      const e = by.get(r.surah);
      if (!e) continue;                                   // a revision of a surah never taught is not trusted
      e.events.push({ date: l.lesson_date, kind: r.result });
    }
  }
  for (const h of home) {
    const e = by.get(h.surah);
    if (!e || h.revised_on > today) continue;
    e.events.push({ date: h.revised_on, kind: 'home' });
  }
  const known = new Map(surahs.map((s) => [s.number, s]));
  const out: RevItem[] = [];
  for (const [n, e] of by) {
    if (!known.has(n) || e.verses.size === 0) continue;
    const ev = [...e.events].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'taught' ? -1 : 1));
    const last = ev[ev.length - 1];
    // "never revised": nothing after the teaching itself
    const revisions = ev.filter((x) => x.kind !== 'taught');
    const interval = last.kind === 'taught' ? INTERVALS.never : INTERVALS[last.kind];
    const dueOn = addDays(last.date, interval);
    const past = daysBetween(dueOn, today);
    const status: RevStatus = past < 0 ? 'ok' : past >= OVERDUE_AFTER ? 'overdue' : 'due';
    const daysSince = daysBetween(last.date, today);
    out.push({
      surah: n, verses: e.verses.size, lastTouch: last.date, lastKind: last.kind, lastTaught: e.lastTaught,
      revisedCount: revisions.length, solidCount: revisions.filter((x) => x.kind === 'solid').length,
      dueOn, status, daysOverdue: Math.max(0, past), daysSince, neglected: daysSince >= NEGLECTED_AFTER,
      priority: (past >= 0 ? past + 1 : 0) * 2 + WEIGHT[last.kind] + (daysSince >= NEGLECTED_AFTER ? 10 : 0),
    });
  }
  return out.sort((a, b) => b.priority - a.priority || a.lastTouch.localeCompare(b.lastTouch) || b.surah - a.surah);
}

export const dueItems = (items: RevItem[]) => items.filter((i) => i.status !== 'ok');
export const neglectedItems = (items: RevItem[]) => items.filter((i) => i.neglected);
/** What to revise next: the most pressing due items; if none are due, the ones coming up soonest. */
export function nextToRevise(items: RevItem[], n = 3): RevItem[] {
  const due = dueItems(items);
  if (due.length) return due.slice(0, n);
  return [...items].sort((a, b) => a.dueOn.localeCompare(b.dueOn)).slice(0, n);
}

export interface PlanDay { date: string; items: number[] }
/** A simple 7-day plan: items that are due now or fall due within the week, at most 2 a day, most pressing first. */
export function weeklyPlan(items: RevItem[], today: string, perDay = 2): PlanDay[] {
  const end = addDays(today, 6);
  const wanted = items.filter((i) => i.status !== 'ok' || i.dueOn <= end)
    .sort((a, b) => (a.status === 'ok' ? 1 : 0) - (b.status === 'ok' ? 1 : 0) || b.priority - a.priority);
  const days: PlanDay[] = Array.from({ length: 7 }, (_, i) => ({ date: addDays(today, i), items: [] }));
  for (const it of wanted) {
    // overdue and due items start today; upcoming ones are placed on (or after) their due day
    const first = it.status !== 'ok' ? 0 : Math.max(0, daysBetween(today, it.dueOn));
    const d = days.slice(first).find((x) => x.items.length < perDay) ?? days.find((x) => x.items.length < perDay);
    if (d) d.items.push(it.surah);
  }
  return days;
}

export interface RevisionStats { teacherSessions: number; homeTicks: number; revisionDays: number; solidPct: number | null }
/** Completed revision sessions inside a period [from, to]. */
export function revisionStats(lessons: Lesson[], home: HomeTick[], revisionDates: string[], from: string, to: string): RevisionStats {
  let sessions = 0, solid = 0;
  for (const l of lessons) {
    if (!published(l) || !attended(l) || l.lesson_date < from || l.lesson_date > to) continue;
    for (const r of l.lesson_revisions ?? []) { sessions++; if (r.result === 'solid') solid++; }
  }
  return {
    teacherSessions: sessions,
    homeTicks: home.filter((h) => h.revised_on >= from && h.revised_on <= to).length,
    revisionDays: new Set(revisionDates.filter((d) => d >= from && d <= to)).size,
    solidPct: sessions >= 3 ? Math.round((solid / sessions) * 100) : null,
  };
}
