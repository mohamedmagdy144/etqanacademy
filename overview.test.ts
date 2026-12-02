import { describe, it, expect } from 'vitest';
import { buildOverview, type OvInput } from '../src/lib/overview';

const today = '2026-11-22';
const base: OvInput = {
  today, students: [], classes: [], classStudents: [], parentLinks: [], lessons: [], revisions: [], revisionLogs: [], teachers: [], pending: 0,
};
const L = (o: Partial<OvInput['lessons'][number]> & { id: string }) => ({
  student_id: 's1', class_id: 'c1', teacher_id: 't1', lesson_date: '2026-11-20', attendance: 'present' as const,
  new_surah: 114, new_from: 1, new_to: 6, status: 'published' as const, created_at: '2026-11-20T10:00:00Z', ...o,
});

describe('overview with no records', () => {
  it('shows nothing invented', () => {
    const o = buildOverview(base);
    expect(o.activeStudents).toBe(0);
    expect(o.attendanceToday.pct).toBeNull();
    expect(o.attendanceMonth.pct).toBeNull();
    expect(o.verses).toBe(0);
    expect(o.recent).toEqual([]);
    expect(o.resultsTotal).toBe(0);
    expect(o.weeks.every((w) => w.verses === 0)).toBe(true);
  });
});

describe('overview with fictional records', () => {
  const inp: OvInput = {
    ...base, pending: 2,
    students: [{ id: 's1', full_name: 'Fictional A', active: true }, { id: 's2', full_name: 'Fictional B', active: true }, { id: 's3', full_name: 'Gone', active: false }],
    classes: [{ id: 'c1', name: 'Class 1', schedule: 'Sat', teacher_id: 't1' }, { id: 'c2', name: 'Class 2', schedule: null, teacher_id: null }],
    classStudents: [{ class_id: 'c1', student_id: 's1' }, { class_id: 'c1', student_id: 's2' }],
    parentLinks: [{ student_id: 's1' }],
    teachers: [{ id: 't1', full_name: 'Teacher One' }],
    lessons: [
      L({ id: 'a', lesson_date: today, created_at: '2026-11-22T08:00:00Z' }),
      L({ id: 'b', student_id: 's2', lesson_date: today, attendance: 'absent', new_surah: null, new_from: null, new_to: null, created_at: '2026-11-22T09:00:00Z' }),
      L({ id: 'd', lesson_date: '2026-11-10', status: 'draft', new_surah: 113, new_from: 1, new_to: 5 }),
      L({ id: 'future', lesson_date: '2026-12-30', new_surah: 112, new_from: 1, new_to: 4, created_at: '2026-11-22T11:00:00Z' }),
    ],
    revisions: [{ lesson_id: 'a', result: 'solid' }, { lesson_id: 'a', result: 'needs_work' }, { lesson_id: 'd', result: 'solid' }],
    revisionLogs: [{ student_id: 's1', log_date: '2026-11-21' }, { student_id: 's1', log_date: '2026-11-20' }],
  };
  const o = buildOverview(inp);

  it('counts only active students', () => expect(o.activeStudents).toBe(2));
  it('attendance today is present / recorded', () => expect(o.attendanceToday).toEqual({ recorded: 2, present: 1, pct: 50 }));
  it('a future-dated lesson never counts', () => {
    expect(o.recent.find((r) => r.id === 'future')).toBeUndefined();
    expect(o.verses).toBe(6); // only 114:1-6; the draft and the future lesson add nothing
  });
  it('verses per week come from published, attended lessons', () => expect(o.weeks.reduce((a, w) => a + w.verses, 0)).toBe(6));
  it('revision results ignore drafts', () => expect(o.results).toEqual({ solid: 1, some_help: 0, needs_work: 1 }));
  it('home revision is counted for the last 7 days', () => expect(o.revisionWeek).toEqual({ days: 2, students: 1 }));
  it('class status reflects recorded attendance', () => {
    expect(o.classesToday.find((c) => c.id === 'c1')).toMatchObject({ members: 2, done: 2, state: 'complete', teacher: 'Teacher One' });
    expect(o.classesToday.find((c) => c.id === 'c2')?.state).toBe('empty');
  });
  it('attention list is derived from records', () => {
    expect(o.attention).toMatchObject({ pending: 2, drafts: 1, classesNoTeacher: 1, studentsNoClass: 0, studentsNoParent: 1, silentCount: 0 });
  });
  it('recent activity is newest first', () => expect(o.recent.map((r) => r.id)).toEqual(['b', 'a', 'd']));
  it('flags students with no attendance in 14 days', () => {
    const p = buildOverview({ ...inp, lessons: [L({ id: 'old', lesson_date: '2026-10-01' })] });
    expect(p.attention.silentCount).toBe(2);
  });
});
