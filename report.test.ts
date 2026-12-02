import { describe, expect, it } from 'vitest';
import { buildFacts, templateReport, thinData, validateReport, type Facts } from '../src/lib/report';
import type { Lesson } from '../src/lib/types';

const names: Record<number, string> = { 114: 'الناس', 113: 'الفلق', 112: 'الإخلاص', 111: 'المسد' };
const ALL = Object.values(names);
const L = (o: Partial<Lesson>): Lesson => ({ id: Math.random().toString(), student_id: 's', class_id: 'c', teacher_id: 't', lesson_date: '2026-11-10', attendance: 'present',
  new_surah: null, new_from: null, new_to: null, recitation: null, tajweed: null, participation: null, focus_areas: [], tajweed_notes: null, strengths: null,
  difficulties: null, home_practice: null, parent_note: null, status: 'published', published_at: null, is_sample: true, lesson_revisions: [], ...o });
const base = (lessons: Lesson[]) => buildFacts({ firstName: 'يوسف', start: '2026-11-01', end: '2026-11-15', today: '2026-11-20', lessons, surahName: (n) => names[n], focusLabel: (f) => f });

describe('buildFacts', () => {
  const lessons = [
    L({ lesson_date: '2026-11-03', new_surah: 114, new_from: 1, new_to: 6, recitation: 3, strengths: 'قراءة واثقة', focus_areas: ['madd'], lesson_revisions: [{ surah: 113, result: 'solid' }] }),
    L({ lesson_date: '2026-11-10', new_surah: 113, new_from: 1, new_to: 3, recitation: 2, focus_areas: ['madd'], lesson_revisions: [{ surah: 114, result: 'some_help' }] }),
    L({ lesson_date: '2026-11-12', attendance: 'absent' }),
    L({ lesson_date: '2026-11-13', status: 'draft', new_surah: 112, new_from: 1, new_to: 4 }),
    L({ lesson_date: '2026-11-25', new_surah: 111, new_from: 1, new_to: 5 }),       // future
    L({ lesson_date: '2026-10-20', new_surah: 111, new_from: 1, new_to: 5 }),       // before the period
  ];
  const f = base(lessons);
  it('counts only published lessons inside the period and never the future', () => { expect(f.lessons).toBe(3); expect(f.attendance.absent).toBe(1); });
  it('ignores draft lessons and absent days for memorization', () => expect(f.newMemorization.map((m) => m.surah)).toEqual(['الناس', 'الفلق']));
  it('averages ratings only from recorded values', () => expect(f.ratings).toEqual({ recitation: 2.5, tajweed: null, participation: null }));
  it('totals focus areas', () => expect(f.focus).toEqual([{ area: 'madd', times: 2 }]));
  it('carries only the parent-facing words', () => expect(Object.keys(f.teacherWords).sort()).toEqual(['difficulties', 'homePractice', 'strengths', 'tajweedNotes']));
  it('contains no private-notes fields', () => expect(JSON.stringify(f)).not.toMatch(/mistakes|observations|internal/));
  it('thin data is flagged', () => { expect(thinData(f)).toBe(false); expect(thinData(base([L({})]))).toBe(true); });
});

describe('templateReport', () => {
  const f = base([L({ lesson_date: '2026-11-03', new_surah: 114, new_from: 1, new_to: 6, strengths: 'قراءة واثقة' }), L({ lesson_date: '2026-11-10' })]);
  it('is built only from facts and passes its own guardrails', () => {
    const txt = templateReport(f, 'ar');
    expect(txt).toContain('الناس'); expect(txt).toContain('قراءة واثقة');
    expect(validateReport(txt, f, ALL).ok).toBe(true);
    expect(validateReport(templateReport(f, 'en'), f, ALL).ok).toBe(true);
  });
});

describe('validateReport guardrails', () => {
  const f: Facts = base([L({ lesson_date: '2026-11-03', new_surah: 114, new_from: 1, new_to: 6 }), L({ lesson_date: '2026-11-10', new_surah: 113, new_from: 1, new_to: 3 })]);
  it('accepts a faithful text', () => expect(validateReport('حفظ يوسف سورة الناس الآيات 1 إلى 6 وسورة الفلق الآيات 1–3.', f, ALL).ok).toBe(true));
  it('accepts Arabic-Indic digits that match', () => expect(validateReport('حفظ الآيات ١ إلى ٦ من سورة الناس.', f, ALL).ok).toBe(true));
  it('rejects an invented number', () => expect(validateReport('حفظ يوسف 40 آية هذا الشهر.', f, ALL).ok).toBe(false));
  it('rejects a surah that is not in the facts', () => expect(validateReport('وأتم سورة الإخلاص بإتقان.', f, ALL).ok).toBe(false));
  it('rejects diagnosis-like words (Arabic)', () => expect(validateReport('يبدو أن لديه فرط حركة.', f, ALL).ok).toBe(false));
  it('rejects diagnosis-like words (English)', () => expect(validateReport('He may have ADHD.', f, ALL).ok).toBe(false));
  it('rejects empty and over-long text', () => { expect(validateReport('  ', f, ALL).ok).toBe(false); expect(validateReport('ا'.repeat(2000), f, ALL).ok).toBe(false); });
});

describe('Phase 3 report facts', () => {
  const surahs = [114, 113, 112].map((number) => ({ number, name_ar: names[number], name_en: String(number), verses: number === 114 ? 6 : number === 113 ? 5 : 4, juz: 30 }));
  const lessons = [
    L({ lesson_date: '2026-11-03', new_surah: 114, new_from: 1, new_to: 6 }),                       // completes An-Nas
    L({ lesson_date: '2026-11-05', new_surah: 114, new_from: 1, new_to: 6 }),                       // the same verses recorded again
    L({ lesson_date: '2026-11-10', new_surah: 113, new_from: 1, new_to: 3, lesson_revisions: [{ surah: 114, result: 'solid' }] }),
  ];
  const extra = { home: [{ surah: 114, revised_on: '2026-11-12' }], revisionDates: ['2026-11-12'], surahs,
    earned: [{ code: 'first_lesson', awarded_at: '2026-11-03T10:00:00Z' }, { code: 'old', awarded_at: '2026-09-01T10:00:00Z' }], badgeTitle: (c: string) => 'شارة ' + c };
  const f = buildFacts({ firstName: 'يوسف', start: '2026-11-01', end: '2026-11-15', today: '2026-11-20', lessons, surahName: (n) => names[n], focusLabel: (x) => x, extra });
  it('counts new verses once even when recorded twice', () => expect(f.newVerses).toBe(9));
  it('lists surahs completed inside the period', () => expect(f.completedSurahs).toEqual(['الناس']));
  it('separates revision from new memorization', () => { expect(f.revision).toEqual({ teacherSessions: 1, solid: 1, homeTicks: 1 }); expect(f.newVerses).toBe(9); });
  it('includes only badges earned inside the period', () => expect(f.achievements).toEqual(['شارة first_lesson']));
  it('suggests what to revise next from the rules', () => expect(f.nextSteps.reviseNext.length).toBeGreaterThan(0));
  it('the plain report includes next steps and a home recommendation and passes its own checks', () => {
    const txt = templateReport(f, 'ar');
    expect(txt).toContain('توصية للبيت');
    expect(validateReport(txt, f, ALL).ok).toBe(true);
    expect(validateReport(templateReport(f, 'en'), f, ALL).ok).toBe(true);
  });
  it('facts still contain no private-notes field', () => expect(JSON.stringify(f)).not.toMatch(/mistakes|observations|internal/));
});
