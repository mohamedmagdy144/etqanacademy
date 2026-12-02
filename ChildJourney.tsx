import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useStudentBundle } from '../../components/StudentReport';
import { useI18n } from '../../lib/i18n';
import { useRef_ } from '../../lib/data';
import { useAuth } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import { Avatar, ErrorNote, Spinner } from '../../components/ui';
import { attended, buildJourney, coverage, currentMissions, levelOf, missionCount, stars, streak, versesMemorized } from '../../lib/progress';
import { todayStr } from '../../lib/dates';
import { nextToRevise, revisionItems } from '../../lib/revision';
import { badgeProgress } from '../../lib/progress';
import type { StrKey } from '../../lib/strings';

const BADGE_ICON: Record<string, string> = {
  streak_7: 'M26 11c2 8 11 11 11 22a11 11 0 0 1 -22 0c0 -5 2 -7 5 -9c0 3 2 5 4 5c-2 -7 0 -12 2 -18z',
  first_lesson: 'M26 10l5.2 11 12 1.5-8.8 8.3 2.3 11.8L26 36l-10.7 6.6 2.3-11.8-8.8-8.3 12-1.5z',
  five_lessons: 'M14 14h24v24H14z M14 22h24',
  first_surah: 'M12 18c6-3 11-3 14 1v22c-3-4-8-4-14-1z M40 18c-6-3-11-3-14 1v22c3-4 8-4 14-1z',
};

