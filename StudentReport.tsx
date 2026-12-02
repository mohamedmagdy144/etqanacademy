import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAsync } from '../lib/hooks';
import { loadStudentBundle, type StudentBundle } from '../lib/queries';
import { useI18n } from '../lib/i18n';
import { useRef_ } from '../lib/data';
import { supabase } from '../lib/supabase';
import { ErrorNote, Spinner, Card, Bar, Empty, SampleTag, Avatar, Fold } from './ui';
import { Glance, LearningProfileCard, NextGoals, PeriodSummary, RevisionPlan } from './Learning';
import { revisionItems } from '../lib/revision';
import {
  attended, bestStreak, buildJourney, coverage, monthAttendance, skill, streak, versesMemorized, versesTotal, weeklyRetention,
  currentMissions, missionCount, stars, levelOf, type SkillKey,
} from '../lib/progress';
import { ageFrom, daysInMonth, firstDow, fmtDate, fmtMonth, fmtShort, monthKey, shiftMonth, todayStr, weekdayNames } from '../lib/dates';
import { AVATARS, type Lesson } from '../lib/types';
import type { StrKey } from '../lib/strings';

export function useStudentBundle(studentId: string) {
  return useAsync(() => loadStudentBundle(studentId), [studentId]);
}

export function LessonLine({ l, teacher }: { l: Lesson; teacher?: string }) {
  const { t, lang } = useI18n();
  const { surahName } = useRef_();
  return (
    <div className="lesson">
      <div className="row-between">
        <strong>{fmtDate(l.lesson_date, lang)}</strong>
        <div className="tags">
          <span className={`chip ${l.attendance === 'present' || l.attendance === 'late' ? 'chip-ok' : 'chip-warn'}`}>{t(`att.${l.attendance}` as StrKey)}</span>
          {l.status === 'draft' && <span className="chip chip-warn">{t('form.isDraft')}</span>}
        </div>
      </div>
      {l.new_surah != null && <div className="small">{t('history.new')}: {surahName(l.new_surah)} {l.new_from}–{l.new_to}</div>}
      {!!l.lesson_revisions?.length && (
        <div className="small">{t('history.revised')}: {l.lesson_revisions.map((r) => `${surahName(r.surah)} (${t(`result.${r.result}` as StrKey)})`).join('، ')}</div>
      )}
      {l.focus_areas.length > 0 && <div className="tags">{l.focus_areas.map((f) => <span key={f} className="chip chip-warn">{t(`focus.${f}` as StrKey)}</span>)}</div>}
      {l.parent_note && <p className="small">{l.parent_note}</p>}
      {teacher && <div className="small muted">{teacher}</div>}
    </div>
  );
}

function RetentionChart({ points }: { points: { week: string; pct: number }[] }) {
  const { t, lang } = useI18n();
  const W = 540, H = 230, L = 44, R = 30, T = 34, B = 180;
  const xs = (i: number) => (points.length === 1 ? (L + W - R) / 2 : L + (i * (W - R - L)) / (points.length - 1));
  const ys = (p: number) => B - (p / 100) * (B - T);
  const pts = points.map((p, i) => `${xs(i)},${ys(p.pct)}`).join(' ');
  const label = `${t('ret.title')}: ${points.map((p) => p.pct + '%').join(', ')}`;
  return (
    <div style={{ overflowX: 'auto' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ minWidth: 380, display: 'block' }} role="img" aria-label={label} direction="ltr">
        {[0, 25, 50, 75, 100].map((g) => (
          <g key={g}><line x1={L} x2={W - R} y1={ys(g)} y2={ys(g)} stroke="#DCE6E2" /><text x={L - 8} y={ys(g) + 4} fontSize="12" fill="#5A726D" textAnchor="end">{g}%</text></g>
        ))}
        {points.length > 1 && <polyline points={pts} fill="none" stroke="#1F7A6B" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />}
        {points.map((p, i) => (
          <g key={p.week}>
            <circle cx={xs(i)} cy={ys(p.pct)} r={i === points.length - 1 ? 6.5 : 4.5} fill={i === points.length - 1 ? '#1F7A6B' : '#fff'} stroke="#1F7A6B" strokeWidth="2.5" />
            <text x={xs(i)} y={B + 22} fontSize="12" fill="#5A726D" textAnchor="middle">{fmtShort(p.week, lang)}</text>
            {i === points.length - 1 && <text x={xs(i)} y={ys(p.pct) - 12} fontSize="14" fontWeight="600" fill="#0D4A42" textAnchor="middle">{p.pct}%</text>}
          </g>
        ))}
      </svg>
    </div>
  );
}

