import { describe, expect, it } from 'vitest';
import { bestStreak, buildJourney, coverage, levelOf, monthAttendance, nextVerse, skill, stars, streak, weeklyRetention } from '../src/lib/progress';
import { addDays, weekStart } from '../src/lib/dates';
import type { Lesson, Surah } from '../src/lib/types';

const surahs: Surah[] = [
  { number: 114, name_en: 'An-Nas', name_ar: 'الناس', verses: 6, juz: 30 },
  { number: 113, name_en: 'Al-Falaq', name_ar: 'الفلق', verses: 5, juz: 30 },
  { number: 112, name_en: 'Al-Ikhlas', name_ar: 'الإخلاص', verses: 4, juz: 30 },
];
const lesson = (o: Partial<Lesson>): Lesson => ({
  id: Math.random().toString(), student_id: 's', class_id: null, teacher_id: 't', lesson_date: '2026-11-17',
  attendance: 'present', new_surah: null, new_from: null, new_to: null, recitation: null, tajweed: null,
  participation: null, focus_areas: [], tajweed_notes: null, strengths: null, difficulties: null,
  home_practice: null, parent_note: null, status: 'published', published_at: null, is_sample: false, ...o,
});

describe('coverage and journey', () => {
  it('merges overlapping ranges instead of double counting', () => {
    const c = coverage([
      lesson({ new_surah: 114, new_from: 1, new_to: 3 }),
      lesson({ new_surah: 114, new_from: 2, new_to: 4 }),
      lesson({ new_surah: 114, new_from: 6, new_to: 6 }),
    ], '2026-12-31');
    expect(c.get(114)).toBe(5); // verses 1-4 and 6
  });
  it('ignores drafts, absences and excused lessons', () => {
    const c = coverage([
      lesson({ new_surah: 114, new_from: 1, new_to: 6, status: 'draft' }),
      lesson({ new_surah: 113, new_from: 1, new_to: 5, attendance: 'excused' }),
    ], '2026-12-31');
    expect(c.size).toBe(0);
  });
  it('marks done, current and ahead along the reverse path', () => {
    const c = coverage([lesson({ new_surah: 114, new_from: 1, new_to: 6 }), lesson({ new_surah: 113, new_from: 1, new_to: 2 })], '2026-12-31');
    const j = buildJourney(surahs, c);
    expect(j.map((x) => x.state)).toEqual(['done', 'current', 'ahead']);
    expect(j[1].covered).toBe(2);
  });
  it('suggests the first verse not yet taught', () => {
    const ls = [lesson({ new_surah: 113, new_from: 1, new_to: 2 })];
    expect(nextVerse(ls, surahs[1], '2026-12-31')).toBe(3);
    expect(nextVerse([], surahs[1], '2026-12-31')).toBe(1);
  });
});

describe('stars and streaks', () => {
  it('adds real activity only', () => {
    expect(stars({ verses: 53, attendedLessons: 12, revisionDays: 12, missionStars: 10 })).toBe(212);
    expect(levelOf(212)).toEqual({ level: 3, into: 12 });
    expect(stars({ verses: 0, attendedLessons: 0, revisionDays: 0, missionStars: 0 })).toBe(0);
  });
  it('counts a streak from today or yesterday', () => {
    const t = '2026-11-19';
    expect(streak(['2026-11-19', '2026-11-18', '2026-11-17'], t)).toBe(3);
    expect(streak(['2026-11-18', '2026-11-17'], t)).toBe(2);
    expect(streak(['2026-11-16'], t)).toBe(0);
    expect(bestStreak(['2026-11-01', '2026-11-02', '2026-11-05', '2026-11-06', '2026-11-07'])).toBe(3);
  });
});

describe('dates', () => {
  it('weeks start on Saturday', () => {
    expect(weekStart('2026-11-19')).toBe('2026-11-14'); // Thursday -> previous Saturday
    expect(weekStart('2026-11-14')).toBe('2026-11-14');
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
  });
});