export function ChildJourney() {
  const { studentId = '' } = useParams();
  const { t, lang } = useI18n();
  const { surahs, achievements, surahName } = useRef_();
  const { profile } = useAuth();
  const { data, error, loading, reload } = useStudentBundle(studentId);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const today = todayStr();

  const calc = useMemo(() => {
    if (!data) return null;
    const published = data.lessons.filter((l) => l.status === 'published');
    const journey = buildJourney(surahs, coverage(published, today));
    const missions = currentMissions(data.missions, today);
    const missionStars = data.missions.filter((m) => missionCount(m) >= m.target).reduce((n, m) => n + m.stars, 0);
    const total = stars({ verses: versesMemorized(journey), attendedLessons: published.filter(attended).length, revisionDays: data.revisionDates.length, missionStars });
    const rev = nextToRevise(revisionItems(published, data.home, surahs, today), 3);
    const goals = Object.entries(badgeProgress({ lessons: published, surahs, revisionDates: data.revisionDates, missions: data.missions, today })).filter(([, v]) => v.have < v.need).slice(0, 2);
    return { journey, missions, total, lv: levelOf(total), streak: streak(data.revisionDates, today), rev, goals };
  }, [data, surahs, today]);

  if (error) return <div className="kid"><div className="kid-in"><ErrorNote message={error} /></div></div>;
  if (loading && !data) return <div className="kid"><Spinner /></div>;
  if (!data || !calc) return <div className="kid"><Spinner /></div>;

  const { student } = data;
  const firstName = student.full_name.split(' ')[0];
  const cur = calc.journey.find((j) => j.state === 'current');
  const revisedToday = data.revisionDates.includes(today);
  const doneCount = calc.missions.filter((m) => missionCount(m) >= m.target).length;
  const lastDone = [...calc.journey].reverse().find((j) => j.state === 'done');
  const curIdx = cur ? calc.journey.indexOf(cur) : -1;
  const pathNodes = [lastDone, cur, curIdx >= 0 ? calc.journey[curIdx + 1] : undefined, curIdx >= 0 ? calc.journey[curIdx + 2] : undefined].filter(Boolean) as typeof calc.journey;
  const remaining = calc.journey.filter((j) => j.state !== 'done').length;
  const earnedCodes = new Set(data.achievements.map((a) => a.code));

  const act = async (fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(true); setErr(null);
    const { error: e } = await fn();
    setBusy(false);
    if (e) setErr(e.message); else reload();
  };
  const X = [90, 260, 90, 260];
  const Y = [50, 180, 310, 440];
  // The path is drawn through the nodes we actually have.
  const d = pathNodes.map((_, i) => `${i ? 'C' : 'M'}${i ? ` ${X[i - 1]} ${Y[i - 1] + 65}, ${X[i]} ${Y[i] - 65}, ` : ''}${X[i]} ${Y[i]}`).join(' ');
  const H = Math.max(200, Y[Math.max(0, pathNodes.length - 1)] + 80);

  return (
    <div className="kid">
      <svg className="sky" viewBox="0 0 390 220" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
        <g fill="#F3C34F" fillOpacity=".9"><path d="M330 40l2.2 5.8 5.8 2.2-5.8 2.2-2.2 5.8-2.2-5.8-5.8-2.2 5.8-2.2z" /><path d="M286 110l1.6 4.2 4.2 1.6-4.2 1.6-1.6 4.2-1.6-4.2-4.2-1.6 4.2-1.6z" /><path d="M60 150l1.6 4.2 4.2 1.6-4.2 1.6-1.6 4.2-1.6-4.2-4.2-1.6 4.2-1.6z" /></g>
        <g fill="#A9D3CB" fillOpacity=".6"><circle cx="360" cy="96" r="2" /><circle cx="250" cy="30" r="1.6" /><circle cx="30" cy="90" r="2" /><circle cx="205" cy="140" r="1.6" /></g>
        <path d="M300 150a38 38 0 1 0 38 38a30 30 0 0 1 -38 -38z" fill="#F3C34F" fillOpacity=".18" />
      </svg>
      <div className="kid-in">
        <div className="kid-top">
          <Link className="btn btn-quiet" to={profile?.role === 'admin' ? `/admin/student/${student.id}` : `/parent/${student.id}`}>{t('child.back')}</Link>
        </div>

        <div className="stack" style={{ gap: 6 }}>
          <div className="ar-text" dir="rtl" lang="ar" style={{ fontSize: 22, color: '#F3C34F' }}>رحلتي مع القرآن</div>
          <div className="row" style={{ gap: 12 }}><Avatar kind={student.avatar} size={48} /><h1 style={{ fontSize: 30 }}>{t('child.hello', { name: firstName })}</h1></div>
          <p style={{ color: '#CFE5E0' }}>{cur ? t('child.onWay', { surah: surahName(cur.surah.number) }) : calc.journey.length ? t('child.allDone') : ''}</p>
          {student.is_sample && <span className="chip chip-sample" style={{ alignSelf: 'flex-start' }}>{t('sample')}</span>}
        </div>

        <div className="chips">
          <div className="chipbox"><svg width="26" height="26" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 4l4.7 10 10.8 1.3-8 7.5 2.1 10.7L20 28l-9.6 5.5 2.1-10.7-8-7.5L15.3 14z" fill="#F3C34F" /></svg><div><b>{calc.total}</b><span>{t('child.stars')}</span></div></div>
          <div className="chipbox"><svg width="26" height="26" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 4c1 7 9 10 9 20a9 9 0 0 1 -18 0c0 -4 2 -6 4 -8c0 3 2 4 3 4c-2 -6 0 -11 2 -16z" fill="#7FD1B9" /></svg><div><b>{calc.streak}</b><span>{t('child.streak')}</span></div></div>
          <div className="chipbox"><svg width="26" height="26" viewBox="0 0 40 40" aria-hidden="true"><path d="M6 32l9-16 6 9 4-6 9 13z" fill="#F2F5F3" /></svg><div><b>{calc.lv.level}</b><span>{t('child.level')}</span></div></div>
        </div>
        <div><div className="bar" aria-hidden="true"><div style={{ width: `${calc.lv.into}%`, background: '#F3C34F' }} /></div></div>

        {err && <ErrorNote message={err} />}

        <section className="panel">
          <div className="row-between"><h2 style={{ fontSize: 18 }}>{t('child.missions')}</h2><span className="small">{t('child.missionsDone', { a: doneCount, b: calc.missions.length })}</span></div>
          {calc.missions.length === 0 && <p className="small">{t('child.noMissions')}</p>}
          {calc.missions.map((m) => {
            const n = missionCount(m);
            const finished = n >= m.target;
            const tickedToday = !!m.mission_checkins?.some((c) => c.checkin_date === today);
            return (
              <div key={m.id} className="mission">
                <div style={{ fontWeight: 500 }}>{m.title}</div>
                <div className="bar"><div style={{ width: `${Math.min(100, (n / m.target) * 100)}%`, background: finished ? '#F3C34F' : '#7FD1B9' }} /></div>
                <div className="row-between">
                  <span className="small">{n} {t('of')} {m.target} · {t('child.stars.n', { n: m.stars })}</span>
                  {tickedToday
                    ? <span className="small pop" style={{ color: '#F3C34F' }}>✓ {t('child.ticked')}</span>
                    : !finished && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => act(() => supabase.from('mission_checkins').insert({ mission_id: m.id, checkin_date: today }))}>{t('child.tick')}</button>}
                </div>
              </div>
            );
          })}
        </section>

        {calc.rev.length > 0 && (
          <section className="panel" aria-label={t('child.revChallenge')}>
            <h2 style={{ fontSize: 18 }}>{t('child.revChallenge')}</h2>
            {calc.rev.map((i) => {
              const done = data.home.some((h) => h.surah === i.surah && h.revised_on === today);
              return (
                <div key={i.surah} className="row-between mission">
                  <span style={{ fontWeight: 500 }}>{surahName(i.surah)}{i.status === 'ok' ? '' : ' ⏰'}</span>
                  {done ? <span className="small pop" style={{ color: '#F3C34F' }}>✓ {t('child.ticked')}</span>
                    : <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => act(() => supabase.from('home_revisions').insert({ student_id: student.id, surah: i.surah, revised_on: today }))}>{t('child.tick')}</button>}
                </div>
              );
            })}
            <p className="small">{t('child.revHelp')}</p>
          </section>
        )}
        {calc.goals.length > 0 && (
          <section className="panel">
            <h2 style={{ fontSize: 18 }}>{t('goal.title')}</h2>
            {calc.goals.map(([k, v]) => (
              <div key={k} className="mission"><div className="row-between"><span>{t(`goal.${k}` as StrKey)}</span><span className="small num">{v.have} {t('of')} {v.need}</span></div>
                <div className="bar"><div style={{ width: `${(v.have / v.need) * 100}%`, background: '#F3C34F' }} /></div></div>
            ))}
            <p className="small">{t('goal.note')}</p>
          </section>
        )}

        {pathNodes.length > 0 && (
          <section className="stack" style={{ gap: 8 }}>
            <h2 style={{ fontSize: 18 }}>{t('child.path')}</h2>
            <svg viewBox={`0 0 350 ${H}`} width="100%" style={{ display: 'block', maxWidth: 350, margin: '0 auto' }} role="img"
              aria-label={pathNodes.map((n) => surahName(n.surah.number)).join(' → ')} direction="ltr">
              {pathNodes.length > 1 && <path d={d} fill="none" stroke="#2C6F65" strokeWidth="10" strokeLinecap="round" strokeDasharray="1 16" />}
              {pathNodes.map((n, i) => {
                const x = X[i], y = Y[i];
                const left = x < 175;
                const tx = left ? x + 42 : x - 42;
                const anchor = left ? 'start' : 'end';
                return (
                  <g key={n.surah.number}>
                    {n.state === 'done' && <><circle cx={x} cy={y} r="28" fill="#7FD1B9" /><path d={`M${x - 12} ${y}l8 8 15-16`} fill="none" stroke="#0B3B35" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" /></>}
                    {n.state === 'current' && <><circle cx={x} cy={y} r="38" fill="#F3C34F" fillOpacity=".22" /><circle cx={x} cy={y} r="30" fill="#F3C34F" /><text x={x} y={y + 6} textAnchor="middle" fontSize="16" fontWeight="600" fill="#0B3B35">{n.covered}/{n.surah.verses}</text></>}
                    {n.state === 'ahead' && <circle cx={x} cy={y} r="26" fill="#14574E" stroke="#5E948B" strokeWidth="2.5" strokeDasharray="5 5" />}
                    <text x={tx} y={y - 4} textAnchor={anchor} fontSize="16" fontWeight="500" fill="#F2F5F3" fontFamily="Readex Pro, system-ui, sans-serif">{n.surah.name_en}</text>
                    <text x={tx} y={y + 20} textAnchor={anchor} fontSize="20" fill={n.state === 'current' ? '#F3C34F' : '#A9D3CB'} fontFamily="Amiri, serif">{n.surah.name_ar}</text>
                  </g>
                );
              })}
            </svg>
            {remaining > 0 && <p className="small" style={{ textAlign: 'center' }}>{t('child.more', { n: remaining })}</p>}
          </section>
        )}

        <section className="stack" style={{ gap: 12 }}>
          <h2 style={{ fontSize: 18 }}>{t('child.badges')}</h2>
          <div className="badges">
            {achievements.map((a) => {
              const got = earnedCodes.has(a.code);
              return (
                <div key={a.code} className="stack" style={{ alignItems: 'center', gap: 6 }}>
                  <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true">
                    {got ? <><circle cx="26" cy="26" r="26" fill="#F3C34F" /><path d={BADGE_ICON[a.code] ?? BADGE_ICON.first_lesson} fill="#0B3B35" stroke="#0B3B35" strokeWidth="2" strokeLinejoin="round" /></>
                      : <circle cx="26" cy="26" r="24.5" fill="#14574E" stroke="#5E948B" strokeWidth="2.5" strokeDasharray="5 5" />}
                  </svg>
                  <span style={{ color: got ? '#F2F5F3' : '#A9D3CB' }}>{lang === 'ar' ? a.title_ar : a.title_en}</span>
                </div>
              );
            })}
          </div>
          {earnedCodes.size === 0 && <p className="small">{t('child.noBadges')}</p>}
        </section>

        {revisedToday
          ? <div className="panel pop" style={{ textAlign: 'center' }}>{t('child.revisedDone')}</div>
          : <button type="button" className="btn btn-gold btn-big" disabled={busy} onClick={() => act(() => supabase.from('revision_logs').insert({ student_id: student.id, log_date: today }))}>{t('child.revised')}</button>}
        <p className="small">{t('child.formula')}</p>
      </div>
    </div>
  );
}

