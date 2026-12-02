// Calculates the admin Overview from real records only. No records means no numbers (null / empty lists).
import { addDays, weekStart } from './dates';
import { coverage } from './progress';
import type { Lesson } from './types';

export interface OvStudent { id: string; full_name: string; active: boolean }
export interface OvClass { id: string; name: string; schedule: string | null; teacher_id: string | null }
export interface OvLesson {
  id: string; student_id: string; class_id: string | null; teacher_id: string; lesson_date: string;
  attendance: 'present' | 'absent' | 'excused' | 'late'; new_surah: number | null; new_from: number | null; new_to: number | null;
  status: 'draft' | 'published'; created_at: string;
}
export interface OvInput {
  today: string;
  students: OvStudent[];
  classes: OvClass[];
  classStudents: { class_id: string; student_id: string }[];
  parentLinks: { student_id: string }[];
  lessons: OvLesson[];
  revisions: { lesson_id: string; result: 'solid' | 'some_help' | 'needs_work' }[];
  revisionLogs: { student_id: string; log_date: string }[];
  teachers: { id: string; full_name: string }[];
  pending: number;
}

const here = (l: OvLesson) => l.attendance === 'present' || l.attendance === 'late';
const verseCount = (l: OvLesson) => (l.new_from != null && l.new_to != null && l.new_surah != null ? l.new_to - l.new_from + 1 : 0);

export function buildOverview(inp: OvInput) {
  const { today } = inp;
  // Second line of defence: a record dated in the future never counts (the database refuses them too).
  const lessons = inp.lessons.filter((l) => l.lesson_date <= addDays(today, 1));
  const active = inp.students.filter((s) => s.active);
  const activeIds = new Set(active.map((s) => s.id));
  const name = new Map(inp.students.map((s) => [s.id, s.full_name]));
  const teacherName = new Map(inp.teachers.map((t) => [t.id, t.full_name]));

  // --- attendance today and this month
  const todays = lessons.filter((l) => l.lesson_date === today);
  const rate = (list: OvLesson[]) => (list.length ? Math.round((list.filter(here).length / list.length) * 100) : null);
  const month = today.slice(0, 7);
  const monthLessons = lessons.filter((l) => l.lesson_date.startsWith(month));
  const attendanceToday = { recorded: todays.length, present: todays.filter(here).length, pct: rate(todays) };

  // --- classes today: how many of the class's students have attendance recorded today
  const membersOf = new Map<string, Set<string>>();
  for (const cs of inp.classStudents) {
    if (!activeIds.has(cs.student_id)) continue;
    (membersOf.get(cs.class_id) ?? membersOf.set(cs.class_id, new Set()).get(cs.class_id)!).add(cs.student_id);
  }
  const classesToday = inp.classes.map((c) => {
    const members = membersOf.get(c.id) ?? new Set<string>();
    const done = new Set(todays.filter((l) => members.has(l.student_id)).map((l) => l.student_id)).size;
    const state: 'empty' | 'none' | 'partial' | 'complete' = members.size === 0 ? 'empty' : done === 0 ? 'none' : done < members.size ? 'partial' : 'complete';
    return { id: c.id, name: c.name, schedule: c.schedule, teacher: c.teacher_id ? teacherName.get(c.teacher_id) ?? null : null, members: members.size, done, state };
  });

  // --- learning progress
  const byStudent = new Map<string, OvLesson[]>();
  for (const l of lessons) (byStudent.get(l.student_id) ?? byStudent.set(l.student_id, []).get(l.student_id)!).push(l);
  let verses = 0;
  for (const [sid, list] of byStudent) {
    if (!activeIds.has(sid)) continue;
    for (const n of coverage(list as unknown as Lesson[], today).values()) verses += n;
  }
  const weeks: { start: string; verses: number }[] = [];
  const thisWeek = weekStart(today);
  for (let i = 7; i >= 0; i--) weeks.push({ start: addDays(thisWeek, -7 * i), verses: 0 });
  for (const l of lessons) {
    if (l.status !== 'published' || !here(l)) continue;
    const w = weeks.find((x) => x.start === weekStart(l.lesson_date));
    if (w) w.verses += verseCount(l);
  }
  const recent30 = new Map(lessons.filter((l) => l.status === 'published' && l.lesson_date > addDays(today, -30)).map((l) => [l.id, l]));
  const results = { solid: 0, some_help: 0, needs_work: 0 };
  for (const r of inp.revisions) if (recent30.has(r.lesson_id)) results[r.result]++;
  const resultsTotal = results.solid + results.some_help + results.needs_work;
  const logsWeek = inp.revisionLogs.filter((r) => r.log_date > addDays(today, -7) && r.log_date <= today);
  const revisionWeek = { days: logsWeek.length, students: new Set(logsWeek.map((r) => r.student_id)).size };

  // --- needs attention
  const inClass = new Set(inp.classStudents.map((c) => c.student_id));
  const linked = new Set(inp.parentLinks.map((p) => p.student_id));
  const recentSeen = new Set(lessons.filter((l) => l.lesson_date > addDays(today, -14)).map((l) => l.student_id));
  const silent = active.filter((s) => inClass.has(s.id) && !recentSeen.has(s.id));
  const attention = {
    pending: inp.pending,
    drafts: lessons.filter((l) => l.status === 'draft').length,
    silentCount: silent.length,
    silentNames: silent.slice(0, 4).map((s) => s.full_name),
    classesNoTeacher: inp.classes.filter((c) => !c.teacher_id).length,
    studentsNoClass: active.filter((s) => !inClass.has(s.id)).length,
    studentsNoParent: active.filter((s) => !linked.has(s.id)).length,
  };

  // --- recent activity (latest records entered)
  const recent = [...lessons].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8).map((l) => ({
    id: l.id, student: name.get(l.student_id) ?? '—', teacher: teacherName.get(l.teacher_id) ?? '—',
    date: l.lesson_date, attendance: l.attendance, status: l.status, verses: verseCount(l),
  }));

  // --- teacher workload this month
  const workload = inp.teachers.map((t) => ({
    id: t.id, name: t.full_name,
    published: monthLessons.filter((l) => l.teacher_id === t.id && l.status === 'published').length,
    drafts: monthLessons.filter((l) => l.teacher_id === t.id && l.status === 'draft').length,
  }));

  return {
    activeStudents: active.length, teachers: inp.teachers.length, classes: inp.classes.length,
    attendanceToday, attendanceMonth: { recorded: monthLessons.length, pct: rate(monthLessons) },
    classesToday, verses, weeks, results, resultsTotal, revisionWeek, attention, recent, workload,
    totalRecords: lessons.length,
  };
}
export type Overview = ReturnType<typeof buildOverview>;
