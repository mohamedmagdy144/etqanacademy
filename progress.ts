// Everything on the dashboards is calculated here from real lesson records.
// Nothing is estimated or invented: no records means no numbers.
import type { Lesson, Mission, Surah } from './types';
import { addDays, monthKey, weekStart } from './dates';

export const attended = (l: Lesson) => l.attendance === 'present' || l.attendance === 'late';
const published = (l: Lesson) => l.status === 'published';

/** Verses covered per surah, only from lessons dated up to `today` (union of the ranges taught, so repeats are not double counted). */
export function coverage(lessons: Lesson[], today: string): Map<number, number> {
  const ranges = new Map<number, [number, number][]>();
  for (const l of lessons) {
    if (!published(l) || !attended(l) || l.lesson_date > today || l.new_surah == null || l.new_from == null || l.new_to == null) continue;
    const list = ranges.get(l.new_surah) ?? [];
    list.push([l.new_from, l.new_to]);
    ranges.set(l.new_surah, list);
  }
  const out = new Map<number, number>();
  for (const [s, list] of ranges) {
    list.sort((a, b) => a[0] - b[0]);
    let total = 0, curFrom = list[0][0], curTo = list[0][1];
    for (const [f, t] of list.slice(1)) {
      if (f <= curTo + 1) curTo = Math.max(curTo, t);
      else { total += curTo - curFrom + 1; curFrom = f; curTo = t; }
    }
    total += curTo - curFrom + 1;
    out.set(s, total);
  }
  return out;
}

/** First verse of a surah that has not been taught yet (1 if nothing yet). */
export function nextVerse(lessons: Lesson[], surah: Surah, today: string): number {
  const seen = new Set<number>();
  for (const l of lessons) {
    if (!published(l) || !attended(l) || l.lesson_date > today || l.new_surah !== surah.number || l.new_from == null || l.new_to == null) continue;
    for (let v = l.new_from; v <= l.new_to; v++) seen.add(v);
  }
  for (let v = 1; v <= surah.verses; v++) if (!seen.has(v)) return v;
  return surah.verses;
}

export type JourneyState = 'done' | 'current' | 'ahead';
export interface JourneyItem { surah: Surah; covered: number; state: JourneyState }

/** The learning path. Children usually start from the short surahs at the end of the Quran, so the path runs from surah 114 downwards. */
export function buildJourney(surahs: Surah[], cov: Map<number, number>): JourneyItem[] {
  const ordered = [...surahs].sort((a, b) => b.number - a.number);
  let currentTaken = false;
  return ordered.map((s) => {
    const covered = Math.min(cov.get(s.number) ?? 0, s.verses);
    if (covered >= s.verses) return { surah: s, covered, state: 'done' as const };
    if (!currentTaken) { currentTaken = true; return { surah: s, covered, state: 'current' as const }; }
    return { surah: s, covered, state: 'ahead' as const };
  });
}

export const versesMemorized = (journey: JourneyItem[]) => journey.reduce((n, j) => n + j.covered, 0);
export const versesTotal = (journey: JourneyItem[]) => journey.reduce((n, j) => n + j.surah.verses, 0);

export function missionCount(m: Mission) { return m.mission_checkins?.length ?? 0; }
export const missionDone = (m: Mission) => missionCount(m) >= m.target;

/** Missions belonging to the week that contains `today`. */
export function currentMissions(missions: Mission[], today: string) {
  const ws = weekStart(today);
  return missions.filter((m) => m.week_start === ws);
}

/** Stars and levels are simple, visible sums of real activity. The formula is shown to teachers and parents. */
export function stars(i: { verses: number; attendedLessons: number; revisionDays: number; missionStars: number }) {
  return i.verses * 2 + i.attendedLessons * 5 + i.revisionDays * 3 + i.missionStars;
}
export const levelOf = (s: number) => ({ level: 1 + Math.floor(s / 100), into: s % 100 });

