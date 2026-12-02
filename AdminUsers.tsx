import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAsync, must } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { useI18n } from '../../lib/i18n';
import { Card, Empty, ErrorNote, Spinner } from '../../components/ui';
import { fmtShort } from '../../lib/dates';
import type { ClassRow, Profile, Role, Student } from '../../lib/types';
import type { StrKey } from '../../lib/strings';

type Row = Profile & { email: string; created_at: string; blocked: boolean };
type Tab = 'all' | 'pending' | 'parent' | 'teacher' | 'admin' | 'blocked';
const ROLES: Role[] = ['pending', 'parent', 'teacher', 'admin'];

export function AdminUsers() {
  const { t, lang } = useI18n();
  const { profile: me } = useAuth();
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('all');
  const { data, error, loading, reload } = useAsync(async () => {
    const profiles = must(await supabase.from('profiles').select('id, role, full_name, phone, locale, blocked, created_at').order('created_at', { ascending: false })) as Omit<Row, 'email'>[];
    const contacts = must(await supabase.from('user_contacts').select('id, email')) as { id: string; email: string }[];
    const students = must(await supabase.from('students').select('*').eq('active', true).order('full_name')) as Student[];
    const links = must(await supabase.from('parent_students').select('parent_id, student_id')) as { parent_id: string; student_id: string }[];
    const classes = must(await supabase.from('classes').select('id, name, teacher_id')) as Pick<ClassRow, 'id' | 'name' | 'teacher_id'>[];
    const cs = must(await supabase.from('class_students').select('class_id, student_id')) as { class_id: string; student_id: string }[];
    const emails = new Map(contacts.map((c) => [c.id, c.email]));
    return { rows: profiles.map((p) => ({ ...p, email: emails.get(p.id) ?? '' })) as Row[], students, links, classes, cs };
  }, []);

  if (error) return <ErrorNote message={error} />;
  if (loading || !data) return <Spinner />;

  const act = async (p: PromiseLike<{ error: { message: string } | null }>) => {
    setErr(null);
    const { error: e } = await p;
    if (e) setErr(e.message); else reload();
  };
  const hasRelations = (r: Row) => (r.role === 'parent' && data.links.some((l) => l.parent_id === r.id)) || (r.role === 'teacher' && data.classes.some((c) => c.teacher_id === r.id));
  const setRole = (r: Row, role: Role) => {
    if (r.id === me?.id && role !== 'admin') return setErr(t('users.lastAdmin'));
    if (hasRelations(r) && !window.confirm(t('usr.confirmRole'))) return;
    return act(supabase.from('profiles').update({ role }).eq('id', r.id));
  };
  const setBlocked = (r: Row, blocked: boolean) => {
    if (r.id === me?.id) return setErr(t('users.lastAdmin'));
    if (blocked && !window.confirm(t('usr.confirmBlock'))) return;
    return act(supabase.from('profiles').update({ blocked }).eq('id', r.id));
  };
  const link = (parent: string, student: string) => act(supabase.from('parent_students').insert({ parent_id: parent, student_id: student, relationship: 'parent' }));
  const unlink = (parent: string, student: string) => act(supabase.from('parent_students').delete().eq('parent_id', parent).eq('student_id', student));

  const count = (k: Tab) => data.rows.filter((r) => match(r, k)).length;
  const list = data.rows.filter((r) => match(r, tab));
  const TABS: [Tab, string][] = [['all', t('adm.all')], ['pending', t('usr.pending')], ['parent', t('usr.parents')], ['teacher', t('usr.teachers')], ['admin', t('usr.admins')], ['blocked', t('usr.blocked')]];

  return (
    <div className="stack-lg">
      <h1>{t('users.title')}</h1>
      <p className="muted">{t('users.help')}</p>
      {err && <ErrorNote message={err} />}
      <Card>
        <div className="filters" role="group" aria-label={t('users.title')}>
          {TABS.map(([k, label]) => <button key={k} type="button" className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{label} ({count(k)})</button>)}
        </div>
        {list.length === 0 ? <Empty>{t('usr.empty')}</Empty> : (
          <div className="items">
            {list.map((r) => {
              const mine = data.links.filter((l) => l.parent_id === r.id);
              const free = data.students.filter((s) => !mine.some((l) => l.student_id === s.id));
              const myClasses = data.classes.filter((c) => c.teacher_id === r.id);
              const isMe = r.id === me?.id;
              return (
                <article key={r.id} className={`item ${r.blocked ? 'dim' : ''}`}>
                  <div className="item-head">
                    <div className="who-block"><div>
                      <strong>{r.full_name || '—'}</strong> {r.blocked && <span className="chip chip-warn">{t('usr.blockedTag')}</span>}
                      <div className="small muted wrap-text" dir="ltr" style={{ textAlign: 'start' }}>{r.email}</div>
                      <div className="small muted">{t('usr.joined', { d: fmtShort(r.created_at.slice(0, 10), lang) })}</div></div></div>
                    <div className="item-actions">
                      {r.role === 'pending' && !r.blocked && (
                        <>
                          <button type="button" className="btn" onClick={() => setRole(r, 'parent')}>{t('usr.approveParent')}</button>
                          <button type="button" className="btn btn-line" onClick={() => setRole(r, 'teacher')}>{t('usr.approveTeacher')}</button>
                          <button type="button" className="btn btn-danger" onClick={() => setBlocked(r, true)}>{t('usr.reject')}</button>
                        </>
                      )}
                      {r.blocked && <button type="button" className="btn btn-line" onClick={() => setBlocked(r, false)}>{t('usr.unblock')}</button>}
                    </div>
                  </div>
                  <div className="item-grid">
                    <div className="field"><label htmlFor={`r${r.id}`}>{t('users.role')}</label>
                      <select id={`r${r.id}`} value={r.role} onChange={(e) => setRole(r, e.target.value as Role)}>
                        {ROLES.map((x) => <option key={x} value={x}>{t(`users.role.${x}` as StrKey)}</option>)}</select></div>
                    {r.role !== 'pending' && !r.blocked && !isMe && (
                      <div><div className="label-like">&nbsp;</div><button type="button" className="btn btn-quiet" onClick={() => setBlocked(r, true)}>{t('usr.block')}</button></div>
                    )}
                  </div>
                  {r.role === 'teacher' && (
                    <div><div className="label-like">{t('usr.teacherClasses')}</div>
                      <div className="tags">{myClasses.length === 0 ? <span className="muted small">{t('usr.noClasses')}</span> : myClasses.map((c) => (
                        <span key={c.id} className="chip chip-ok">{c.name} · {t('usr.studentsCount', { n: data.cs.filter((x) => x.class_id === c.id).length })}</span>))}</div></div>
                  )}
                  {r.role === 'parent' && (
                    <div className="stack" style={{ gap: 8 }}>
                      <div className="label-like">{t('users.children')}</div>
                      <div className="tags">
                        {mine.length === 0 && <span className="muted small">{t('usr.noChildren')}</span>}
                        {mine.map((l) => {
                          const s = data.students.find((x) => x.id === l.student_id);
                          return (
                            <span key={l.student_id} className="chip chip-ok">{s?.full_name ?? '…'}
                              <button type="button" className="btn btn-quiet" style={{ minHeight: 28, padding: '0 6px' }} aria-label={`${t('remove')} ${s?.full_name ?? ''}`} onClick={() => unlink(r.id, l.student_id)}>×</button></span>
                          );
                        })}
                      </div>
                      {free.length > 0 && !r.blocked && (
                        <select aria-label={`${t('users.link')}: ${r.full_name}`} value="" onChange={(e) => e.target.value && link(r.id, e.target.value)}>
                          <option value="">{t('users.selectStudent')}</option>
                          {free.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
                        </select>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

function match(r: Row, tab: Tab): boolean {
  if (tab === 'all') return true;
  if (tab === 'blocked') return r.blocked;
  if (tab === 'pending') return r.role === 'pending' && !r.blocked;
  return r.role === tab && !r.blocked;
}
