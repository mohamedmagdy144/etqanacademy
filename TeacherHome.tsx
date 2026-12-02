import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAsync, must } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Avatar, Card, Empty, ErrorNote, SampleTag, Spinner } from '../../components/ui';
import { fmtDate, todayStr } from '../../lib/dates';
import type { ClassRow, Student } from '../../lib/types';

export function TeacherHome() {
  const { t, lang } = useI18n();
  const today = todayStr();
  const { data, error, loading } = useAsync(async () => {
    const students = must(await supabase.from('students').select('*').eq('active', true).order('full_name')) as Student[];
    const classes = must(await supabase.from('classes').select('*, class_students(student_id)').order('name')) as (ClassRow & { class_students: { student_id: string }[] })[];
    const lessons = students.length
      ? (must(await supabase.from('lessons').select('student_id, lesson_date, status').order('lesson_date', { ascending: false }).limit(500)) as { student_id: string; lesson_date: string; status: string }[])
      : [];
    return { students, classes, lessons };
  }, []);

  if (error) return <ErrorNote message={error} />;
  if (loading || !data) return <Spinner />;
  const drafts = data.lessons.filter((l) => l.status === 'draft').length;

  return (
    <div className="stack-lg">
      <div className="row-between"><h1>{t('teacher.title')}</h1>{drafts > 0 && <span className="chip chip-warn">{t('teacher.drafts', { n: drafts })}</span>}</div>
      {data.students.length === 0 && <Card><Empty>{t('teacher.none')}</Empty></Card>}
      {data.classes.map((c) => {
        const members = data.students.filter((s) => c.class_students.some((m) => m.student_id === s.id));
        if (!members.length) return null;
        return (
          <Card key={c.id} title={<>{c.name} <SampleTag show={c.is_sample} /></>} aside={c.schedule}>
            <div className="grid-auto">
              {members.map((s) => {
                const mine = data.lessons.filter((l) => l.student_id === s.id);
                const last = mine[0];
                const doneToday = mine.some((l) => l.lesson_date === today && l.status === 'published');
                const draftToday = mine.some((l) => l.lesson_date === today && l.status === 'draft');
                return (
                  <div key={s.id} className="stack" style={{ gap: 10, padding: 14, background: 'var(--bg)', borderRadius: 10 }}>
                    <div className="row"><Avatar kind={s.avatar} size={44} /><div><strong>{s.full_name}</strong><div><SampleTag show={s.is_sample} /></div></div></div>
                    <div className="small muted">{last ? t('teacher.last', { d: fmtDate(last.lesson_date, lang) }) : t('teacher.never')}</div>
                    {doneToday && <span className="chip chip-ok" style={{ alignSelf: 'flex-start' }}>{t('teacher.today')}</span>}
                    {draftToday && <span className="chip chip-warn" style={{ alignSelf: 'flex-start' }}>{t('form.isDraft')}</span>}
                    <div className="row">
                      <Link className="btn" to={`/teacher/${s.id}/lesson`}>{t('teacher.record')}</Link>
                      <Link className="btn btn-line" to={`/teacher/${s.id}`}>{t('student.progress')}</Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
