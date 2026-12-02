import { describe, expect, it } from 'vitest';
import { completedSurahs, coverage, versesGained } from '../src/lib/progress';
import { dueItems, neglectedItems, nextToRevise, revisionItems, revisionStats, weeklyPlan } from '../src/lib/revision';
import type { Lesson, Surah } from '../src/lib/types';

const S = (n: number, v: number): Surah => ({ number: n, name_en: 'S' + n, name_ar: 'س' + n, verses: v, juz: 30 });
const SURAHS = [S(114, 6), S(113, 5), S(112, 4), S(111, 5)];
const L = (date: string, o: Partial<Lesson> = {}): Lesson => ({ id: date + Math.random(), student_id: 's', class_id: 'c', teacher_id: 't', lesson_date: date, attendance: 'present',
  new_surah: null, new_from: null, new_to: null, recitation: null, tajweed: null, participation: null, focus_areas: [], tajweed_notes: null, strengths: null, difficulties: null,
  home_practice: null, parent_note: null, status: 'published', published_at: null, is_sample: true, lesson_revisions: [], ...o });
const TODAY = '2026-11-30';

describe('progress engine: duplicates, overlaps, absences', () => {
  const lessons = [
    L('2026-11-01', { new_surah: 114, new_from: 1, new_to: 4 }),
    L('2026-11-03', { new_surah: 114, new_from: 1, new_to: 4 }),            // exact repeat
    L('2026-11-05', { new_surah: 114, new_from: 3, new_to: 6 }),            // overlap
    L('2026-11-08', { attendance: 'absent', new_surah: 113, new_from: 1, new_to: 5 }),
    L('2026-11-10', { status: 'draft', new_surah: 112, new_from: 1, new_to: 4 }),
    L('2026-11-12', { new_surah: 113, new_from: 1, new_to: 2 }),
  ];
  it('repeats and overlaps do not inflate coverage', () => expect(coverage(lessons, TODAY).get(114)).toBe(6));
  it('absent and draft lessons add nothing', () => { expect(coverage(lessons, TODAY).get(112)).toBeUndefined(); expect(coverage(lessons, TODAY).get(113)).toBe(2); });
  it('completed surahs need every verse', () => expect(completedSurahs(lessons, SURAHS, TODAY)).toEqual([114]));
  it('verses gained inside a period are a set difference', () => {
    expect(versesGained(lessons, '2026-11-01', '2026-11-04')).toBe(4);
    expect(versesGained(lessons, '2026-11-02', '2026-11-04')).toBe(0);      // repeat only
    expect(versesGained(lessons, '2026-11-05', '2026-11-30')).toBe(2 + 2);   // verses 5,6 of 114 + 2 of 113
    expect(versesGained(lessons, '2026-10-01', '2026-11-30')).toBe(8);
  });
  it('historical progress is preserved when the window moves', () => expect(versesGained(lessons, '2026-01-01', '2026-11-04')).toBe(4));
  it('supports surahs beyond Juz Amma (data-driven)', () => {
    const big = [...SURAHS, S(2, 286)];
    expect(completedSurahs([L('2026-11-01', { new_surah: 2, new_from: 1, new_to: 286 })], big, TODAY)).toEqual([2]);
  });
  it('future-dated lessons are ignored by period progress', () => expect(versesGained([L('2027-01-01', { new_surah: 114, new_from: 1, new_to: 6 })], '2026-11-01', TODAY)).toBe(0));
});

describe('revision rules', () => {
  const taught = L('2026-11-01', { new_surah: 114, new_from: 1, new_to: 6 });
  it('only taught surahs are revisable', () => {
    const items = revisionItems([taught, L('2026-11-20', { lesson_revisions: [{ surah: 111, result: 'solid' }] })], [], SURAHS, TODAY);
    expect(items.map((i) => i.surah)).toEqual([114]);
  });
  it('never revised: due 3 days after teaching, then overdue', () => {
    const i = revisionItems([taught], [], SURAHS, TODAY)[0];
    expect(i.dueOn).toBe('2026-11-04'); expect(i.status).toBe('overdue'); expect(i.daysOverdue).toBe(26);
  });
  it('solid revision pushes the due date out by 14 days', () => {
    const i = revisionItems([taught, L('2026-11-25', { lesson_revisions: [{ surah: 114, result: 'solid' }] })], [], SURAHS, TODAY)[0];
    expect(i.dueOn).toBe('2026-12-09'); expect(i.status).toBe('ok'); expect(i.solidCount).toBe(1);
  });
  it('needs-work comes back after 3 days and ranks above a solid item', () => {
    const items = revisionItems([taught, L('2026-11-02', { new_surah: 113, new_from: 1, new_to: 5 }),
      L('2026-11-20', { lesson_revisions: [{ surah: 114, result: 'needs_work' }, { surah: 113, result: 'solid' }] })], [], SURAHS, TODAY);
    expect(items[0].surah).toBe(114);
  });
  it('a home tick counts as a lighter 7-day revision', () => {
    const i = revisionItems([taught], [{ surah: 114, revised_on: '2026-11-28' }], SURAHS, TODAY)[0];
    expect(i.lastKind).toBe('home'); expect(i.dueOn).toBe('2026-12-05'); expect(i.status).toBe('ok');
  });
  it('a home tick for a surah never taught is ignored', () => expect(revisionItems([taught], [{ surah: 112, revised_on: '2026-11-28' }], SURAHS, TODAY).map((x) => x.surah)).toEqual([114]));
  it('neglected after 30 days without any touch', () => {
    expect(neglectedItems(revisionItems([taught], [], SURAHS, '2026-12-01')).length).toBe(1);
    expect(neglectedItems(revisionItems([taught], [], SURAHS, '2026-11-30')).length).toBe(0);
    expect(neglectedItems(revisionItems([taught], [], SURAHS, '2026-11-20')).length).toBe(0);
  });
  it('future-dated records are ignored', () => expect(revisionItems([L('2026-12-25', { new_surah: 114, new_from: 1, new_to: 6 })], [], SURAHS, TODAY)).toEqual([]));
  it('draft and absent lessons teach nothing', () => expect(revisionItems([L('2026-11-01', { status: 'draft', new_surah: 114, new_from: 1, new_to: 6 }), L('2026-11-02', { attendance: 'absent', new_surah: 113, new_from: 1, new_to: 5 })], [], SURAHS, TODAY)).toEqual([]));
  it('next-to-revise lists due items first, otherwise the soonest upcoming', () => {
    const items = revisionItems([taught, L('2026-11-29', { lesson_revisions: [{ surah: 114, result: 'solid' }] })], [], SURAHS, TODAY);
    expect(dueItems(items)).toEqual([]); expect(nextToRevise(items)[0].surah).toBe(114);
  });
});

