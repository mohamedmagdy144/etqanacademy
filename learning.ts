// Learning profile: how a child's observable learning is developing OVER TIME.
// Rules that keep it honest:
//  - Built only from published lesson records and revision days. Nothing is guessed.
//  - Every measure compares the last 4 weeks with the 4 weeks before. One lesson never decides anything.
//  - A measure needs a minimum number of records; otherwise it says "not enough records yet".
//  - No labels about the child (no types, no ability or intelligence claims). The states describe the RECORDS:
//    growing, steady, or "more support may help".
import type { Lesson } from './types';
import { addDays, weekStart } from './dates';
import { attended } from './progress';

export type Trend = 'insufficient' | 'growing' | 'steady' | 'support';
export interface Measure { key: MeasureKey; trend: Trend; recent: number | null; previous: number | null; n: number }
export type MeasureKey = 'attendance' | 'consistency' | 'participation' | 'recitation' | 'tajweed' | 'revision';

export const WINDOW_DAYS = 28;
export const MIN_RATINGS = 2;        // ratings needed in the recent window for skill measures
export const SKILL_DELTA = 0.3;      // change on the 1-3 scale that counts as a real movement
export const LOW_LEVEL = 1.7;        // recent average below this (with enough ratings) suggests more support may help

const published = (l: Lesson) => l.status === 'published';
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10);
const inWin = (d: string, from: string, to: string) => d >= from && d <= to;

export interface Profile {
  measures: Measure[];
  strengths: string[];          // the teachers' own words, most recent first
  supportAreas: { area: string; times: number }[];   // focus areas the teachers chose recently
  attentionNotes: string[];     // difficulties as the teacher phrased them (parent-facing field)
  basedOn: { lessons: number; from: string; to: string };
}

function trendOf(recent: number | null, previous: number | null, enough: boolean, delta: number, lowBelow?: number): Trend {
  if (!enough || recent == null) return 'insufficient';
  if (lowBelow != null && recent < lowBelow && (previous == null || recent - previous < delta)) return 'support';
  if (previous == null) return 'steady';
  if (recent - previous >= delta) return 'growing';
  if (previous - recent >= delta) return 'support';
  return 'steady';
}

export function learningProfile(lessons: Lesson[], revisionDates: string[], today: string): Profile {
  const rf = addDays(today, -(WINDOW_DAYS - 1)), pf = addDays(rf, -WINDOW_DAYS), pt = addDays(rf, -1);
  const L = lessons.filter((l) => published(l) && l.lesson_date <= today);
  const R = L.filter((l) => inWin(l.lesson_date, rf, today)), P = L.filter((l) => inWin(l.lesson_date, pf, pt));
  const counted = (xs: Lesson[]) => xs.filter((l) => l.attendance !== 'excused');
  const rate = (xs: Lesson[]) => (counted(xs).length ? counted(xs).filter(attended).length / counted(xs).length : null);
  const skillAvg = (xs: Lesson[], k: 'recitation' | 'tajweed' | 'participation') => avg(xs.filter(attended).map((l) => l[k]).filter((v): v is number => v != null));
  const skillN = (xs: Lesson[], k: 'recitation' | 'tajweed' | 'participation') => xs.filter(attended).filter((l) => l[k] != null).length;
  const solidRate = (xs: Lesson[]) => { const rs = xs.filter(attended).flatMap((l) => l.lesson_revisions ?? []); return rs.length ? { v: rs.filter((r) => r.result === 'solid').length / rs.length, n: rs.length } : { v: null, n: 0 }; };
  const activeWeeks = (from: string, to: string) => {
    const w = new Set<string>();
    for (const l of L) if (attended(l) && inWin(l.lesson_date, from, to)) w.add(weekStart(l.lesson_date));
    for (const d of revisionDates) if (inWin(d, from, to)) w.add(weekStart(d));
    return w.size;
  };

  const measures: Measure[] = [];
  // attendance (needs at least 3 counted lessons in the recent window)
  measures.push({ key: 'attendance', recent: rate(R) == null ? null : Math.round(rate(R)! * 100), previous: rate(P) == null ? null : Math.round(rate(P)! * 100), n: counted(R).length,
    trend: trendOf(rate(R), rate(P), counted(R).length >= 3, 0.15, 0.6) });
  // consistency: active weeks out of 4
  const aw = activeWeeks(rf, today), awp = activeWeeks(pf, pt);
  measures.push({ key: 'consistency', recent: aw, previous: awp, n: aw, trend: trendOf(aw, awp, R.length + revisionDates.filter((d) => inWin(d, rf, today)).length >= 3, 1, 2) });
  for (const k of ['participation', 'recitation', 'tajweed'] as const) {
    measures.push({ key: k, recent: r1(skillAvg(R, k)), previous: r1(skillAvg(P, k)), n: skillN(R, k),
      trend: trendOf(skillAvg(R, k), skillAvg(P, k), skillN(R, k) >= MIN_RATINGS, SKILL_DELTA, LOW_LEVEL) });
  }
  const sr = solidRate(R), sp = solidRate(P);
  measures.push({ key: 'revision', recent: sr.v == null ? null : Math.round(sr.v * 100), previous: sp.v == null ? null : Math.round(sp.v * 100), n: sr.n,
    trend: trendOf(sr.v, sp.v, sr.n >= 3, 0.15, 0.4) });

  const recentOnly = [...R].sort((a, b) => b.lesson_date.localeCompare(a.lesson_date));
  const uniq = (xs: (string | null)[], n: number) => [...new Set(xs.map((x) => (x ?? '').trim()).filter(Boolean))].slice(0, n);
  const focus = new Map<string, number>();
  for (const l of recentOnly) if (attended(l)) for (const f of l.focus_areas) focus.set(f, (focus.get(f) ?? 0) + 1);
  return {
    measures,
    strengths: uniq(recentOnly.filter(attended).map((l) => l.strengths), 3),
    supportAreas: [...focus.entries()].map(([area, times]) => ({ area, times })).sort((a, b) => b.times - a.times).slice(0, 3),
    attentionNotes: uniq(recentOnly.filter(attended).map((l) => l.difficulties), 2),
    basedOn: { lessons: R.length, from: rf, to: today },
  };
}
