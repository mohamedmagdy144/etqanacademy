import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { StudentLoader } from '../../components/StudentReport';
import { Card, ErrorNote } from '../../components/ui';
import { useI18n } from '../../lib/i18n';
import { supabase } from '../../lib/supabase';
import { todayStr, weekStart } from '../../lib/dates';

function MissionForm({ studentId, onDone }: { studentId: string; onDone: () => void }) {
  const { t } = useI18n();
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState(3);
  const [starsN, setStars] = useState(10);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    const { error } = await supabase.from('weekly_missions').insert({ student_id: studentId, title: title.trim(), target, stars: starsN, week_start: weekStart(todayStr()) });
    setBusy(false);
    if (error) setErr(error.message); else { setTitle(''); onDone(); }
  };
  return (
    <Card title={t('form.missions')}>
      {err && <ErrorNote message={err} />}
      <form className="inline-form" onSubmit={submit}>
        <div className="field" style={{ flex: '3 1 240px' }}><label htmlFor="mt">{t('form.missionTitle')}</label>
          <input id="mt" required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="field" style={{ flex: '0 1 100px' }}><label htmlFor="mn">{t('form.missionTarget')}</label>
          <input id="mn" type="number" min={1} max={14} value={target} onChange={(e) => setTarget(Number(e.target.value))} /></div>
        <div className="field" style={{ flex: '0 1 100px' }}><label htmlFor="ms">{t('form.missionStars')}</label>
          <input id="ms" type="number" min={0} max={100} value={starsN} onChange={(e) => setStars(Number(e.target.value))} /></div>
        <button className="btn" disabled={busy || !title.trim()}>{t('form.addMission')}</button>
      </form>
    </Card>
  );
}

export function TeacherStudent() {
  const { studentId = '' } = useParams();
  const { t } = useI18n();
  const [key, setKey] = useState(0);
  return (
    <>
      <div className="row-between no-print" style={{ marginBottom: 12 }}>
        <Link to="/teacher">← {t('back')}</Link>
        <div className="row"><Link className="btn btn-line" to={`/teacher/${studentId}/report`}>{t('rep.open2')}</Link>
        <Link className="btn" to={`/teacher/${studentId}/lesson`}>{t('teacher.record')}</Link></div>
      </div>
      <StudentLoader key={key} studentId={studentId} mode="staff" />
      <div className="no-print" style={{ marginTop: 24 }}><MissionForm studentId={studentId} onDone={() => setKey(key + 1)} /></div>
    </>
  );
}
