import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAsync, must } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Avatar, Card, Empty, ErrorNote, SampleTag, Spinner } from '../../components/ui';
import { ageFrom } from '../../lib/dates';
import type { ClassRow, Student } from '../../lib/types';
import type { StrKey } from '../../lib/strings';

const LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
type Level = (typeof LEVELS)[number];
type Filter = 'all' | 'noClass' | 'noParent';

export function AdminStudents() {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [birth, setBirth] = useState('');
  const [level, setLevel] = useState<Level>('beginner');
  const [classId, setClassId] = useState('');
  const [archived, setArchived] = useState(false);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<string | null>(null);
  const [ed, setEd] = useState({ name: '', birth: '', level: 'beginner' as Level });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, error, loading, reload } = useAsync(async () => {
    const students = must(await supabase.from('students').select('*').order('full_name')) as Student[];
    const classes = must(await supabase.from('classes').select('*').order('name')) as ClassRow[];
    const cs = must(await supabase.from('class_students').select('class_id, student_id')) as { class_id: string; student_id: string }[];
    const ps = must(await supabase.from('parent_students').select('student_id, parent_id')) as { student_id: string; parent_id: string }[];
    const parents = must(await supabase.from('profiles').select('id, full_name').eq('role', 'parent')) as { id: string; full_name: string }[];
    return { students, classes, cs, ps, parents };
  }, []);

  if (error) return <ErrorNote message={error} />;
  if (loading || !data) return <Spinner />;

  const setClass = async (sid: string, cid: string) => {
    must(await supabase.rpc('admin_set_student_class', { p_student: sid, p_class: cid || null }));
  };
  const wrap = async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null);
    try { await fn(); reload(); } catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
    setBusy(false);
  };
  const create = (e: FormEvent) => {
    e.preventDefault();
    return wrap(async () => {
      const s = must(await supabase.from('students').insert({ full_name: name.trim(), birth_date: birth || null, level }).select('id').single()) as { id: string };
      if (classId) await setClass(s.id, classId);
      setName(''); setBirth(''); setClassId('');
    });
  };
  const startEdit = (s: Student) => { setEditing(s.id); setEd({ name: s.full_name, birth: s.birth_date ?? '', level: s.level }); };
  const saveEdit = (id: string) => wrap(async () => {
    must(await supabase.from('students').update({ full_name: ed.name.trim(), birth_date: ed.birth || null, level: ed.level }).eq('id', id).select());
    setEditing(null);
  });
  const setActive = (id: string, active: boolean) => {
    if (!active && !window.confirm(t('adm.confirmArchive'))) return;
    return wrap(async () => { must(await supabase.from('students').update({ active }).eq('id', id).select()); });
  };

  const list = data.students.filter((s) => {
    if (!archived && !s.active) return false;
    if (q && !s.full_name.toLowerCase().includes(q.trim().toLowerCase())) return false;
    if (filter === 'noClass' && data.cs.some((x) => x.student_id === s.id)) return false;
    if (filter === 'noParent' && data.ps.some((x) => x.student_id === s.id)) return false;
    return true;
  });
  const FILTERS: [Filter, string][] = [['all', t('adm.all')], ['noClass', t('stu.noClassFilter')], ['noParent', t('stu.noParentFilter')]];

  return (
    <div className="stack-lg">
      <h1>{t('students.title')}</h1>
      {err && <ErrorNote message={err} />}
      <Card title={t('students.new')}>
        <form className="inline-form" onSubmit={create}>
          <div className="field" style={{ flex: '2 1 220px' }}><label htmlFor="sn">{t('students.name')}</label><input id="sn" required value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label htmlFor="sb">{t('students.birth')}</label><input id="sb" type="date" value={birth} onChange={(e) => setBirth(e.target.value)} /></div>
          <div className="field"><label htmlFor="sl">{t('students.level')}</label>
            <select id="sl" value={level} onChange={(e) => setLevel(e.target.value as Level)}>{LEVELS.map((l) => <option key={l} value={l}>{t(`students.level.${l}` as StrKey)}</option>)}</select></div>
          <div className="field"><label htmlFor="sc">{t('students.class')}</label>
            <select id="sc" value={classId} onChange={(e) => setClassId(e.target.value)}><option value="">{t('students.noClass')}</option>{data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <button className="btn" disabled={busy}>{t('add')}</button>
        </form>
      </Card>

      <Card>
        <div className="inline-form">
          <div className="field" style={{ flex: '2 1 200px' }}><label htmlFor="sq">{t('adm.search')}</label><input id="sq" type="search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <label className="row" style={{ gap: 8 }}><input type="checkbox" style={{ width: 22, minHeight: 22 }} checked={archived} onChange={(e) => setArchived(e.target.checked)} /> {t('students.showArchived')}</label>
        </div>
        <div className="filters" role="group" aria-label={t('students.title')}>
          {FILTERS.map(([k, label]) => <button key={k} type="button" className={filter === k ? 'on' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}</button>)}
        </div>
        {list.length === 0 ? <Empty>{t('students.empty')}</Empty> : (
          <div className="items">
            {list.map((s) => {
              const cid = data.cs.find((x) => x.student_id === s.id)?.class_id ?? '';
              const parents = data.ps.filter((p) => p.student_id === s.id).map((p) => data.parents.find((x) => x.id === p.parent_id)?.full_name).filter(Boolean);
              const age = ageFrom(s.birth_date);
              const open = editing === s.id;
              return (
                <article key={s.id} className={`item ${s.active ? '' : 'dim'}`}>
                  <div className="item-head">
                    <div className="who-block"><Avatar kind={s.avatar} size={40} />
                      <div><strong>{s.full_name}</strong> <SampleTag show={s.is_sample} /> {!s.active && <span className="chip chip-warn">{t('stu.archivedTag')}</span>}
                        <div className="small muted">{t(`students.level.${s.level}` as StrKey)}{age != null && ` · ${t('students.age', { n: age })}`}</div></div></div>
                    <div className="item-actions">
                      <Link className="btn btn-line" to={`/admin/student/${s.id}`}>{t('student.progress')}</Link>
                      <button type="button" className="btn btn-line" onClick={() => (open ? setEditing(null) : startEdit(s))}>{open ? t('adm.close') : t('stu.edit')}</button>
                      <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => setActive(s.id, !s.active)}>{s.active ? t('students.archive') : t('students.restore')}</button>
                    </div>
                  </div>
                  <div className="item-grid">
                    <div className="field"><label htmlFor={`c${s.id}`}>{t('students.class')}</label>
                      <select id={`c${s.id}`} disabled={busy} value={cid} onChange={(e) => wrap(() => setClass(s.id, e.target.value))}>
                        <option value="">{t('students.noClass')}</option>{data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
                    <div><div className="label-like">{t('students.parents')}</div>
                      {parents.length ? <div className="wrap-text">{parents.join('، ')}</div> : <span className="chip chip-warn">{t('stu.noParentTag')}</span>}</div>
                  </div>
                  {open && (
                    <form className="edit-panel" onSubmit={(e) => { e.preventDefault(); void saveEdit(s.id); }}>
                      <div className="item-grid">
                        <div className="field"><label htmlFor={`en${s.id}`}>{t('students.name')}</label><input id={`en${s.id}`} required value={ed.name} onChange={(e) => setEd({ ...ed, name: e.target.value })} /></div>
                        <div className="field"><label htmlFor={`eb${s.id}`}>{t('students.birth')}</label><input id={`eb${s.id}`} type="date" value={ed.birth} onChange={(e) => setEd({ ...ed, birth: e.target.value })} /></div>
                        <div className="field"><label htmlFor={`el${s.id}`}>{t('students.level')}</label>
                          <select id={`el${s.id}`} value={ed.level} onChange={(e) => setEd({ ...ed, level: e.target.value as Level })}>{LEVELS.map((l) => <option key={l} value={l}>{t(`students.level.${l}` as StrKey)}</option>)}</select></div>
                      </div>
                      <div className="item-actions"><button className="btn" disabled={busy}>{t('adm.saveChanges')}</button></div>
                    </form>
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
