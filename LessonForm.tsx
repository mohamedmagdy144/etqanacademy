import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAsync, must } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { useI18n } from '../../lib/i18n';
import { useRef_ } from '../../lib/data';
import { Card, ErrorNote, Segmented, Spinner } from '../../components/ui';
import { nextVerse } from '../../lib/progress';
import { draftParentNote } from '../../lib/draft';
import { todayStr, fmtDate } from '../../lib/dates';
import { FOCUS_AREAS, type Attendance, type Lesson, type LessonInternal, type RevisionResult, type Student } from '../../lib/types';
import type { StrKey } from '../../lib/strings';

const ATT: Attendance[] = ['present', 'late', 'absent', 'excused'];
const RESULTS: RevisionResult[] = ['solid', 'some_help', 'needs_work'];

export function LessonForm() {
  const { studentId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') || todayStr();
  const { t, lang } = useI18n();
  const { surahs, surahName, surah } = useRef_();
  const { profile } = useAuth();
  const nav = useNavigate();

  const { data, error, loading } = useAsync(async () => {
    const student = must(await supabase.from('students').select('*').eq('id', studentId).maybeSingle()) as Student | null;
    if (!student) throw new Error('Student not found');
    const lessons = must(await supabase.from('lessons').select('*, lesson_revisions(surah, result)').eq('student_id', studentId).order('lesson_date', { ascending: false })) as Lesson[];
    const cls = must(await supabase.from('class_students').select('class_id').eq('student_id', studentId)) as { class_id: string }[];
    const ids = lessons.map((l) => l.id);
    const internal = ids.length
      ? (must(await supabase.from('lesson_internal').select('lesson_id, mistakes, observations').in('lesson_id', ids)) as LessonInternal[])
      : [];
    return { student, lessons, internal, classId: cls[0]?.class_id ?? null };
  }, [studentId]);

  const existing = data?.lessons.find((l) => l.lesson_date === date) ?? null;

  // form state
  const [attendance, setAttendance] = useState<Attendance | null>(null);
  const [hasNew, setHasNew] = useState(true);
  const [sNum, setSNum] = useState<number | ''>('');
  const [vFrom, setVFrom] = useState(1);
  const [vTo, setVTo] = useState(1);
  const [revs, setRevs] = useState<Record<number, RevisionResult>>({});
  const [addRev, setAddRev] = useState<number | ''>('');
  const [focus, setFocus] = useState<string[]>([]);
  const [rec, setRec] = useState<number | null>(null);
  const [taj, setTaj] = useState<number | null>(null);
  const [part, setPart] = useState<number | null>(null);
  const [strengths, setStrengths] = useState('');
  const [difficulties, setDifficulties] = useState('');
  const [mistakes, setMistakes] = useState('');
  const [observations, setObservations] = useState('');
  const [tajNotes, setTajNotes] = useState('');
  const [home, setHome] = useState('');
  const [note, setNote] = useState('');
  const [drafted, setDrafted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // Load an existing lesson into the form (or reset it for a new date).
  useEffect(() => {
    if (!data) return;
    const l = existing;
    setAttendance(l?.attendance ?? null);
    setHasNew(l ? l.new_surah != null : true);
    setSNum(l?.new_surah ?? '');
    setVFrom(l?.new_from ?? 1); setVTo(l?.new_to ?? 1);
    setRevs(Object.fromEntries((l?.lesson_revisions ?? []).map((r) => [r.surah, r.result])));
    setFocus(l?.focus_areas ?? []);
    setRec(l?.recitation ?? null); setTaj(l?.tajweed ?? null); setPart(l?.participation ?? null);
    setStrengths(l?.strengths ?? ''); setDifficulties(l?.difficulties ?? ''); const inn = l ? data.internal.find((i) => i.lesson_id === l.id) : undefined;
    setMistakes(inn?.mistakes ?? ''); setObservations(inn?.observations ?? '');
    setTajNotes(l?.tajweed_notes ?? ''); setHome(l?.home_practice ?? ''); setNote(l?.parent_note ?? '');
    setDrafted(false); setErr(null); setMsg(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, date]);

  const picked = sNum === '' ? undefined : surah(sNum);
  const suggested = useMemo(() => (picked && data ? nextVerse(data.lessons.filter((l) => l.lesson_date !== date), picked, todayStr()) : null), [picked, data, date]);

  if (error) return <ErrorNote message={error} />;
  if (loading || !data || !profile) return <Spinner />;
  const { student } = data;
  const absent = attendance === 'absent' || attendance === 'excused';
  const published = existing?.status === 'published';

  const pickSurah = (n: number | '') => {
    setSNum(n);
    if (n !== '' && data) {
      const s = surah(n);
      if (s) { const v = nextVerse(data.lessons.filter((l) => l.lesson_date !== date), s, todayStr()); setVFrom(v); setVTo(Math.min(s.verses, v)); }
    }
  };
  const toggleFocus = (f: string) => setFocus(focus.includes(f) ? focus.filter((x) => x !== f) : [...focus, f]);

  const makeDraft = () => {
    const first = student.full_name.replace(/\s*\(.*\)\s*$/, '').split(' ')[0];
    setNote(draftParentNote({
      lang, studentFirstName: first, attendance: attendance ?? 'present',
      newSurah: hasNew && picked ? surahName(picked.number) : undefined, newFrom: hasNew ? vFrom : null, newTo: hasNew ? vTo : null,
      revised: Object.keys(revs).map((k) => surahName(Number(k))),
      focus: focus.map((f) => t(`focus.${f}` as StrKey)), strengths, difficulties, home,
    }));
    setDrafted(true);
  };

  const save = async (status: 'draft' | 'published') => {
    setErr(null); setMsg(null);
    if (!attendance) return setErr(t('form.pickAttendance'));
    if (!absent && hasNew) {
      if (!picked) return setErr(t('form.pickSurah'));
      if (vFrom < 1 || vTo < vFrom || vTo > picked.verses) return setErr(t('form.badVerses', { n: picked.verses }));
    }
    setBusy(true);
    try {
      const row = {
        student_id: studentId, class_id: data.classId, teacher_id: existing?.teacher_id ?? profile.id, lesson_date: date, attendance,
        new_surah: !absent && hasNew && picked ? picked.number : null,
        new_from: !absent && hasNew && picked ? vFrom : null,
        new_to: !absent && hasNew && picked ? vTo : null,
        recitation: absent ? null : rec, tajweed: absent ? null : taj, participation: absent ? null : part,
        focus_areas: absent ? [] : focus,
        tajweed_notes: tajNotes.trim() || null, strengths: strengths.trim() || null,
        difficulties: difficulties.trim() || null, home_practice: home.trim() || null, parent_note: note.trim() || null, status,
      };
      const saved = must(await supabase.from('lessons').upsert(row, { onConflict: 'student_id,lesson_date' }).select('id').single()) as { id: string };
      // Private notes live in their own table that parents can never read.
      const mk = absent ? '' : mistakes.trim(); const ob = observations.trim();
      if (mk || ob) must(await supabase.from('lesson_internal').upsert({ lesson_id: saved.id, mistakes: mk || null, observations: ob || null, updated_at: new Date().toISOString() }, { onConflict: 'lesson_id' }).select());
      else must(await supabase.from('lesson_internal').delete().eq('lesson_id', saved.id).select());
      must(await supabase.from('lesson_revisions').delete().eq('lesson_id', saved.id).select());
      const revRows = absent ? [] : Object.entries(revs).map(([s, r]) => ({ lesson_id: saved.id, surah: Number(s), result: r }));
      if (revRows.length) must(await supabase.from('lesson_revisions').insert(revRows).select());
      nav(`/teacher/${studentId}`);
    } catch (x) { setErr(x instanceof Error ? x.message : String(x)); setBusy(false); }
  };

  const withdraw = async () => {
    if (!existing) return;
    setBusy(true); setErr(null);
    const { error: e } = await supabase.from('lessons').update({ status: 'draft' }).eq('id', existing.id);
    setBusy(false);
    if (e) setErr(e.message); else nav(`/teacher/${studentId}`);
  };
  const del = async () => {
    if (!existing || !window.confirm(t('form.confirmDelete'))) return;
    setBusy(true);
    const { error: e } = await supabase.from('lessons').delete().eq('id', existing.id);
    setBusy(false);
    if (e) setErr(e.message); else nav('/teacher');
  };

  const rate = (label: StrKey, v: number | null, set: (n: number | null) => void) => (
    <div className="field"><span className="label-like">{t(label)}</span>
      <Segmented<number> label={t(label)} value={v} onChange={set} options={[1, 2, 3].map((n) => ({ value: n, label: t(`form.r${n}` as StrKey) }))} /></div>
  );
  const area = (id: string, label: StrKey, v: string, set: (s: string) => void) => (
    <div className="field"><label htmlFor={id}>{t(label)}</label><textarea id={id} rows={2} value={v} onChange={(e) => set(e.target.value)} /></div>
  );

  return (
    <form className="stack-lg" style={{ maxWidth: 720, margin: '0 auto' }} onSubmit={(e: FormEvent) => e.preventDefault()}>
      <div className="row-between"><Link to="/teacher">← {t('back')}</Link>
        {existing && <span className={`chip ${published ? 'chip-ok' : 'chip-warn'}`}>{published ? t('form.published') : t('form.isDraft')}</span>}</div>
      <div><h1>{t('form.title', { name: student.full_name })}</h1><p className="muted">{fmtDate(date, lang)}</p></div>

      <Card>
        <div className="field"><label htmlFor="ld">{t('form.date')}</label>
          <input id="ld" type="date" max={todayStr()} value={date} onChange={(e) => setParams(e.target.value ? { date: e.target.value } : {})} /></div>
        {existing && <p className="note">{t('form.exists')}</p>}
        <div className="field"><span className="label-like">{t('form.attendance')}</span>
          <Segmented<Attendance> label={t('form.attendance')} value={attendance} onChange={setAttendance} options={ATT.map((a) => ({ value: a, label: t(`att.${a}` as StrKey) }))} /></div>
      </Card>

      {!absent && attendance && (
        <>
          <Card title={t('form.new')}>
            <label className="row" style={{ gap: 8 }}><input type="checkbox" style={{ width: 22, minHeight: 22 }} checked={!hasNew} onChange={(e) => setHasNew(!e.target.checked)} /> {t('form.noNew')}</label>
            {hasNew && (
              <>
                <div className="field"><label htmlFor="sr">{t('form.surah')}</label>
                  <select id="sr" value={sNum} onChange={(e) => pickSurah(e.target.value ? Number(e.target.value) : '')}>
                    <option value="" />
                    {[...surahs].sort((a, b) => b.number - a.number).map((s) => <option key={s.number} value={s.number}>{lang === 'ar' ? s.name_ar : s.name_en} ({s.verses})</option>)}
                  </select></div>
                {picked && (
                  <>
                    <div className="row">
                      <div className="field" style={{ flex: '1 1 120px' }}><label htmlFor="vf">{t('form.from')}</label>
                        <input id="vf" type="number" inputMode="numeric" min={1} max={picked.verses} value={vFrom} onChange={(e) => setVFrom(Number(e.target.value))} /></div>
                      <div className="field" style={{ flex: '1 1 120px' }}><label htmlFor="vt">{t('form.to')}</label>
                        <input id="vt" type="number" inputMode="numeric" min={1} max={picked.verses} value={vTo} onChange={(e) => setVTo(Number(e.target.value))} /></div>
                    </div>
                    {suggested != null && <p className="small muted">{t('form.suggest', { v: suggested })}</p>}
                  </>
                )}
              </>
            )}
          </Card>

          <Card title={t('form.revised')}>
            <p className="small muted">{t('form.revisedHelp')}</p>
            {Object.keys(revs).map((k) => {
              const n = Number(k);
              return (
                <div key={k} className="stack" style={{ gap: 6 }}>
                  <div className="row-between"><strong>{surahName(n)}</strong>
                    <button type="button" className="btn btn-quiet" onClick={() => { const c = { ...revs }; delete c[n]; setRevs(c); }}>{t('remove')}</button></div>
                  <Segmented<RevisionResult> label={surahName(n)} value={revs[n]} onChange={(v) => setRevs({ ...revs, [n]: v ?? 'solid' })} options={RESULTS.map((r) => ({ value: r, label: t(`result.${r}` as StrKey) }))} />
                </div>
              );
            })}
            <div className="inline-form">
              <div className="field"><label htmlFor="ar">{t('form.addRevision')}</label>
                <select id="ar" value={addRev} onChange={(e) => {
                  const n = e.target.value ? Number(e.target.value) : '';
                  if (n !== '') { setRevs({ ...revs, [n]: 'solid' }); }
                  setAddRev('');
                }}>
                  <option value="" />
                  {[...surahs].sort((a, b) => b.number - a.number).filter((s) => !(s.number in revs)).map((s) => <option key={s.number} value={s.number}>{lang === 'ar' ? s.name_ar : s.name_en}</option>)}
                </select></div>
            </div>
          </Card>

          <Card>
            <div className="field"><span className="label-like">{t('form.focus')}</span>
              <div className="seg warn" role="group" aria-label={t('form.focus')}>
                {FOCUS_AREAS.map((f) => <button key={f} type="button" className={focus.includes(f) ? 'on' : ''} aria-pressed={focus.includes(f)} onClick={() => toggleFocus(f)}>{t(`focus.${f}` as StrKey)}</button>)}
              </div></div>
            {rate('form.rec', rec, setRec)}
            {rate('form.taj', taj, setTaj)}
            {rate('form.part', part, setPart)}
          </Card>

          <Card title={t('form.parentVisible')}>
            <p className="small muted">{t('form.parentVisibleHelp')}</p>
            {area('st', 'form.strengths', strengths, setStrengths)}
            {area('df', 'form.difficulties', difficulties, setDifficulties)}
            {area('tn', 'form.tajweedNotes', tajNotes, setTajNotes)}
            {area('hp', 'form.home', home, setHome)}
          </Card>

          <Card title={t('form.private')}>
            <p className="note">{t('form.privateHelp')}</p>
            {area('mk', 'form.mistakes', mistakes, setMistakes)}
            {area('ob', 'form.observations', observations, setObservations)}
          </Card>
        </>
      )}

      {attendance && (
        <Card title={t('form.parentNote')}>
          <p className="small muted">{t('form.parentHelp')}</p>
          <button type="button" className="btn btn-line" style={{ alignSelf: 'flex-start' }} onClick={makeDraft}>{t('form.suggestDraft')}</button>
          <textarea aria-label={t('form.parentNote')} rows={6} value={note} onChange={(e) => setNote(e.target.value)} />
          {drafted && <p className="small muted">{t('form.draftNote')}</p>}
        </Card>
      )}

      {err && <ErrorNote message={err} />}
      {msg && <p className="note note-ok">{msg}</p>}

      {attendance && (
        <div className="stack">
          <button type="button" className="btn btn-big" disabled={busy} onClick={() => save('published')}>{t('form.publish')}</button>
          <div className="row">
            <button type="button" className="btn btn-line" disabled={busy} onClick={() => save('draft')}>{t('form.saveDraft')}</button>
            {published && <button type="button" className="btn btn-line" disabled={busy} onClick={withdraw}>{t('form.unpublish')}</button>}
            {existing && !published && <button type="button" className="btn btn-danger" disabled={busy} onClick={del}>{t('form.delete')}</button>}
          </div>
        </div>
      )}
    </form>
  );
}
