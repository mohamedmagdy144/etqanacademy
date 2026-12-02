import { supabase } from '../lib/supabase';
import { useAsync, must } from '../lib/hooks';
import { useI18n } from '../lib/i18n';
import { Card, ErrorNote } from './ui';
import { fmtShort } from '../lib/dates';

export interface ReportRow { id: string; student_id: string; period_start: string; period_end: string; status: 'draft' | 'published'; body: string; source: 'template' | 'ai' | 'manual'; published_at: string | null; }

/** Published reports for a student (what a parent sees). Drafts are never requested here. */
export function PublishedReports({ studentId }: { studentId: string }) {
  const { t, lang } = useI18n();
  const { data, error } = useAsync(async () =>
    must(await supabase.from('student_reports').select('id, student_id, period_start, period_end, status, body, source, published_at').eq('student_id', studentId).eq('status', 'published').order('period_end', { ascending: false }).limit(12)) as ReportRow[], [studentId]);
  if (error) return <ErrorNote message={error} />;
  if (!data || data.length === 0) return null;
  return (
    <Card title={t('rep.parentTitle')} className="reports-card">
      <p className="small muted">{t('rep.parentHelp')}</p>
      <div className="items">
        {data.map((r) => (
          <article key={r.id} className="item">
            <div className="item-head"><strong>{fmtShort(r.period_start, lang)} – {fmtShort(r.period_end, lang)}</strong><span className="chip chip-ok">{t('rep.approved')}</span></div>
            <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{r.body}</p>
          </article>
        ))}
      </div>
    </Card>
  );
}
