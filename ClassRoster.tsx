import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAsync, must } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Avatar, Card, Empty, ErrorNote, Spinner } from '../../components/ui';
import { addDays, fmtDate, parse, todayStr, weekdayNames } from '../../lib/dates';
import type { Attendance, ClassRow, Student } from '../../lib/types';
import type { StrKey } from '../../lib/strings';
import { hhmm, type SessionRow } from './AdminClasses';

interface L { student_id: string; lesson_date: string; attendance: Attendance; status: string; }

export function ClassRoster() {
  const { classId = '' } = useParams();
  const { t, lang } = useI18n();
  const [date, setDate] = useState(todayStr());
  const { data, error, loading } = useAsync(async () => {
    const cls = must(await supabase.from('classes').select('*').eq('id', classId).maybeSingle()) as ClassRow | null;
    if (!cls) throw new Error('Student not found');
    const cs = must(await supabase.from('class_students').select('student_id').eq('class_id', classId)) as { student_id: string }[];
    const ids = cs.map((x) => x.student_id);
    const students = ids.length ? (must(await supabase.from('students').select('*').in('id', ids).eq('active', true).order('full_name')) as Student[]) : [];
    const since = addDays(todayStr(), -30);
    const lessons = ids.length ? (must(await supabase.from('lessons').select('student_id, lesson_date, attendance, status').in('student_id', ids).gte('lesson_date', since).lte('lesson_date', todayStr())) as L[]) : [];
    const sessions = must(await supabase.from('class_sessions').select('id, class_id, weekday, starts_at, ends_at').eq('class_id', classId).order('starts_at')) as SessionRow[];
    const teacher = cls.teacher_id ? (must(await supabase.from('profiles').select('full_name').eq('id', cls.teacher_id).maybeSingle()) as { full_name: string } | null) : null;
    return { cls, students, lessons, sessions, teacher };
  }, [classId]);

  if (error) return <ErrorNote message={error} />;
  if (loading || !data) return <Spinner />;
  const days = weekdayNames(lang);
  const wd = parse(date).getDay();
  const todays = data.sessions.filter((s) => s.weekday === wd);
  const recorded = data.students.filter((s) => data.lessons.some((l) => l.student_id === s.id && l.lesson_date === date)).length;

  return (
    <div className="stack-lg">
      <div className="row-between"><Link to="/admin/classes">← {t('back')}</Link></div>
      <div><h1>{t('ros.title')}: {data.cls.name}</h1>
        <p className="muted">{data.teacher?.full_name ?? t('cls.noTeacherTag')}{data.cls.schedule ? ` · ${data.cls.schedule}` : ''}</p></div>
      <Card>
        <div className="inline-form">
          <div className="field"><label htmlFor="rd">{t('ros.date')}</label><input id="rd" type="date" max={todayStr()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>
          <p className="small muted">{fmtDate(date, lang)} · {t('ros.recorded', { done: recorded, total: data.students.length })}</p>
        </div>
        <div className="small">{t('ros.sessionsToday')}: {todays.length ? todays.map((s) => <span key={s.id} className="chip chip-ok" dir="ltr" style={{ marginInlineEnd: 6 }}>{days[s.weekday]} {hhmm(s.starts_at)}–{hhmm(s.ends_at)}</span>) : <span className="muted">{t('ros.noSessionToday')}</span>}</div>
      </Card>
      <Card title={t('classes.members')} aside={data.students.length}>
        {data.students.length === 0 ? <Empty>{t('cls.noStudents')}</Empty> : (
          <div className="items">
            {data.students.map((s) => {
              const day = data.lessons.find((l) => l.student_id === s.id && l.lesson_date === date);
              const mine = data.lessons.filter((l) => l.student_id === s.id);
              const came = mine.filter((l) => l.attendance === 'present' || l.attendance === 'late').length;
              return (
                <article key={s.id} className="item">
                  <div className="item-head">
                    <div className="who-block"><Avatar kind={s.avatar} size={36} /><strong>{s.full_name}</strong></div>
                    <span className={`att-dot att-${day ? day.attendance : 'none'}`}>{day ? t(`att.${day.attendance}` as StrKey) : t('ros.notRecorded')}{day && day.status === 'draft' ? ` (${t('ov.statusDraft')})` : ''}</span>
                  </div>
                  <div className="small muted">{t('ros.rate')}: {mine.length ? `${came}/${mine.length}` : '—'}</div>
                  <div className="item-actions"><Link className="btn btn-line" to={`/admin/student/${s.id}`}>{t('student.progress')}</Link></div>
                </article>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