describe('retention, skills, attendance', () => {
  it('computes weekly share recited without help', () => {
    const r = weeklyRetention([
      lesson({ lesson_date: '2026-11-17', lesson_revisions: [{ surah: 1, result: 'solid' }, { surah: 2, result: 'some_help' }] }),
      lesson({ lesson_date: '2026-11-19', lesson_revisions: [{ surah: 3, result: 'solid' }, { surah: 4, result: 'solid' }] }),
      lesson({ lesson_date: '2026-11-10', lesson_revisions: [{ surah: 3, result: 'needs_work' }] }),
    ]);
    expect(r).toHaveLength(2);
    expect(r[1].pct).toBe(75);
    expect(r[0].pct).toBe(0);
  });
  it('returns null for a skill the teacher never rated', () => {
    expect(skill([lesson({})], 'tajweed')).toBeNull();
    expect(skill([lesson({ tajweed: 3 }), lesson({ tajweed: 3 })], 'tajweed')?.level).toBe('strong');
    expect(skill([lesson({ tajweed: 1 })], 'tajweed')?.level).toBe('starting');
  });
  it('summarises a month', () => {
    const a = monthAttendance([
      lesson({ lesson_date: '2026-11-03' }), lesson({ lesson_date: '2026-11-05', attendance: 'late' }),
      lesson({ lesson_date: '2026-11-12', attendance: 'excused' }), lesson({ lesson_date: '2026-10-29' }),
    ], '2026-11');
    expect(a).toMatchObject({ total: 3, attended: 2, excused: 1, absent: 0 });
  });
});

import { draftParentNote } from '../src/lib/draft';
describe('parent note draft', () => {
  const base = { lang: 'en' as const, studentFirstName: 'Yusuf', attendance: 'present' as const, revised: [], focus: [], strengths: '', difficulties: '', home: '' };
  it('uses only what the teacher entered', () => {
    const t = draftParentNote({ ...base, newSurah: 'Al-Humazah', newFrom: 1, newTo: 5, revised: ['Al-Ikhlas', 'Al-Fil'], focus: ['Stretching vowels'], home: 'Recite twice a day' });
    expect(t).toContain('Al-Humazah, verses 1–5');
    expect(t).toContain('Al-Ikhlas and Al-Fil');
    expect(t).toContain('Stretching vowels');
    expect(t).not.toMatch(/great|excellent|wonderful|doing well/i);
  });
  it('says nothing about progress when there is nothing entered', () => {
    expect(draftParentNote(base)).toBe('');
  });
  it('only mentions the absence when the child was absent', () => {
    const t = draftParentNote({ ...base, attendance: 'excused', newSurah: 'X', newFrom: 1, newTo: 2 });
    expect(t).toContain('was not at today');
    expect(t).not.toContain('memorized');
  });
});

describe('future-dated lessons are excluded everywhere', () => {
  const today = '2026-11-20';
  const ls = [
    lesson({ lesson_date: '2026-11-18', new_surah: 114, new_from: 1, new_to: 3 }),
    lesson({ lesson_date: '2026-11-25', new_surah: 114, new_from: 4, new_to: 6 }),   // future
    lesson({ lesson_date: '2026-11-26', new_surah: 113, new_from: 1, new_to: 5 }),   // future
  ];
  it('coverage ignores lessons after today', () => {
    const c = coverage(ls, today);
    expect(c.get(114)).toBe(3);
    expect(c.has(113)).toBe(false);
  });
  it('coverage counts a lesson dated exactly today', () => {
    expect(coverage([lesson({ lesson_date: today, new_surah: 114, new_from: 1, new_to: 6 })], today).get(114)).toBe(6);
  });
  it('buildJourney does not mark a surah done from a future lesson', () => {
    const j = buildJourney(surahs, coverage(ls, today));
    expect(j.find((x) => x.surah.number === 114)).toMatchObject({ covered: 3, state: 'current' });
    expect(j.find((x) => x.surah.number === 113)?.covered).toBe(0);
  });
  it('nextVerse ignores future lessons', () => {
    expect(nextVerse(ls, surahs[0], today)).toBe(4);
  });
  it('the same data counts once the date arrives', () => {
    expect(coverage(ls, '2026-11-30').get(114)).toBe(6);
  });
});
