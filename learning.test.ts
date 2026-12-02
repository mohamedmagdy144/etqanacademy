import { describe, expect, it } from 'vitest';
import { learningProfile } from '../src/lib/learning';
import type { Lesson } from '../src/lib/types';

const L = (date: string, o: Partial<Lesson> = {}): Lesson => ({ id: date + Math.random(), student_id: 's', class_id: 'c', teacher_id: 't', lesson_date: date, attendance: 'present',
  new_surah: null, new_from: null, new_to: null, recitation: null, tajweed: null, participation: null, focus_areas: [], tajweed_notes: null, strengths: null, difficulties: null,
  home_practice: null, parent_note: null, status: 'published', published_at: null, is_sample: true, lesson_revisions: [], ...o });
const TODAY = '2026-11-30';
const m = (p: ReturnType<typeof learningProfile>, k: string) => p.measures.find((x) => x.key === k)!;

describe('learning profile', () => {
  it('one lesson is never enough to draw a conclusion', () => {
    const p = learningProfile([L('2026-11-25', { recitation: 3, participation: 3 })], [], TODAY);
    for (const k of ['recitation', 'participation', 'attendance', 'revision']) expect(m(p, k).trend).toBe('insufficient');
  });
  it('shows growth only when the recent average is clearly above the previous one', () => {
    const lessons = [L('2026-10-10', { recitation: 1 }), L('2026-10-17', { recitation: 2 }), L('2026-11-10', { recitation: 3 }), L('2026-11-20', { recitation: 3 })];
    const x = m(learningProfile(lessons, [], TODAY), 'recitation');
    expect(x.trend).toBe('growing'); expect(x.recent).toBe(3); expect(x.previous).toBe(1.5);
  });
  it('small movements are steady, not growth or decline', () => {
    const lessons = [L('2026-10-10', { tajweed: 2 }), L('2026-10-17', { tajweed: 2 }), L('2026-11-10', { tajweed: 2 }), L('2026-11-20', { tajweed: 2 })];
    expect(m(learningProfile(lessons, [], TODAY), 'tajweed').trend).toBe('steady');
  });
  it('a lower recent level is described as "more support may help", never as a label', () => {
    const lessons = [L('2026-10-10', { participation: 3 }), L('2026-10-17', { participation: 3 }), L('2026-11-10', { participation: 1 }), L('2026-11-20', { participation: 1 })];
    expect(m(learningProfile(lessons, [], TODAY), 'participation').trend).toBe('support');
    expect(JSON.stringify(learningProfile(lessons, [], TODAY))).not.toMatch(/talent|intelligen|gifted|slow|weak|disorder/i);
  });
  it('draft lessons and future dates are ignored', () => {
    const lessons = [L('2026-11-10', { status: 'draft', recitation: 1 }), L('2026-11-10', { recitation: 3 }), L('2026-11-12', { recitation: 3 }), L('2027-02-01', { recitation: 1 })];
    expect(m(learningProfile(lessons, [], TODAY), 'recitation').recent).toBe(3);
  });
  it('excused absences do not count against attendance; unexcused ones do', () => {
    const lessons = [L('2026-11-03'), L('2026-11-10'), L('2026-11-17', { attendance: 'excused' }), L('2026-11-24', { attendance: 'absent' })];
    expect(m(learningProfile(lessons, [], TODAY), 'attendance').recent).toBe(67);
  });
  it('consistency counts weeks with a lesson or a revision day, out of four', () => {
    const lessons = [L('2026-11-03'), L('2026-11-24')];
    const p = learningProfile(lessons, ['2026-11-12', '2026-11-13'], TODAY);
    expect(m(p, 'consistency').recent).toBe(3);
  });
  it('collects only the teachers own words for strengths and attention notes', () => {
    const p = learningProfile([L('2026-11-20', { strengths: 'قراءة واثقة', difficulties: 'نعمل على المد', focus_areas: ['madd'] }), L('2026-11-24', { strengths: 'قراءة واثقة', focus_areas: ['madd', 'pace'] })], [], TODAY);
    expect(p.strengths).toEqual(['قراءة واثقة']); expect(p.attentionNotes).toEqual(['نعمل على المد']);
    expect(p.supportAreas[0]).toEqual({ area: 'madd', times: 2 });
  });
  it('revision performance needs at least three results', () => {
    const two = learningProfile([L('2026-11-20', { lesson_revisions: [{ surah: 114, result: 'solid' }, { surah: 113, result: 'solid' }] })], [], TODAY);
    expect(m(two, 'revision').trend).toBe('insufficient');
    const four = learningProfile([L('2026-11-20', { lesson_revisions: [{ surah: 114, result: 'solid' }, { surah: 113, result: 'solid' }, { surah: 112, result: 'solid' }, { surah: 111, result: 'needs_work' }] })], [], TODAY);
    expect(m(four, 'revision').recent).toBe(75);
  });
});
