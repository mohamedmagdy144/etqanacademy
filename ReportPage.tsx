import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAsync, must } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { useI18n } from '../../lib/i18n';
import { useRef_ } from '../../lib/data';
import { Card, Empty, ErrorNote, Spinner } from '../../components/ui';
import { addDays, fmtShort, todayStr } from '../../lib/dates';
import { buildFacts, templateReport, thinData, validateReport, type Facts } from '../../lib/report';
import type { Lesson, Student } from '../../lib/types';
import type { StrKey } from '../../lib/strings';
import type { ReportRow } from '../../components/Reports';

interface AiStatus { enabled: boolean; cap: number; used: number }
type Source = 'template' | 'ai' | 'manual';

export function ReportPage() {
  const { studentId = '' } = useParams();
  const { t, lang } = useI18n();
  const { profile } = useAuth();
  const { surahs, achievements, surahName } = useRef_();
  const today = todayStr();
  const [end, setEnd] = useState(today);
  const [start, setStart] = useState(addDays(today, -6));
  const [body, setBody] = useState('');
  const [generated, setGenerated] = useState<string | null>(null);
  const [source, setSource] = useState<Source>('manual');
  const [model, setModel] = useState<string | null>(null);
  const [facts, setFacts] = useState<Facts | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, error, loading, reload } = useAsync(async () => {
    const student = must(await supabase.from('students').select('*').eq('id', studentId).maybeSingle()) as Student | null;
    if (!student) throw new Error('Student not found');
    const lessons = must(await supabase.from('lessons').select('*, lesson_revisions(surah, result)').eq('student_id', studentId).order('lesson_date')) as Lesson[];
    const reports = must(await supabase.from('student_reports').select('id, student_id, period_start, period_end, status, body, source, published_at').eq('student_id', studentId).order('period_end', { ascending: false })) as ReportRow[];
    const home = must(await supabase.from('home_revisions').select('surah, revised_on').eq('student_id', studentId)) as { surah: number; revised_on: string }[];
    const logs = must(await supabase.from('revision_logs').select('log_date').eq('student_id', studentId)) as { log_date: string }[];
    const earned = must(await supabase.from('student_achievements').select('code, awarded_at').eq('student_id', studentId)) as { code: string; awarded_at: string }[];
    const st = await supabase.rpc('ai_status');
    return { student, lessons, reports, home, revisionDates: logs.map((r) => r.log_date), earned, ai: (st.data as AiStatus | null) ?? null };
  }, [studentId]);

  const existing = data?.reports.find((r) => r.period_start === start && r.period_end === end) ?? null;
  useEffect(() => {
    setBody(existing?.body ?? ''); setGenerated(null); setFacts(null); setNotice(null); setErr(null);
    setSource(existing?.source ?? 'manual'); setModel(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, end, existing?.id]);

  const allNames = useMemo(() => surahs.map((s) => (lang === 'ar' ? s.name_ar : s.name_en)), [surahs, lang]);
  if (error) return <ErrorNote message={error} />;
  if (loading || !data || !profile) return <Spinner />;
  const { student } = data;
  const first = student.full_name.replace(/\s*\(.*\)\s*$/, '').split(' ')[0];
  const published = existing?.status === 'published';

  const makeFacts = () => buildFacts({ firstName: first, start, end, today, lessons: data.lessons, surahName, focusLabel: (f) => t(`focus.${f}` as StrKey),
    extra: { home: data.home, revisionDates: data.revisionDates, surahs, earned: data.earned, badgeTitle: (c) => { const a = achievements.find((x) => x.code === c); return a ? (lang === 'ar' ? a.title_ar : a.title_en) : c; } } });
  const preset = (days: number) => { setEnd(today); setStart(addDays(today, -(days - 1))); };

  const generate = async () => {
    setErr(null); setNotice(null); setBusy(true);
    const f = makeFacts(); setFacts(f);
    const plain = templateReport(f, lang);
    const useTemplate = (why: StrKey | null) => { setBody(plain); setGenerated(plain); setSource('template'); setModel(null); setNotice(why ? t(why) : null); };
    try {
      if (f.lessons === 0) { setBody(''); setGenerated(null); setNotice(t('rep.noLessons')); return; }
      if (!data.ai?.enabled) return useTemplate('rep.aiOff');
      const res = await supabase.functions.invoke('draft-report', { body: { student_id: studentId, facts: f, lang } });
      if (res.error) {
        let code = ''; try { code = ((await (res.error as { context?: Response }).context?.json()) as { error?: string })?.error ?? ''; } catch { /* ignore */ }
        return useTemplate(code === 'not_configured' ? 'rep.aiNotConfigured' : code === 'refused' ? 'rep.aiLimit' : 'rep.aiFailed');
      }
      const text = String((res.data as { text?: string })?.text ?? '');
      const verdict = validateReport(text, f, allNames);
      if (!verdict.ok) return useTemplate('rep.aiRejected');
      setBody(text); setGenerated(text); setSource('ai'); setModel((res.data as { model?: string }).model ?? null);
      setNotice(t('rep.aiOk'));
      reload();
    } catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
    finally { setBusy(false); }
  };

  const save = async (status: 'draft' | 'published') => {
    setErr(null);
    if (!body.trim()) return setErr(t('rep.empty'));
    if (status === 'published' && !window.confirm(t('rep.confirmPublish'))) return;
    setBusy(true);
    try {
      const f = facts ?? makeFacts();
      const edited = generated != null && body.trim() !== generated.trim();
      const src: Source = generated == null ? (existing?.source ?? 'manual') : edited ? 'manual' : source;
      must(await supabase.from('student_reports').upsert({
        student_id: studentId, period_start: start, period_end: end, body: body.trim(), facts: f, source: src, model: src === 'ai' ? model : null,
        status, created_by: profile.id,
      }, { onConflict: 'student_id,period_start,period_end' }).select('id'));
      setNotice(status === 'published' ? t('rep.published') : t('rep.savedDraft'));
      reload();
    } catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
    setBusy(false);
  };
  const remove = async () => {
    if (!existing || !window.confirm(t('form.confirmDelete'))) return;
    setBusy(true);
    const { error: e } = await supabase.from('student_reports').delete().eq('id', existing.id);
    setBusy(false);
    if (e) setErr(e.message); else { setBody(''); reload(); }
  };

  const f0 = facts ?? makeFacts();
  return (
    <div className="stack-lg" style={{ maxWidth: 760, margin: '0 auto' }}>
      <div className="row-between"><Link to={`/teacher/${studentId}`}>← {t('back')}</Link>
        {existing && <span className={`chip ${published ? 'chip-ok' : 'chip-warn'}`}>{published ? t('form.published') : t('form.isDraft')}</span>}</div>
      <div><h1>{t('rep.title', { name: student.full_name })}</h1><p className="muted">{t('rep.sub')}</p></div>

      <Card title={t('rep.period')}>
        <div className="filters" role="group" aria-label={t('rep.period')}>
          <button type="button" onClick={() => preset(7)}>{t('rep.last7')}</button>
          <button type="button" onClick={() => preset(30)}>{t('rep.last30')}</button>
        </div>
        <div className="inline-form">
          <div className="field"><label htmlFor="rs">{t('rep.from')}</label><input id="rs" type="date" max={end} value={start} onChange={(e) => e.target.value && setStart(e.target.value)} /></div>
          <div className="field"><label htmlFor="re">{t('rep.to')}</label><input id="re" type="date" max={today} value={end} onChange={(e) => e.target.value && setEnd(e.target.value)} /></div>
        </div>
        <p className="small muted">{t('rep.factsLine', { n: f0.lessons, came: f0.attendance.present + f0.attendance.late })}</p>
        {thinData(f0) && f0.lessons > 0 && <p className="note">{t('rep.thin')}</p>}
        <p className="small muted">{t('rep.privacy')}</p>
        <div className="item-actions">
          <button type="button" className="btn" disabled={busy || f0.lessons === 0} onClick={generate}>{data.ai?.enabled ? t('rep.generateAi') : t('rep.generate')}</button>
        </div>
        {data.ai && <p className="small muted">{data.ai.enabled ? t('rep.aiOn', { used: data.ai.used, cap: data.ai.cap }) : t('rep.aiOff')}</p>}
      </Card>

      <Card title={t('rep.draft')}>
        {err && <ErrorNote message={err} />}
        {notice && <p className="note note-ok" role="status">{notice}</p>}
        {source === 'ai' && body && <p className="small muted">{t('rep.aiWarn')}</p>}
        <textarea aria-label={t('rep.draft')} rows={9} value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="item-actions">
          <button type="button" className="btn btn-big" disabled={busy} onClick={() => save('published')}>{t('rep.approve')}</button>
          <button type="button" className="btn btn-line" disabled={busy} onClick={() => save('draft')}>{published ? t('form.unpublish') : t('form.saveDraft')}</button>
          {existing && !published && <button type="button" className="btn btn-danger" disabled={busy} onClick={remove}>{t('form.delete')}</button>}
        </div>
      </Card>

      <Card title={t('rep.history')}>
        {data.reports.length === 0 ? <Empty>{t('rep.noneYet')}</Empty> : (
          <div className="items">{data.reports.map((r) => (
            <article key={r.id} className="item">
              <div className="item-head"><strong>{fmtShort(r.period_start, lang)} – {fmtShort(r.period_end, lang)}</strong>
                <span className={`chip ${r.status === 'published' ? 'chip-ok' : 'chip-warn'}`}>{r.status === 'published' ? t('form.published') : t('form.isDraft')}</span></div>
              <button type="button" className="btn btn-line" style={{ alignSelf: 'flex-start' }} onClick={() => { setStart(r.period_start); setEnd(r.period_end); }}>{t('rep.open')}</button>
            </article>))}</div>
        )}
      </Card>
    </div>
  );
}