/** Days in a row with home revision, counted back from today (or yesterday if today is not logged yet). */
export function streak(dates: string[], today: string): number {
  const set = new Set(dates);
  let d = set.has(today) ? today : set.has(addDays(today, -1)) ? addDays(today, -1) : null;
  let n = 0;
  while (d && set.has(d)) { n++; d = addDays(d, -1); }
  return n;
}
export function bestStreak(dates: string[]): number {
  const sorted = [...new Set(dates)].sort();
  let best = 0, run = 0, prev = '';
  for (const d of sorted) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/** Share of revised surahs recited without help, per week. */
export function weeklyRetention(lessons: Lesson[]) {
  const weeks = new Map<string, { solid: number; total: number }>();
  for (const l of lessons) {
    if (!published(l) || !l.lesson_revisions?.length) continue;
    const w = weekStart(l.lesson_date);
    const e = weeks.get(w) ?? { solid: 0, total: 0 };
    for (const r of l.lesson_revisions) { e.total++; if (r.result === 'solid') e.solid++; }
    weeks.set(w, e);
  }
  return [...weeks.entries()].sort((a, b) => a[0].localeCompare(b[0]))
    .map(([week, e]) => ({ week, pct: Math.round((e.solid / e.total) * 100), total: e.total }));
}

export type SkillKey = 'recitation' | 'tajweed' | 'participation';
export type SkillLevel = 'starting' | 'developing' | 'strong';
/** Average of the teacher's last few ratings. Returns null when the teacher has not rated it yet. */
export function skill(lessons: Lesson[], key: SkillKey, last = 5) {
  const vals = lessons.filter((l) => published(l) && attended(l) && l[key] != null)
    .sort((a, b) => b.lesson_date.localeCompare(a.lesson_date)).slice(0, last).map((l) => l[key] as number);
  if (!vals.length) return null;
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const level: SkillLevel = avg < 1.7 ? 'starting' : avg < 2.5 ? 'developing' : 'strong';
  return { level, pct: Math.round((avg / 3) * 100), n: vals.length };
}

export function monthAttendance(lessons: Lesson[], key: string) {
  const inMonth = lessons.filter((l) => published(l) && monthKey(l.lesson_date) === key);
  return {
    total: inMonth.length,
    attended: inMonth.filter(attended).length,
    excused: inMonth.filter((l) => l.attendance === 'excused').length,
    absent: inMonth.filter((l) => l.attendance === 'absent').length,
    byDate: new Map(inMonth.map((l) => [l.lesson_date, l.attendance])),
  };
}

/** Distinct verses taught by `end` (inclusive) minus those taught before `start`: progress made INSIDE a period.
 *  Because it is a set difference of verses, re-recording the same verses never adds to it. */
export function versesGained(lessons: Lesson[], start: string, end: string): number {
  const until = (d: string) => {
    const seen = new Set<string>();
    for (const l of lessons) {
      if (!published(l) || !attended(l) || l.new_surah == null || l.new_from == null || l.new_to == null || l.lesson_date > d) continue;
      for (let v = l.new_from; v <= l.new_to; v++) seen.add(`${l.new_surah}:${v}`);
    }
    return seen;
  };
  const before = until(addDays(start, -1)); const upto = until(end);
  let n = 0; for (const k of upto) if (!before.has(k)) n++;
  return n;
}

/** Surahs completed (every verse taught) by a date; used for period reports and milestones. */
export function completedSurahs(lessons: Lesson[], surahs: Surah[], by: string): number[] {
  const seen = new Map<number, Set<number>>();
  for (const l of lessons) {
    if (!published(l) || !attended(l) || l.new_surah == null || l.new_from == null || l.new_to == null || l.lesson_date > by) continue;
    const s = seen.get(l.new_surah) ?? new Set<number>();
    for (let v = l.new_from; v <= l.new_to; v++) s.add(v);
    seen.set(l.new_surah, s);
  }
  return surahs.filter((s) => (seen.get(s.number)?.size ?? 0) >= s.verses).map((s) => s.number);
}

/** Progress toward badges that can be counted (mirrors the database rules). Used for "next goal" hints; the database awards the badge. */
export function badgeProgress(i: { lessons: Lesson[]; surahs: Surah[]; revisionDates: string[]; missions: Mission[]; today: string }) {
  const pub = i.lessons.filter((l) => published(l) && attended(l) && l.lesson_date <= i.today);
  const weeks = [...new Set(pub.map((l) => weekIndex(l.lesson_date)))].sort((a, b) => a - b);
  let run = 0, best = 0, prev = -99;
  for (const w of weeks) { run = w === prev + 1 ? run + 1 : 1; best = Math.max(best, run); prev = w; }
  const perWeek = new Map<number, number>();
  for (const d of new Set(i.revisionDates)) perWeek.set(weekIndex(d), (perWeek.get(weekIndex(d)) ?? 0) + 1);
  return {
    five_lessons: { have: Math.min(pub.length, 5), need: 5 },
    three_surahs: { have: Math.min(completedSurahs(i.lessons, i.surahs, i.today).length, 3), need: 3 },
    ten_surahs: { have: Math.min(completedSurahs(i.lessons, i.surahs, i.today).length, 10), need: 10 },
    consistent_4w: { have: Math.min(best, 4), need: 4 },
    revision_5_of_7: { have: Math.min(Math.max(0, ...perWeek.values()), 5), need: 5 },
    missions_3: { have: Math.min(i.missions.filter(missionDone).length, 3), need: 3 },
  } as Record<string, { have: number; need: number }>;
}
/** Week number with weeks running Saturday to Friday (2000-01-01 was a Saturday); same rule as the database. */
export const weekIndex = (d: string) => Math.floor((Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - Date.UTC(2000, 0, 1)) / 86400000 / 7);
