import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAsync, must } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useRef_ } from '../../lib/data';
import { Avatar, Card, Empty, ErrorNote, SampleTag, Spinner } from '../../components/ui';
import { fmtDate } from '../../lib/dates';
import type { Announcement, Lesson, Student } from '../../lib/types';

export function ParentHome() {
  const { t, lang } = useI18n();
  const { surahName } = useRef_();
  const { data, error, loading } = useAsync(async () => {
    const students = must(await supabase.from('students').select('*').order('full_name')) as Student[];
    const lessons = students.length
      ? (must(await supabase.from('lessons').select('student_id, lesson_date, attendance, new_surah, new_from, new_to, status')
          .eq('status', 'published').order('lesson_date', { ascending: false }).limit(60)) as unknown as Lesson[])
      : [];
    const news = must(await supabase.from('announcements').select('*').order('created_at', { ascending: false }).limit(5)) as Announcement[];
    return { students, lessons, news };
  }, []);

  if (error) return <ErrorNote message={error} />;
  if (loading || !data) return <Spinner />;
  const last = (id: string) => data.lessons.find((l) => l.student_id === id);

  return (
    <div className="stack-lg">
      <h1>{t('parent.title')}</h1>
      {data.students.length === 0 ? <Card><Empty>{t('parent.none')}</Empty></Card> : (
        <div className="grid-auto">
          {data.students.map((s) => {
            const l = last(s.id);
            return (
              <Card key={s.id}>
                <div className="row"><Avatar kind={s.avatar} /><div><h2>{s.full_name}</h2><SampleTag show={s.is_sample} /></div></div>
                <p className="small muted">
                  {l ? `${t('parent.lastLesson')}: ${fmtDate(l.lesson_date, lang)}${l.new_surah ? ` · ${surahName(l.new_surah)} ${l.new_from}–${l.new_to}` : ''}` : t('parent.noLessons')}
                </p>
                <Link className="btn" to={`/parent/${s.id}`}>{t('parent.open')}</Link>
              </Card>
            );
          })}
        </div>
      )}
      {data.news.length > 0 && (
        <Card title={t('announce.title')}>
          {data.news.map((a) => (
            <div key={a.id} className="lesson">
              <strong>{a.title} <SampleTag show={a.is_sample} /></strong>
              <p className="small">{a.body}</p>
              <span className="small muted">{fmtDate(a.created_at.slice(0, 10), lang)}</span>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
