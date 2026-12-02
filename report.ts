// Phase 2 reports. Everything here is plain, testable logic:
//  buildFacts      turns PUBLISHED lesson records into a small facts object (the only thing an AI ever sees)
//  templateReport  a no-AI draft written from the facts (also the fallback)
//  validateReport  guardrails that reject AI text that invents numbers, surahs or diagnoses
// Private teacher notes (lesson_internal) are never read here, so they can never reach an AI or a parent.
import type { Lang, Lesson, Surah } from './types';
import { attended, completedSurahs, versesGained } from './progress';
import { nextToRevise, neglectedItems, revisionItems, revisionStats, type HomeTick } from './revision';
import { addDays } from './dates';

export interface Facts {
  firstName: string;
  period: { start: string; end: string };
  lessons: number;
  attendance: { present: number; late: number; absent: number; excused: number };
  newMemorization: { surah: string; from: number; to: number }[];
  revised: { surah: string; solid: number; someHelp: number; needsWork: number }[];
  focus: { area: string; times: number }[];
  ratings: { recitation: number | null; tajweed: number | null; participation: number | null }; // averages of 1-3, null when none
  newVerses: number;                                   // distinct verses first taught inside the period
  completedSurahs: string[];                           // surahs finished inside the period
  revision: { teacherSessions: number; solid: number; homeTicks: number };
  achievements: string[];                              // badges earned inside the period
  nextSteps: { reviseNext: string[]; notRevisedForLong: string[] };
  teacherWords: { strengths: string[]; difficulties: string[]; tajweedNotes: string[]; homePractice: string[] };
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
const uniq = (xs: (string | null)[]) => [...new Set(xs.map((x) => (x ?? '').trim()).filter(Boolean))].slice(0, 6);

export function buildFacts(i: {
  firstName: string; start: string; end: string; today: string; lessons: Lesson[];
  surahName: (n: number) => string; focusLabel: (f: string) => string;
  extra?: { home: HomeTick[]; revisionDates: string[]; surahs: Surah[]; earned: { code: string; awarded_at: string }[]; badgeTitle: (code: string) => string };
}): Facts {
  // only published lessons, inside the period, never in the future
  const L = i.lessons
    .filter((l) => l.status === 'published' && l.lesson_date >= i.start && l.lesson_date <= i.end && l.lesson_date <= i.today)
    .sort((a, b) => a.lesson_date.localeCompare(b.lesson_date));
  const att = { present: 0, late: 0, absent: 0, excused: 0 };
  for (const l of L) att[l.attendance]++;
  const rev = new Map<string, { solid: number; someHelp: number; needsWork: number }>();
  const focus = new Map<string, number>();
  for (const l of L) {
    if (!attended(l)) continue;
    for (const r of l.lesson_revisions ?? []) {
      const k = i.surahName(r.surah); const c = rev.get(k) ?? { solid: 0, someHelp: 0, needsWork: 0 };
      if (r.result === 'solid') c.solid++; else if (r.result === 'some_help') c.someHelp++; else c.needsWork++;
      rev.set(k, c);
    }
    for (const f of l.focus_areas) focus.set(i.focusLabel(f), (focus.get(i.focusLabel(f)) ?? 0) + 1);
  }
  const A = L.filter(attended);
  const x = i.extra;
  const allPub = i.lessons.filter((l) => l.status === 'published' && l.lesson_date <= i.today);
  const items = x ? revisionItems(allPub, x.home, x.surahs, i.today) : [];
  const rs = x ? revisionStats(allPub, x.home, x.revisionDates, i.start, i.end) : { teacherSessions: 0, homeTicks: 0, revisionDays: 0, solidPct: null };
  const solid = L.filter(attended).flatMap((l) => l.lesson_revisions ?? []).filter((r) => r.result === 'solid').length;
  const nums = (k: 'recitation' | 'tajweed' | 'participation') => A.map((l) => l[k]).filter((x): x is number => x != null);
  return {
    firstName: i.firstName, period: { start: i.start, end: i.end }, lessons: L.length, attendance: att,
    newMemorization: A.filter((l) => l.new_surah != null && l.new_from != null && l.new_to != null).map((l) => ({ surah: i.surahName(l.new_surah!), from: l.new_from!, to: l.new_to! })),
    revised: [...rev.entries()].map(([surah, c]) => ({ surah, ...c })),
    focus: [...focus.entries()].map(([area, times]) => ({ area, times })),
    ratings: { recitation: avg(nums('recitation')), tajweed: avg(nums('tajweed')), participation: avg(nums('participation')) },
    newVerses: x ? versesGained(allPub, i.start, i.end) : 0,
    completedSurahs: x ? completedSurahs(allPub, x.surahs, i.end).filter((n) => !completedSurahs(allPub, x.surahs, addDays(i.start, -1)).includes(n)).map(i.surahName) : [],
    revision: { teacherSessions: rs.teacherSessions, solid, homeTicks: rs.homeTicks },
    achievements: x ? x.earned.filter((e) => e.awarded_at.slice(0, 10) >= i.start && e.awarded_at.slice(0, 10) <= i.end).map((e) => x.badgeTitle(e.code)) : [],
    nextSteps: { reviseNext: nextToRevise(items, 3).map((r) => i.surahName(r.surah)), notRevisedForLong: neglectedItems(items).slice(0, 3).map((r) => i.surahName(r.surah)) },
    teacherWords: { strengths: uniq(A.map((l) => l.strengths)), difficulties: uniq(A.map((l) => l.difficulties)), tajweedNotes: uniq(A.map((l) => l.tajweed_notes)), homePractice: uniq(A.map((l) => l.home_practice)) },
  };
}

/** True when there is too little to write a meaningful report. */
export const thinData = (f: Facts) => f.lessons < 2;

const list = (a: string[], lang: Lang) => a.length <= 1 ? a.join('') : a.slice(0, -1).join(lang === 'ar' ? '، ' : ', ') + (lang === 'ar' ? ' و' : ' and ') + a[a.length - 1];
const range = (m: { from: number; to: number }) => (m.from === m.to ? `${m.from}` : `${m.from}–${m.to}`);

export function templateReport(f: Facts, lang: Lang): string {
  const ar = lang === 'ar'; const n = f.firstName; const out: string[] = [];
  const came = f.attendance.present + f.attendance.late;
  out.push(ar ? `خلال الفترة من ${f.period.start} إلى ${f.period.end} سُجّلت ${f.lessons} دروس، حضر ${n} منها ${came}.`
              : `Between ${f.period.start} and ${f.period.end} there were ${f.lessons} recorded lessons; ${n} attended ${came}.`);
  if (f.newMemorization.length) out.push(ar ? `الحفظ الجديد: ${f.newMemorization.map((m) => `${m.surah} (الآيات ${range(m)})`).join('، ')}.` : `New memorization: ${f.newMemorization.map((m) => `${m.surah} (verses ${range(m)})`).join(', ')}.`);
  if (f.revised.length) out.push(ar ? `المراجعة: ${list(f.revised.map((r) => r.surah), 'ar')}.` : `Revision: ${list(f.revised.map((r) => r.surah), 'en')}.`);
  const tw = f.teacherWords;
  if (tw.strengths.length) out.push(ar ? `نقاط القوة التي لاحظها المعلم: ${tw.strengths.join('، ')}.` : `Strengths the teacher noticed: ${tw.strengths.join('; ')}.`);
  const work = [...f.focus.map((x) => x.area), ...tw.difficulties];
  if (work.length) out.push(ar ? `نعمل حاليًا على: ${list(work, 'ar')}.` : `We are working on: ${list(work, 'en')}.`);
  if (tw.tajweedNotes.length) out.push(ar ? `ملاحظات التجويد: ${tw.tajweedNotes.join('، ')}.` : `Tajweed notes: ${tw.tajweedNotes.join('; ')}.`);
  if (tw.homePractice.length) out.push(ar ? `للتدريب في البيت: ${tw.homePractice.join('، ')}.` : `Home practice: ${tw.homePractice.join('; ')}.`);
  if (f.completedSurahs.length) out.push(ar ? `سور أتمّها في هذه الفترة: ${f.completedSurahs.join('، ')}.` : `Surahs completed in this period: ${f.completedSurahs.join(', ')}.`);
  if (f.revision.teacherSessions || f.revision.homeTicks) out.push(ar ? `المراجعة: ${f.revision.teacherSessions} مراجعة مع المعلم (${f.revision.solid} منها متقنة) و${f.revision.homeTicks} في البيت.` : `Revision: ${f.revision.teacherSessions} with the teacher (${f.revision.solid} solid) and ${f.revision.homeTicks} at home.`);
  if (f.achievements.length) out.push(ar ? `إنجازات جديدة: ${f.achievements.join('، ')}.` : `New achievements: ${f.achievements.join(', ')}.`);
  if (f.nextSteps.reviseNext.length) out.push(ar ? `الخطوة التالية: مراجعة ${list(f.nextSteps.reviseNext, 'ar')}.` : `Next step: revise ${list(f.nextSteps.reviseNext, 'en')}.`);
  if (f.nextSteps.notRevisedForLong.length) out.push(ar ? `سور لم تُراجع منذ مدة: ${f.nextSteps.notRevisedForLong.join('، ')}.` : `Not revised for a while: ${f.nextSteps.notRevisedForLong.join(', ')}.`);
  if (f.nextSteps.reviseNext.length) out.push(ar ? `توصية للبيت: خصّصوا بضع دقائق يوميًا لسورة ${f.nextSteps.reviseNext[0]}، ثم سجّلوا المراجعة في المنصة.` : `Home recommendation: spend a few minutes a day on ${f.nextSteps.reviseNext[0]}, then log the revision in the app.`);
  return out.join('\n');
}

// ---- guardrails -------------------------------------------------------------------------------------------------
// Words that would amount to a diagnosis or a label of the child. The report may only describe lessons.
const FORBIDDEN = [
  'توحد', 'فرط الحركة', 'فرط حركة', 'تشتت الانتباه', 'اضطراب', 'تأخر ذهني', 'صعوبات تعلم', 'عسر', 'ضعف الذكاء', 'غبي', 'كسول', 'متخلف', 'مريض', 'علاج نفسي',
  'autism', 'autistic', 'adhd', 'dyslexi', 'disorder', 'diagnos', 'learning disab', 'stupid', 'lazy', 'retard', 'iq ',
];
const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

export interface Verdict { ok: boolean; problems: string[] }

/** Rejects text that says more than the facts allow. `allSurahNames` are every surah name in the report language. */
export function validateReport(text: string, f: Facts, allSurahNames: string[]): Verdict {
  const problems: string[] = []; const t = digits(text); const low = t.toLowerCase();
  if (!t.trim()) problems.push('empty');
  if (t.length > 1800) problems.push('too long');
  for (const w of FORBIDDEN) if (low.includes(w)) problems.push(`forbidden word: ${w}`);
  // numbers: every number in the text must already be in the facts (or be a date part of the period)
  const factsText = digits(JSON.stringify(f));
  const allowed = new Set<string>((factsText.match(/\d+(\.\d+)?/g) ?? []).flatMap((x) => [x, String(Number(x))]));
  for (const x of f.period.start.split('-').concat(f.period.end.split('-'))) { allowed.add(x); allowed.add(String(Number(x))); }
  for (const x of t.match(/\d+(\.\d+)?/g) ?? []) if (!allowed.has(x) && !allowed.has(String(Number(x)))) problems.push(`number not in the facts: ${x}`);
  // surahs: a surah that is not in the facts must not be mentioned
  const inFacts = new Set([...f.newMemorization.map((m) => m.surah), ...f.revised.map((r) => r.surah)]);
  for (const name of allSurahNames) if (name.length > 2 && !inFacts.has(name) && low.includes(name.toLowerCase())) {
    // a name that is inside a longer allowed name is fine (e.g. "An-Nas" inside "An-Nasr")
    const covered = [...inFacts].some((k) => k.toLowerCase().includes(name.toLowerCase()));
    if (!covered) problems.push(`surah not in the facts: ${name}`);
  }
  return { ok: problems.length === 0, problems };
}

/** The wording rules the server gives the model (kept here so tests can check the contract; the function holds the live copy). */
export const PROMPT_RULES = [
  'Use ONLY the facts supplied. Never invent progress, numbers, surahs, dates or praise.',
  'Describe lessons and observations only. No diagnosis, no personality labels, no comparison with other children.',
  'Be warm and constructive. Phrase difficulties as what we are working on.',
  'If the facts are thin, say so briefly instead of filling the gap.',
  'Write for a parent, in the requested language, in at most 140 words.',
];