describe('weekly plan', () => {
  const lessons = [L('2026-10-01', { new_surah: 114, new_from: 1, new_to: 6 }), L('2026-10-02', { new_surah: 113, new_from: 1, new_to: 5 }),
    L('2026-10-03', { new_surah: 112, new_from: 1, new_to: 4 }), L('2026-10-04', { new_surah: 111, new_from: 1, new_to: 5 })];
  it('spreads due items over the week, at most two per day', () => {
    const plan = weeklyPlan(revisionItems(lessons, [], SURAHS, TODAY), TODAY);
    expect(plan).toHaveLength(7); expect(plan.every((d) => d.items.length <= 2)).toBe(true);
    expect(plan.flatMap((d) => d.items).sort()).toEqual([111, 112, 113, 114]);
    expect(plan[0].items.length).toBe(2);
  });
  it('is empty when nothing has been taught', () => expect(weeklyPlan([], TODAY).flatMap((d) => d.items)).toEqual([]));
  it('upcoming items are placed on their due day, not before', () => {
    const items = revisionItems([L('2026-11-26', { new_surah: 114, new_from: 1, new_to: 6 })], [], SURAHS, TODAY);   // due 11-29 => already due
    const items2 = revisionItems([L('2026-11-30', { new_surah: 114, new_from: 1, new_to: 6 })], [], SURAHS, TODAY);  // due 12-03
    expect(weeklyPlan(items, TODAY)[0].items).toEqual([114]);
    expect(weeklyPlan(items2, TODAY)[3].items).toEqual([114]);
  });
});

describe('revision stats', () => {
  const lessons = [L('2026-11-10', { lesson_revisions: [{ surah: 114, result: 'solid' }, { surah: 113, result: 'solid' }, { surah: 112, result: 'needs_work' }] }), L('2026-10-01', { lesson_revisions: [{ surah: 114, result: 'solid' }] })];
  it('counts completed revision sessions inside the period only', () => {
    const s = revisionStats(lessons, [{ surah: 114, revised_on: '2026-11-12' }], ['2026-11-12', '2026-11-13'], '2026-11-01', '2026-11-30');
    expect(s).toEqual({ teacherSessions: 3, homeTicks: 1, revisionDays: 2, solidPct: 67 });
  });
  it('shows no percentage when there are too few results', () => expect(revisionStats(lessons, [], [], '2026-10-01', '2026-10-31').solidPct).toBeNull());
});

import { badgeProgress, weekIndex } from '../src/lib/progress';
describe('badge progress mirrors the database', () => {
  it('consecutive weeks (Saturday to Friday)', () => {
    const lessons = ['2026-11-07', '2026-11-14', '2026-11-21'].map((d) => L(d));
    const p = badgeProgress({ lessons, surahs: SURAHS, revisionDates: [], missions: [], today: TODAY });
    expect(p.consistent_4w).toEqual({ have: 3, need: 4 });
    expect(p.five_lessons).toEqual({ have: 3, need: 5 });
  });
  it('week index matches the database formula', () => { expect(weekIndex('2000-01-01')).toBe(0); expect(weekIndex('2000-01-07')).toBe(0); expect(weekIndex('2000-01-08')).toBe(1); });
  it('five revision days in a week', () => {
    const p = badgeProgress({ lessons: [], surahs: SURAHS, revisionDates: ['2026-11-28', '2026-11-29', '2026-11-30'], missions: [], today: TODAY });
    expect(p.revision_5_of_7.have).toBe(3);
  });
});