function AttendanceCard({ lessons }: { lessons: Lesson[] }) {
  const { t, lang } = useI18n();
  const [month, setMonth] = useState(monthKey(todayStr()));
  const a = monthAttendance(lessons, month);
  const cells: (number | null)[] = [...Array(firstDow(month)).fill(null), ...Array.from({ length: daysInMonth(month) }, (_, i) => i + 1)];
  return (
    <Fold title={t('att.title')} aside={fmtMonth(month, lang)}>
      <div className="row no-print">
        <button type="button" className="btn btn-line" aria-label="‹" onClick={() => setMonth(shiftMonth(month, -1))}>{lang === 'ar' ? '›' : '‹'}</button>
        <button type="button" className="btn btn-line" aria-label="›" onClick={() => setMonth(shiftMonth(month, 1))}>{lang === 'ar' ? '‹' : '›'}</button>
      </div>
      <div className="cal">
        {weekdayNames(lang).map((d) => <div key={d} className="dow">{d}</div>)}
        {cells.map((n, i) => {
          if (n === null) return <div key={`b${i}`} />;
          const key = `${month}-${String(n).padStart(2, '0')}`;
          const st = a.byDate.get(key);
          return <div key={key} className={`d num ${st ?? ''}`}>{n}</div>;
        })}
      </div>
      <div className="legend">
        <span><i style={{ background: '#1F7A6B' }} />{t('att.present')}</span>
        <span><i style={{ background: '#C98A0B' }} />{t('att.late')}</span>
        <span><i style={{ borderColor: '#B5532F' }} />{t('att.excused')}</span>
        <span><i style={{ background: '#B5532F' }} />{t('att.absent')}</span>
      </div>
      <p className="small muted">{a.total ? t('stat.attendanceOf', { a: a.attended, b: a.total }) : t('stat.attendanceNone')}</p>
    </Fold>
  );
}

