// All reads of student records go through here, so every screen gets the same shape.
import { supabase } from './supabase';
import { must } from './hooks';
import type { ClassRow, Lesson, Mission, Profile, Student } from './types';
import { addDays, todayStr } from './dates';

export const LESSON_COLS =
  '*, lesson_revisions(surah, result)';

export async function loadStudentBundle(studentId: string) {
  const [student, lessons, logs, missions, ach, homeRows] = await Promise.all([
    supabase.from('students').select('*').eq('id', studentId).maybeSingle(),
    supabase.from('lessons').select(LESSON_COLS).eq('student_id', studentId).order('lesson_date', { ascending: false }),
    supabase.from('revision_logs').select('log_date').eq('student_id', studentId),
    supabase.from('weekly_missions').select('*, mission_checkins(checkin_date)').eq('student_id', studentId).order('created_at'),
    supabase.from('student_achievements').select('code, awarded_at').eq('student_id', studentId),
    supabase.from('home_revisions').select('surah, revised_on').eq('student_id', studentId),
  ]);
  const s = must(student) as Student | null;
  if (!s) throw new Error('Student not found');
  // Second line of defence: the database already refuses future-dated records, but if one ever got in,
  // it must not count towards progress. One day of tolerance covers a parent's phone being in another time zone.
  const limit = addDays(todayStr(), 1);
  const lessonRows = (must(lessons) as Lesson[]).filter((l) => l.lesson_date <= limit);
  // Teacher names for the lessons (a parent may read only the teachers of their own children).
  const teacherIds = [...new Set(lessonRows.map((l) => l.teacher_id))];
  let teachers: Pick<Profile, 'id' | 'full_name'>[] = [];
  if (teacherIds.length) teachers = (must(await supabase.from('profiles').select('id, full_name').in('id', teacherIds)) as typeof teachers) ?? [];
  const cls = must(await supabase.from('class_students').select('classes(id, name, schedule, teacher_id)').eq('student_id', studentId)) as unknown as { classes: ClassRow | null }[];
  return {
    student: s,
    lessons: lessonRows,
    revisionDates: (must(logs) as { log_date: string }[]).map((r) => r.log_date).filter((d) => d <= limit),
    missions: must(missions) as Mission[],
    achievements: must(ach) as { code: string; awarded_at: string }[],
    home: (must(homeRows) as { surah: number; revised_on: string }[]).filter((h) => h.revised_on <= limit),
    teachers: new Map(teachers.map((t) => [t.id, t.full_name])),
    classes: cls.map((c) => c.classes).filter(Boolean) as ClassRow[],
  };
}
export type StudentBundle = Awaited<ReturnType<typeof loadStudentBundle>>;
