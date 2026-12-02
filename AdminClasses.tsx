import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAsync, must } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Card, Empty, ErrorNote, SampleTag, Spinner } from '../../components/ui';
import { weekdayNames } from '../../lib/dates';
import type { ClassRow, Profile, Student } from '../../lib/types';

export interface SessionRow { id: string; class_id: string; weekday: number; starts_at: string; ends_at: string; }
export const hhmm = (s: string) => s.slice(0, 5);

export function AdminClasses() {
  const { t, lang } = useI18n();
  const days = weekdayNames(lang);
  const [name, setName] = useState('');
  const [schedule, setSchedule] = useState('');
  const [teacher, setTeacher] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [ed, setEd] = useState({ name: '', level: '', schedule: '' });
  const [ns, setNs] = useState({ weekday: 0, from: '16:00', to: '17:00' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, error, loading, reload } = useAsync(async () => {
    const classes = must(await supabase.from('classes').select('*').order('name')) as ClassRow[];
    const teachers = must(await supabase.from('profiles').select('id, full_name').eq('role', 'teacher').eq('blocked', false).order('full_name')) as Pick<Profile, 'id' | 'full_name'>[];
    const students = must(await supabase.from('students').select('*').eq('active', true).order('full_name')) as Student[];
    const cs = must(await supabase.from('class_students').select('class_id, student_id')) as { class_id: string; student_id: string }[];
    const sessions = must(await supabase.from('class_sessions').select('id, class_id, weekday, starts_at, ends_at').order('weekday').order('starts_at')) as SessionRow[];
    return { classes, teachers, students, cs, sessions };
  }, []);

  if (error) return <ErrorNote message={error} />;
  if (loading || !data) return <Spinner />;

  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => { setErr(null); const { error: e } = await p; if (e) setErr(e.message); else reload(); };
  const create = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true);
    await run(supabase.from('classes').insert({ name: name.trim(), schedule: schedule.trim() || null, teacher_id: teacher || null }));
    setBusy(false); setName(''); setSchedule(''); setTeacher('');
  };
  const startEdit = (c: ClassRow) => { setEditing(c.id); setEd({ name: c.name, level: c.level ?? '', schedule: c.schedule ?? '' }); };
  const saveEdit = async (id: string) => {
    setBusy(true);
    await run(supabase.from('classes').update({ name: ed.name.trim(), level: ed.level.trim() || null, schedule: ed.schedule.trim() || null }).eq('id', id));
    setBusy(false); setEditing(null);
  };
  const setClass = (sid: string, cid: string | null) => run(supabase.rpc('admin_set_student_class', { p_student: sid, p_class: cid }));
  const addSession = (cid: string) => run(supabase.from('class_sessions').insert({ class_id: cid, weekday: ns.weekday, starts_at: ns.from, ends_at: ns.to }));
  const unassigned = data.students.filter((s) => !data.cs.some((m) => m.student_id === s.id));
  const className = (cid: string) => data.classes.find((c) => c.id === cid)?.name ?? '';

  return (
    <div className="stack-lg">
      <h1>{t('classes.title')}</h1>
      {err && <ErrorNote message={err} />}
      <Card title={t('classes.new')}>
        <form className="inline-form" onSubmit={create}>
          <div className="field" style={{ flex: '2 1 220px' }}><label htmlFor="cn">{t('classes.name')}</label><input id="cn" required value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label htmlFor="cs">{t('cls.scheduleNote')}</label><input id="cs" value={schedule} onChange={(e) => setSchedule(e.target.value)} /></div>
          <div className="field"><label htmlFor="ct">{t('classes.teacher')}</label>
            <select id="ct" value={teacher} onChange={(e) => setTeacher(e.target.value)}><option value="">{t('classes.noTeacher')}</option>{data.teachers.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select></div>
          <button className="btn" disabled={busy}>{t('add')}</button>
        </form>
      </Card>

      {unassigned.length > 0 && (
        <Card title={t('cls.unassigned')} aside={unassigned.length}>
          <div className="tags">{unassigned.map((s) => <span key={s.id} className="chip chip-warn">{s.full_name}</span>)}</div>
        </Card>
      )}

      {data.classes.length === 0 && <Card><Empty>{t('classes.empty')}</Empty></Card>}
      {data.classes.map((c) => {
        const members = data.cs.filter((m) => m.class_id === c.id).map((m) => data.students.find((s) => s.id === m.student_id)).filter(Boolean) as Student[];
        const sess = data.sessions.filter((x) => x.class_id === c.id);
        const addable = data.students.filter((s) => !members.some((m) => m.id === s.id));
        const open = editing === c.id;
        return (
          <Card key={c.id} title={<>{c.name} <SampleTag show={c.is_sample} /> {!c.teacher_id && <span className="chip chip-warn">{t('cls.noTeacherTag')}</span>}</>} aside={c.schedule}>
            <div className="item-actions">
              <Link className="btn" to={`/admin/class/${c.id}`}>{t('cls.roster')}</Link>
              <button type="button" className="btn btn-line" onClick={() => (open ? setEditing(null) : startEdit(c))}>{open ? t('adm.close') : t('cls.edit')}</button>
            </div>
            {open && (
              <form className="edit-panel" onSubmit={(e) => { e.preventDefault(); void saveEdit(c.id); }}>
                <div className="item-grid">
                  <div className="field"><label htmlFor={`en${c.id}`}>{t('classes.name')}</label><input id={`en${c.id}`} required value={ed.name} onChange={(e) => setEd({ ...ed, name: e.target.value })} /></div>
                  <div className="field"><label htmlFor={`el${c.id}`}>{t('cls.level')}</label><input id={`el${c.id}`} value={ed.level} onChange={(e) => setEd({ ...ed, level: e.target.value })} /></div>
                  <div className="field"><label htmlFor={`es${c.id}`}>{t('cls.scheduleNote')}</label><input id={`es${c.id}`} value={ed.schedule} onChange={(e) => setEd({ ...ed, schedule: e.target.value })} /></div>
                </div>
                <div className="item-actions"><button className="btn" disabled={busy}>{t('adm.saveChanges')}</button></div>
              </form>
            )}
            <div className="field"><label htmlFor={`t${c.id}`}>{t('classes.teacher')}</label>
              <select id={`t${c.id}`} value={c.teacher_id ?? ''} onChange={(e) => run(supabase.from('classes').update({ teacher_id: e.target.value || null }).eq('id', c.id))}>
                <option value="">{t('classes.noTeacher')}</option>{data.teachers.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select></div>

            <div>
              <div className="label-like" style={{ marginBottom: 8 }}>{t('cls.sessions')}</div>
              <div className="tags">{sess.length === 0 ? <span className="muted small">{t('cls.noSessions')}</span> : sess.map((x) => (
                <span key={x.id} className="chip chip-ok"><span dir="ltr">{days[x.weekday]} {hhmm(x.starts_at)}–{hhmm(x.ends_at)}</span>
                  <button type="button" className="btn btn-quiet" style={{ minHeight: 28, padding: '0 6px' }} aria-label={`${t('remove')} ${days[x.weekday]}`} onClick={() => run(supabase.from('class_sessions').delete().eq('id', x.id))}>×</button></span>
              ))}</div>
              <div className="inline-form" style={{ marginTop: 8 }}>
                <div className="field"><label htmlFor={`wd${c.id}`}>{t('cls.weekday')}</label>
                  <select id={`wd${c.id}`} value={ns.weekday} onChange={(e) => setNs({ ...ns, weekday: Number(e.target.value) })}>{days.map((d, i) => <option key={i} value={i}>{d}</option>)}</select></div>
                <div className="field"><label htmlFor={`sf${c.id}`}>{t('cls.from')}</label><input id={`sf${c.id}`} type="time" value={ns.from} onChange={(e) => setNs({ ...ns, from: e.target.value })} /></div>
                <div className="field"><label htmlFor={`st${c.id}`}>{t('cls.to')}</label><input id={`st${c.id}`} type="time" value={ns.to} onChange={(e) => setNs({ ...ns, to: e.target.value })} /></div>
                <button type="button" className="btn btn-line" onClick={() => addSession(c.id)}>{t('cls.addSession')}</button>
              </div>
            </div>

            <div><div className="label-like" style={{ marginBottom: 8 }}>{t('classes.members')} ({members.length})</div>
              <div className="tags">{members.length === 0 ? <span className="muted small">{t('cls.noStudents')}</span> : members.map((s) => (
                <span key={s.id} className="chip chip-ok">{s.full_name}
                  <button type="button" className="btn btn-quiet" style={{ minHeight: 28, padding: '0 6px' }} aria-label={`${t('remove')} ${s.full_name}`} onClick={() => setClass(s.id, null)}>×</button></span>
              ))}</div>
              {addable.length > 0 && (
                <div className="field" style={{ marginTop: 8 }}><label htmlFor={`a${c.id}`}>{t('cls.addHere')}</label>
                  <select id={`a${c.id}`} value="" onChange={(e) => e.target.value && setClass(e.target.value, c.id)}>
                    <option value="">{t('users.selectStudent')}</option>
                    {addable.map((s) => { const cur = data.cs.find((m) => m.student_id === s.id)?.class_id; return <option key={s.id} value={s.id}>{s.full_name}{cur ? ` — ${t('cls.inClass', { c: className(cur) })}` : ''}</option>; })}</select>
                  <span className="small muted">{t('stu.moveHelp')}</span></div>
              )}
            </div>
            <button type="button" className="btn btn-danger" style={{ alignSelf: 'flex-start' }}
              onClick={() => window.confirm(t('classes.confirmDelete')) && run(supabase.from('classes').delete().eq('id', c.id))}>{t('classes.delete')}</button>
          </Card>
        );
      })}
    </div>
  );
}
