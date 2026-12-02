// Phase 3 cards. All numbers come from lib/progress, lib/revision and lib/learning, which read real records only.
import { useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { useRef_ } from '../lib/data';
import { Bar, Card, Empty, ErrorNote, Segmented } from './ui';
import { addDays, fmtShort, todayStr, weekdayNames, parse } from '../lib/dates';
import { attended, completedSurahs, nextVerse, versesGained, badgeProgress } from '../lib/progress';
import { nextToRevise, neglectedItems, revisionStats, weeklyPlan, type HomeTick, type RevItem } from '../lib/revision';
import { learningProfile, type Measure } from '../lib/learning';
import type { Lesson, Mission, Surah } from '../lib/types';
import type { StrKey } from '../lib/strings';

type Period = 7 | 30 | 90 | 0;

/** Progress made inside a chosen period. */
export function PeriodSummary({ lessons, home, revisionDates, surahs }: { lessons: Lesson[]; home: HomeTick[]; revisionDates: string[]; surahs: Surah[] }) {
  const { t } = useI18n();
  const [p, setP] = useState<Period>(30);
  const today = todayStr();
  const pub = useMemo(() => lessons.filter((l) => l.status === 'published' && l.lesson_date <= today), [lessons, today]);
  const first = pub.length ? pub.map((l) => l.lesson_date).sort()[0] : today;
  const from = p === 0 ? first : addDays(today, -(p - 1));
  const inP = pub.filter((l) => l.lesson_date >= from);
  const att = inP.filter(attended).length;
  const gained = versesGained(pub, from, today);
  const stats = revisionStats(pub, home, revisionDates, from, today);
  const done = completedSurahs(pub, surahs, today).length - completedSurahs(pub, surahs, addDays(from, -1)).length;
  const opts: { value: Period; label: string }[] = [{ value: 7, label: t('per.7') }, { value: 30, label: t('per.30') }, { value: 90, label: t('per.90') }, { value: 0, label: t('per.all') }];
  return (
    <Card title={t('per.title')}>
      <Segmented<Period> value={p} options={opts} onChange={(v) => setP(v ?? 30)} label={t('per.title')} />
      {inP.length === 0 && stats.homeTicks === 0 ? <Empty>{t('per.none')}</Empty> : (
        <div className="stat-grid">
          <Stat label={t('per.newVerses')} value={gained} />
          <Stat label={t('per.surahsDone')} value={done} />
          <Stat label={t('per.lessons')} value={`${att}${inP.length ? ` ${t('of')} ${inP.length}` : ''}`} />
          <Stat label={t('per.revSessions')} value={stats.teacherSessions} />
          <Stat label={t('per.homeRev')} value={stats.homeTicks} />
        </div>
      )}
      <p className="small muted">{t('per.note')}</p>
    </Card>
  );
}
const Stat = ({ label, value }: { label: string; value: string | number }) => (
  <div><div className="label-like">{label}</div><div className="big num" style={{ fontSize: 28 }}>{value}</div></div>
);

/** Position, completed surahs and what is due: the three things a parent most wants to know. */
export function Glance({ lessons, surahs, items }: { lessons: Lesson[]; surahs: Surah[]; items: RevItem[] }) {
  const { t } = useI18n();
  const { surahName } = useRef_();
  const today = todayStr();
  const pub = lessons.filter((l) => l.status === 'published');
  const done = completedSurahs(pub, surahs, today);
  const taught = new Set(pub.filter((l) => attended(l) && l.new_surah != null).map((l) => l.new_surah!));
  const ordered = [...surahs].sort((a, b) => b.number - a.number);
  const curS = ordered.find((s) => taught.has(s.number) && !done.includes(s.number)) ?? ordered.find((s) => !done.includes(s.number) && taught.size > 0);
  const due = items.filter((i) => i.status !== 'ok').length;
  return (
    <Card className="glance">
      <div className="stat-grid">
        <div><div className="label-like">{t('glance.position')}</div>
          <div className="big" style={{ fontSize: 22 }}>{curS ? t('glance.positionVal', { surah: surahName(curS.number), v: nextVerse(pub, curS, today) }) : <small>{t('glance.none')}</small>}</div></div>
        <div><div className="label-like">{t('glance.complete')}</div><div className="big num">{done.length}</div></div>
        <div><div className="label-like">{t('glance.revDue')}</div>
          <div className="big num">{due}</div>{due === 0 && <div className="small muted">{t('glance.revOk')}</div>}</div>
      </div>
    </Card>
  );
}

function reasonKey(i: RevItem): StrKey { return `rev.reason.${i.lastKind}` as StrKey; }

export function RevisionPlan({ items, mode, studentId, home, onChange }: { items: RevItem[]; mode: 'parent' | 'staff'; studentId: string; home: HomeTick[]; onChange: () => void }) {
  const { t, lang } = useI18n();
  const { surahName } = useRef_();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = todayStr();
  const next = nextToRevise(items, 3);
  const plan = weeklyPlan(items, today);
  const lost = neglectedItems(items);
  const dow = weekdayNames(lang);
  const tickedToday = (s: number) => home.some((h) => h.surah === s && h.revised_on === today);
  const tick = async (surah: number) => {
    setBusy(true); setErr(null);
    const { error } = await supabase.from('home_revisions').insert({ student_id: studentId, surah, revised_on: today });
    setBusy(false);
    if (error) setErr(error.message); else onChange();
  };
  if (items.length === 0) return <Card title={t('rev.title')}><Empty>{t('rev.none')}</Empty></Card>;
  return (
    <Card title={t('rev.title')}>
      <p className="small muted">{t('rev.sub')}</p>
      {err && <ErrorNote message={err} />}
      <div className="label-like">{t('rev.next')}</div>
      <div className="items">
        {next.map((i) => (
          <article key={i.surah} className="item">
            <div className="item-head">
              <strong>{surahName(i.surah)}</strong>
              <span className={`chip ${i.status === 'ok' ? 'chip-ok' : 'chip-warn'}`}>
                {i.status === 'overdue' ? t('rev.overdueBy', { n: i.daysOverdue }) : t(`rev.status.${i.status}` as StrKey)}
              </span>
            </div>
            <div className="small muted">{t(reasonKey(i), { n: i.daysSince })} · {t('rev.verses', { n: i.verses })} · {t('rev.dueOn', { d: fmtShort(i.dueOn, lang) })}</div>
            {mode === 'parent' && (tickedToday(i.surah)
              ? <span className="note note-ok" role="status">{t('rev.ticked')}</span>
              : <button type="button" className="btn btn-line" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => tick(i.surah)}>{t('rev.tick')}</button>)}
          </article>
        ))}
      </div>
      {mode === 'parent' && <p className="small muted">{t('rev.tickHelp')}</p>}

      <div className="label-like">{t('rev.week')}</div>
      {plan.every((d) => d.items.length === 0) ? <p className="small muted">{t('rev.noWeek')}</p> : (
        <div className="week-plan">
          {plan.map((d, idx) => (
            <div key={d.date} className={`wp-day ${idx === 0 ? 'today' : ''}`}>
              <div className="wp-h">{idx === 0 ? t('rev.today') : dow[parse(d.date).getDay()]}<span className="small muted num"> {d.date.slice(8)}</span></div>
              {d.items.length === 0 ? <span className="muted small">—</span> : d.items.map((s) => <div key={s} className="wp-i">{surahName(s)}</div>)}
            </div>
          ))}
        </div>
      )}
      {lost.length > 0 && (<><div className="label-like">{t('rev.neglected')}</div>
        <div className="tags">{lost.map((i) => <span key={i.surah} className="chip chip-warn">{surahName(i.surah)} · {i.daysSince}</span>)}</div></>)}
    </Card>
  );
}

