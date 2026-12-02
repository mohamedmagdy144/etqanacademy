import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAsync, must } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { Card, Empty, ErrorNote, SampleTag, Spinner } from '../../components/ui';
import { EmptyState, Icon, Section, StackBar, StatTile, WeekBars } from '../../components/dash';
import { addDays, fmtDate, fmtShort, todayStr } from '../../lib/dates';
import { buildOverview, type OvInput } from '../../lib/overview';
import type { Announcement } from '../../lib/types';
import type { StrKey } from '../../lib/strings';

const PAGE = 1000; // Supabase returns at most 1000 rows per request, so large tables are read in pages.
async function all<T>(table: string, cols: string, filter?: (q: any) => any): Promise<T[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const out: T[] = [];
  for (let from = 0; from < 20 * PAGE; from += PAGE) {
    let q: any = supabase.from(table).select(cols); // eslint-disable-line @typescript-eslint/no-explicit-any
    if (filter) q = filter(q);
    const rows = must(await q.range(from, from + PAGE - 1)) as T[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}
const countOf = async (q: PromiseLike<{ count: number | null; error: { message: string } | null }>) => { const r = await q; if (r.error) throw new Error(r.error.message); return r.count ?? 0; };

export function AdminHome() {
  const { t, lang } = useI18n();
  const { profile } = useAuth();
  const today = todayStr();
  const [err, setErr] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  const { data, error, loading, reload } = useAsync(async () => {
    const [pending, sampleCount, students, classes, classStudents, parentLinks, lessons, revisions, revisionLogs, teachers, news] = await Promise.all([
      countOf(supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'pending')),
      countOf(supabase.from('students').select('*', { count: 'exact', head: true }).eq('is_sample', true)),
      all<OvInput['students'][number]>('students', 'id, full_name, active'),
      all<OvInput['classes'][number]>('classes', 'id, name, schedule, teacher_id'),
      all<OvInput['classStudents'][number]>('class_students', 'class_id, student_id'),
      all<OvInput['parentLinks'][number]>('parent_students', 'student_id'),
      all<OvInput['lessons'][number]>('lessons', 'id, student_id, class_id, teacher_id, lesson_date, attendance, new_surah, new_from, new_to, status, created_at'),
      all<OvInput['revisions'][number]>('lesson_revisions', 'lesson_id, result'),
      all<OvInput['revisionLogs'][number]>('revision_logs', 'student_id, log_date', (q) => q.gte('log_date', addDays(today, -7))),
      all<OvInput['teachers'][number]>('profiles', 'id, full_name', (q) => q.eq('role', 'teacher')),
      supabase.from('announcements').select('*').order('created_at', { ascending: false }).limit(10).then((r) => must(r) as Announcement[]),
    ]);
    const ov = buildOverview({ today, students, classes, classStudents, parentLinks, lessons, revisions, revisionLogs, teachers, pending });
    return { ov, sampleCount, news };
  }, []);

  if (error) return <ErrorNote message={error} />;
  if (loading || !data) return <Spinner />;
  const { ov, sampleCount, news } = data;

  const post = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    const { error: x } = await supabase.from('announcements').insert({ title: title.trim(), body: body.trim() });
    setBusy(false);
    if (x) setErr(x.message); else { setTitle(''); setBody(''); reload(); }
  };
  const delAnn = async (id: string) => { const { error: x } = await supabase.from('announcements').delete().eq('id', id); if (x) setErr(x.message); else reload(); };
  const wipe = async () => {
    if (!window.confirm(t('admin.sampleConfirm'))) return;
    const { error: x } = await supabase.rpc('admin_delete_sample_data');
    if (x) setErr(x.message); else reload();
  };

  const first = (profile?.full_name ?? '').trim().split(/\s+/)[0] ?? '';
  const a = ov.attention;
  const items: { key: string; text: string; to: string }[] = [];
  if (a.pending) items.push({ key: 'p', text: t('ov.aPending', { n: a.pending }), to: '/admin/users' });
  if (a.drafts) items.push({ key: 'd', text: t('ov.aDrafts', { n: a.drafts }), to: '/admin' });
  if (a.silentCount) items.push({ key: 's', text: `${t('ov.aSilent', { n: a.silentCount })}${a.silentNames.length ? ' — ' + a.silentNames.join('، ') : ''}`, to: '/admin/students' });
  if (a.classesNoTeacher) items.push({ key: 'c', text: t('ov.aNoTeacher', { n: a.classesNoTeacher }), to: '/admin/classes' });
  if (a.studentsNoClass) items.push({ key: 'n', text: t('ov.aNoClass', { n: a.studentsNoClass }), to: '/admin/students' });
  if (a.studentsNoParent) items.push({ key: 'l', text: t('ov.aNoParent', { n: a.studentsNoParent }), to: '/admin/users' });

  const stLabel: Record<string, StrKey> = { none: 'ov.stNone', partial: 'ov.stPartial', complete: 'ov.stComplete', empty: 'ov.stEmpty' };
  const attLabel: Record<string, StrKey> = { present: 'ov.att.present', absent: 'ov.att.absent', excused: 'ov.att.excused', late: 'ov.att.late' };
  const att = ov.attendanceToday;

  return (
    <div className="ov">
      <header className="ov-hero">
        <div className="ov-hero-in">
          <div>
            <p className="ov-eyebrow">{t('ov.panel')}</p>
            <h1>{t('ov.greeting', { name: first })}</h1>
            <p className="ov-date">{fmtDate(today, lang)}</p>
          </div>
          <p className="ov-motto"><Icon name="leaf" size={20} /> {t('ov.motto')}</p>
        </div>
      </header>

      <div className="ov-body">
        {err && <ErrorNote message={err} />}

        <h2 className="ov-h">{t('ov.statsTitle')}</h2>
        <div className="ov-tiles">
          <StatTile icon="students" label={t('ov.students')} value={ov.activeStudents} />
          <StatTile icon="teachers" label={t('ov.teachers')} value={ov.teachers} />
          <StatTile icon="classes" label={t('ov.classes')} value={ov.classes} />
          <StatTile icon="check" label={t('ov.attToday')} ring={att.pct}
            value={att.pct == null ? '—' : `${att.pct}%`}
            sub={att.pct == null ? t('ov.attNone') : t('ov.attDetail', { present: att.present, total: att.recorded })} />
        </div>
        {ov.attendanceMonth.pct != null && <p className="small muted ov-month">{t('ov.attMonth', { pct: ov.attendanceMonth.pct })}</p>}

        <div className="ov-grid">
          <Section className="ov-span-2" icon="book" title={t('ov.progress')} sub={t('ov.progressSub')}>
            {ov.totalRecords === 0 ? <EmptyState icon="book">{t('ov.noProgress')}</EmptyState> : (
              <div className="stack-lg">
                <div className="ov-big"><span className="num">{ov.verses}</span> <small>{t('ov.verses')}</small></div>
                <div className="stack">
                  <h3>{t('ov.weekly')}</h3>
                  <WeekBars label={t('ov.weekly')} data={ov.weeks.map((w) => ({ key: w.start, label: fmtShort(w.start, lang), value: w.verses }))} />
                </div>
                <div className="stack">
                  <h3>{t('ov.revTitle')}</h3>
                  {ov.resultsTotal === 0 ? <Empty>{t('ov.noRevision')}</Empty> : (
                    <StackBar parts={[
                      { label: t('ov.revSolid'), value: ov.results.solid, tone: 'green' },
                      { label: t('ov.revSome'), value: ov.results.some_help, tone: 'gold' },
                      { label: t('ov.revWork'), value: ov.results.needs_work, tone: 'clay' },
                    ]} />
                  )}
                  <p className="small muted">{t('ov.homeRev', { days: ov.revisionWeek.days, students: ov.revisionWeek.students })}</p>
                </div>
              </div>
            )}
          </Section>

          <Section icon="bell" title={t('ov.attention')}>
            {items.length === 0 ? <EmptyState icon="check">{t('ov.allGood')}</EmptyState> : (
              <ul className="ov-list">
                {items.map((i) => (
                  <li key={i.key}><span>{i.text}</span><Link to={i.to} className="ov-link">{t('ov.review')}</Link></li>
                ))}
              </ul>
            )}
          </Section>

          <Section icon="clock" title={t('ov.today')} sub={t('ov.todaySub')}>
            {ov.classesToday.length === 0 ? <EmptyState icon="classes">{t('ov.noClasses')}</EmptyState> : (
              <ul className="ov-list">
                {ov.classesToday.map((c) => (
                  <li key={c.id}>
                    <div>
                      <strong>{c.name}</strong>
                      <div className="small muted">{[c.teacher, c.schedule].filter(Boolean).join(' · ') || '—'}</div>
                      {c.members > 0 && <div className="small muted num">{t('ov.recordedOf', { done: c.done, total: c.members })}</div>}
                    </div>
                    <span className={`ov-pill ov-pill-${c.state}`}>{t(stLabel[c.state])}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section className="ov-span-2" icon="students" title={t('ov.recent')} sub={t('ov.recentSub')}>
            {ov.recent.length === 0 ? <EmptyState icon="students">{t('ov.noRecent')}</EmptyState> : (
              <ul className="ov-list">
                {ov.recent.map((r) => (
                  <li key={r.id}>
                    <div>
                      <strong>{t('ov.recLine', { teacher: r.teacher, student: r.student })}</strong>
                      <div className="small muted">{fmtShort(r.date, lang)} · {t(attLabel[r.attendance])}{r.verses > 0 && ` · ${t('ov.newVerses', { n: r.verses })}`}</div>
                    </div>
                    <span className={`ov-pill ${r.status === 'published' ? 'ov-pill-complete' : 'ov-pill-none'}`}>{t(r.status === 'published' ? 'ov.statusPub' : 'ov.statusDraft')}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <h2 className="ov-h">{t('ov.manage')}</h2>
        <div className="stack-lg">
          {sampleCount > 0 && (
            <Card className="soft" title={t('admin.sampleTitle')}>
              <p>{t('admin.sampleBody')}</p>
              <button type="button" className="btn btn-danger" style={{ alignSelf: 'flex-start' }} onClick={wipe}>{t('admin.sampleDelete')}</button>
            </Card>
          )}

          <Card title={t('admin.workload')}>
            {ov.workload.length === 0 ? <Empty>{t('admin.noData')}</Empty> : (
              <div className="table-wrap"><table>
                <thead><tr><th>{t('users.name')}</th><th>{t('admin.lessonsMonth')}</th><th>{t('admin.draftsWaiting')}</th></tr></thead>
                <tbody>{ov.workload.map((r) => (
                  <tr key={r.id}><td>{r.name}</td><td className="num">{r.published}</td><td className="num">{r.drafts}</td></tr>
                ))}</tbody>
              </table></div>
            )}
          </Card>

          <Card title={t('admin.announce')}>
            <form className="stack" onSubmit={post}>
              <div className="field"><label htmlFor="at">{t('admin.announceTitle')}</label><input id="at" required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div className="field"><label htmlFor="ab">{t('admin.announceBody')}</label><textarea id="ab" required rows={3} value={body} onChange={(e) => setBody(e.target.value)} /></div>
              <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={busy}>{t('admin.announcePost')}</button>
            </form>
            {news.length === 0 ? <Empty>{t('admin.announceNone')}</Empty> : news.map((n) => (
              <div key={n.id} className="lesson">
                <div className="row-between"><strong>{n.title} <SampleTag show={n.is_sample} /></strong>
                  <button type="button" className="btn btn-quiet" onClick={() => delAnn(n.id)}>{t('remove')}</button></div>
                <p className="small">{n.body}</p><span className="small muted">{fmtDate(n.created_at.slice(0, 10), lang)}</span>
              </div>
            ))}
          </Card>
        </div>
      </div>
    </div>
  );
}