export function StudentReport({ bundle, reload, mode }: { bundle: StudentBundle; reload: () => void; mode: 'parent' | 'staff' }) {
  const { t, lang } = useI18n();
  const { surahs, achievements, surahName } = useRef_();
  const { student, lessons, revisionDates, missions, achievements: earned, teachers, home } = bundle;
  const today = todayStr();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const published = useMemo(() => lessons.filter((l) => l.status === 'published'), [lessons]);
  const cov = useMemo(() => coverage(published, today), [published, today]);
  const journey = useMemo(() => buildJourney(surahs, cov), [surahs, cov]);
  const done = journey.filter((j) => j.state === 'done').length;
  const cur = journey.find((j) => j.state === 'current');
  const retention = useMemo(() => weeklyRetention(published), [published]);
  const att = monthAttendance(published, monthKey(today));
  const lastWithNote = published.find((l) => l.parent_note && attended(l)) ?? published.find((l) => l.parent_note);
  const lastHome = published.find((l) => l.home_practice);
  const lastTeacher = lastWithNote ? teachers.get(lastWithNote.teacher_id) : undefined;
  const revisedToday = revisionDates.includes(today);
  const curStreak = streak(revisionDates, today);
  const age = ageFrom(student.birth_date);
  const classInfo = bundle.classes[0];
  const missionStars = missions.filter((m) => missionCount(m) >= m.target).reduce((n, m) => n + m.stars, 0);
  const starTotal = stars({ verses: versesMemorized(journey), attendedLessons: published.filter(attended).length, revisionDays: revisionDates.length, missionStars });
  const lv = levelOf(starTotal);
  const thisWeek = currentMissions(missions, today);
  const revItems = useMemo(() => revisionItems(published, home, surahs, today), [published, home, surahs, today]);

  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(true); setErr(null);
    const { error } = await fn();
    setBusy(false);
    if (error) setErr(error.message); else reload();
  };
  const logToday = () => run(() => supabase.from('revision_logs').insert({ student_id: student.id, log_date: today }));
  const undoToday = () => run(() => supabase.from('revision_logs').delete().eq('student_id', student.id).eq('log_date', today));
  const setAvatar = async (a: string) => { setBusy(true); const { error } = await supabase.rpc('set_student_avatar', { p_student: student.id, p_avatar: a }); setBusy(false); if (error) setErr(error.message); else { setPicking(false); reload(); } };

  const skillKeys: SkillKey[] = ['recitation', 'tajweed', 'participation'];

  return (
    <>
      <div className="hero">
        <div className="hero-in">
          <div className="stack" style={{ gap: 8 }}>
            <div className="small" style={{ color: '#A9D3CB' }}>
              {mode === 'parent' ? t('nav.children') : t('student.progress')} <SampleTag show={student.is_sample} />
            </div>
            <div className="row" style={{ gap: 14 }}>
              <Avatar kind={student.avatar} size={52} />
              <h1 style={{ color: '#fff' }}>{student.full_name}</h1>
            </div>
            <div className="small" style={{ color: '#CFE5E0' }}>
              {[age != null ? t('students.age', { n: age }) : null, classInfo ? `${classInfo.name}${classInfo.schedule ? ' · ' + classInfo.schedule : ''}` : null].filter(Boolean).join(' · ')}
            </div>
          </div>
          <div className="row no-print">
            {mode === 'parent' && <Link className="btn btn-gold" to={`/child/${student.id}`}>{t('child.view')}</Link>}
            <button type="button" className="btn btn-line" onClick={() => window.print()}>{t('print')}</button>
          </div>
        </div>
      </div>

      {err && <ErrorNote message={err} />}

      <div className="stack-lg pull">
        <div className="grid-auto">
          <Card className="tile">
            <div className="label">{t('stat.verses')}</div>
            <div className="big">{versesMemorized(journey)} <small>{t('of')} {versesTotal(journey)}</small></div>
            <Bar pct={versesTotal(journey) ? (versesMemorized(journey) / versesTotal(journey)) * 100 : 0} />
            <div className="small muted">{t('stat.versesSub')}</div>
          </Card>
          <Card className="tile">
            <div className="label">{t('stat.streak')}</div>
            <div className="big">{curStreak} <small>{t('days')}</small></div>
            <div className="small muted">{t('stat.streakSub', { n: bestStreak(revisionDates) })}</div>
          </Card>
          <Card className="tile">
            <div className="label">{t('stat.attendance')}</div>
            <div className="big">{att.attended} <small>{att.total ? `${t('of')} ${att.total}` : ''}</small></div>
            <div className="small muted">{att.total ? (att.excused ? `${t('att.excused')}: ${att.excused}` : '') : t('stat.attendanceNone')}</div>
          </Card>
          <Card className="tile">
            <div className="label">{t('stat.memory')}</div>
            <div className="big">{retention.length ? <>{retention[retention.length - 1].pct}<small>%</small></> : <small>{t('stat.memoryNone')}</small>}</div>
            <div className="small muted">{t('stat.memorySub')}</div>
          </Card>
        </div>

        {published.length === 0 ? (
          <Card><Empty>{t('parent.noLessons')}</Empty></Card>
        ) : (
          <>
            <Glance lessons={published} surahs={surahs} items={revItems} />
            <PeriodSummary lessons={published} home={home} revisionDates={revisionDates} surahs={surahs} />
            <div className="cols">
              <Fold className="grow3" title={t('journey.title')}
                aside={t('journey.sub', { done, cur: cur ? 1 : 0, ahead: journey.filter((j) => j.state === 'ahead').length })}>
                <div className="surah-grid">
                  {journey.slice(0, done + 1 + 8).map((j) => (
                    <div key={j.surah.number} className={`surah-cell ${j.state === 'current' ? 'cur' : j.state}`}>
                      <div className="st">
                        {j.state === 'done' && <><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="#1F7A6B" /><path d="M4.5 8.2l2.3 2.3 4.7-4.9" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>{t('journey.complete')}</>}
                        {j.state === 'current' && <><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="none" stroke="#C98A0B" strokeWidth="2" /><circle cx="8" cy="8" r="3" fill="#C98A0B" /></svg>{t('journey.progress', { a: j.covered, b: j.surah.verses })}</>}
                        {j.state === 'ahead' && <><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="none" stroke="#9FB2AC" strokeWidth="1.5" strokeDasharray="2.5 2.5" /></svg>{t('journey.ahead')}</>}
                      </div>
                      <div className="nm" dir="ltr" style={{ textAlign: 'start' }}>{j.surah.name_en}</div>
                      <div className="row-between" style={{ gap: 6 }}>
                        <span className="ar" dir="rtl" lang="ar">{j.surah.name_ar}</span>
                        <span className="small muted num">{j.surah.verses} {t('verses')}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </Fold>

              <div className="grow2 stack-lg">
                <Card title={t('note.title')}>
                  {lastWithNote?.parent_note ? (
                    <>
                      <p>{lastWithNote.parent_note}</p>
                      <div className="small muted">{[lastTeacher, fmtDate(lastWithNote.lesson_date, lang)].filter(Boolean).join(' · ')}</div>
                    </>
                  ) : <Empty>{t('note.none')}</Empty>}
                </Card>
                <Card className="soft" title={t('home.title')}>
                  {lastHome?.home_practice ? (
                    <ul className="dots">{lastHome.home_practice.split(/\n+/).filter(Boolean).map((x, i) => <li key={i}>{x}</li>)}</ul>
                  ) : <Empty>{t('home.none')}</Empty>}
                </Card>
              </div>
            </div>

            <div className="cols">
              <div className="grow1"><RevisionPlan items={revItems} mode={mode} studentId={student.id} home={home} onChange={reload} /></div>
              <div className="grow1"><LearningProfileCard lessons={published} revisionDates={revisionDates} /></div>
            </div>

            <div className="cols">
              <Fold className="grow1" title={t('ret.title')}>
                <p className="small muted">{t('ret.sub')}</p>
                {retention.length ? <RetentionChart points={retention} /> : <Empty>{t('ret.none')}</Empty>}
              </Fold>
              <Fold className="grow1" title={t('skills.title')}>
                <div className="stack">
                  {skillKeys.map((k) => {
                    const s = skill(published, k);
                    return (
                      <div key={k} className="stack" style={{ gap: 6 }}>
                        <div className="row-between"><span style={{ fontWeight: 500 }}>{t(`skills.${k}` as StrKey)}</span>
                          <span className="small" style={{ color: '#0D4A42', fontWeight: 500 }}>{s ? t(`level.${s.level}` as StrKey) : ''}</span></div>
                        {s ? <Bar pct={s.pct} /> : <span className="small muted">{t('skills.none')}</span>}
                      </div>
                    );
                  })}
                  <p className="small muted">{t('skills.note')}</p>
                </div>
              </Fold>
            </div>
          </>
        )}

        <div className="cols">
          <div className="grow1"><AttendanceCard lessons={lessons} /></div>
          <Card className="grow1" title={t('miles.title')}>
            {earned.length === 0 ? <Empty>{t('miles.none')}</Empty> : (
              <div className="miles">
                {earned.map((e) => {
                  const a = achievements.find((x) => x.code === e.code);
                  return (
                    <div key={e.code} className="mile">
                      <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" style={{ flex: 'none' }}><circle cx="20" cy="20" r="20" fill="#0D4A42" /><path d="M20 9.5l3.1 6.6 7.2.9-5.3 5 1.4 7.1-6.4-3.6-6.4 3.6 1.4-7.1-5.3-5 7.2-.9z" fill="#F3C34F" /></svg>
                      <div><div style={{ fontWeight: 500 }}>{a ? (lang === 'ar' ? a.title_ar : a.title_en) : e.code}</div>
                        <div className="small muted">{fmtShort(e.awarded_at.slice(0, 10), lang)}</div></div>
                    </div>
                  );
                })}
              </div>
            )}
            <NextGoals lessons={lessons} surahs={surahs} revisionDates={revisionDates} missions={missions} />
            <div className="small muted">{t('child.formula')} ({starTotal} · {t('child.level')} {lv.level})</div>
          </Card>
        </div>

        {thisWeek.length > 0 && (
          <Card title={t('child.missions')}>
            <div className="grid-auto">
              {thisWeek.map((m) => (
                <div key={m.id} className="stack" style={{ gap: 6 }}>
                  <div style={{ fontWeight: 500 }}>{m.title}</div>
                  <Bar pct={(missionCount(m) / m.target) * 100} />
                  <div className="small muted">{missionCount(m)} {t('of')} {m.target} · {t('child.stars.n', { n: m.stars })}</div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {mode === 'parent' && (
          <div className="cols no-print">
            <Card className="grow1" title={t('practice.title')}>
              <p className="small muted">{t('practice.help')}</p>
              {revisedToday ? (
                <div className="row"><span className="note note-ok">{t('practice.done')}</span>
                  <button type="button" className="btn btn-line" disabled={busy} onClick={undoToday}>{t('practice.undo')}</button></div>
              ) : <button type="button" className="btn" disabled={busy} onClick={logToday}>{t('practice.logged')}</button>}
            </Card>
            <Card className="grow1" title={t('avatar.title')}>
              <div className="row">
                <Avatar kind={student.avatar} size={44} />
                <button type="button" className="btn btn-line" onClick={() => setPicking(!picking)}>{t('edit')}</button>
              </div>
              {picking && <div className="row">{AVATARS.map((a) => (
                <button key={a} type="button" className="btn btn-line" disabled={busy} onClick={() => setAvatar(a)} aria-label={t(`avatar.${a}` as StrKey)} aria-pressed={student.avatar === a}><Avatar kind={a} size={32} /></button>
              ))}</div>}
            </Card>
          </div>
        )}

        <Fold title={t('history.title')} aside={lessons.length}>
          {lessons.length === 0 ? <Empty>{t('history.empty')}</Empty> : <HistoryList lessons={lessons} teachers={teachers} />}
        </Fold>

        <p className="small muted" style={{ maxWidth: 720 }}>{t('report.footer')}</p>
        {cur && <span hidden>{surahName(cur.surah.number)}</span>}
      </div>
    </>
  );
}

function HistoryList({ lessons, teachers }: { lessons: Lesson[]; teachers: Map<string, string> }) {
  const { t } = useI18n();
  const [n, setN] = useState(8);
  return (
    <div>
      {lessons.slice(0, n).map((l) => <LessonLine key={l.id} l={l} teacher={teachers.get(l.teacher_id)} />)}
      {lessons.length > n && <button type="button" className="btn btn-line no-print" onClick={() => setN(n + 8)}>{t('history.more')}</button>}
    </div>
  );
}

export function StudentLoader({ studentId, mode }: { studentId: string; mode: 'parent' | 'staff' }) {
  const { data, error, loading, reload } = useStudentBundle(studentId);
  if (error) return <ErrorNote message={error} />;
  if (loading && !data) return <Spinner />;
  if (!data) return <Spinner />;
  return <StudentReport bundle={data} reload={reload} mode={mode} />;
}