const TREND_CLASS: Record<string, string> = { growing: 'chip-ok', steady: 'chip-ok', support: 'chip-warn', insufficient: '' };
export function LearningProfileCard({ lessons, revisionDates }: { lessons: Lesson[]; revisionDates: string[] }) {
  const { t } = useI18n();
  const { surahs: _s } = useRef_(); void _s;
  const prof = useMemo(() => learningProfile(lessons, revisionDates, todayStr()), [lessons, revisionDates]);
  const suffix = (m: Measure) => (m.key === 'attendance' || m.key === 'revision' ? '%' : m.key === 'consistency' ? '/4' : '/3');
  const shown = prof.measures.filter((m) => m.trend !== 'insufficient');
  return (
    <Card title={t('lp.title')}>
      <p className="small muted">{t('lp.sub')}</p>
      {prof.basedOn.lessons === 0 ? <Empty>{t('lp.empty')}</Empty> : (
        <div className="items">
          {prof.measures.map((m) => (
            <div key={m.key} className="lp-row">
              <div className="row-between"><strong>{t(`lp.${m.key}` as StrKey)}</strong>
                <span className={`chip ${TREND_CLASS[m.trend]}`}>{t(`lp.t.${m.trend}` as StrKey)}</span></div>
              {m.trend !== 'insufficient' && m.recent != null && (
                <div className="small muted num">{t('lp.recent')}: {m.recent}{suffix(m)}{m.previous != null ? ` · ${t('lp.previous')}: ${m.previous}${suffix(m)}` : ''}</div>)}
            </div>
          ))}
        </div>
      )}
      {shown.length > 0 && <p className="small muted">{t('lp.basedOn', { n: prof.basedOn.lessons })}</p>}
      {prof.strengths.length > 0 && (<><div className="label-like">{t('lp.strengths')}</div><ul className="dots">{prof.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></>)}
      {(prof.supportAreas.length > 0 || prof.attentionNotes.length > 0) && (<><div className="label-like">{t('lp.support')}</div>
        <div className="tags">{prof.supportAreas.map((a) => <span key={a.area} className="chip chip-warn">{t(`focus.${a.area}` as StrKey)}</span>)}</div>
        {prof.attentionNotes.length > 0 && <ul className="dots">{prof.attentionNotes.map((x, i) => <li key={i}>{x}</li>)}</ul>}</>)}
    </Card>
  );
}

export function NextGoals({ lessons, surahs, revisionDates, missions }: { lessons: Lesson[]; surahs: Surah[]; revisionDates: string[]; missions: Mission[] }) {
  const { t } = useI18n();
  const bp = badgeProgress({ lessons, surahs, revisionDates, missions, today: todayStr() });
  const open = Object.entries(bp).filter(([, v]) => v.have < v.need).slice(0, 3);
  if (open.length === 0) return null;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="label-like">{t('goal.title')}</div>
      {open.map(([k, v]) => (
        <div key={k} className="stack" style={{ gap: 4 }}>
          <div className="row-between"><span>{t(`goal.${k}` as StrKey)}</span><span className="small muted num">{v.have} {t('of')} {v.need}</span></div>
          <Bar pct={(v.have / v.need) * 100} tone="gold" />
        </div>
      ))}
      <p className="small muted">{t('goal.note')}</p>
    </div>
  );
}
