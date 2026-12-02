import { supabase } from './supabase';
import { must } from './hooks';

/** Bump this when the privacy notice changes: every parent is then asked again. */
export const NOTICE_VERSION = '2026-12-v1';

export type AcademyState = 'trial' | 'active' | 'grace' | 'locked';
export interface AcademyOverview {
  id: string; name: string; plan: string; plan_name_ar: string; plan_name_en: string;
  status: string; state: AcademyState; trial_ends_at: string | null; current_period_end: string | null;
  student_limit: number; students_active: number; teachers: number; parents: number;
}
export interface Plan { code: string; name_ar: string; name_en: string; student_limit: number; price_egp: number; sort: number }

export async function loadOverview(): Promise<AcademyOverview | null> {
  const res = await supabase.rpc('academy_overview');
  return (must(res) as AcademyOverview | null) ?? null;
}

/** Days from today (device date) to an ISO date; negative when past. */
export function daysUntil(iso: string | null, today = new Date()): number | null {
  if (!iso) return null;
  const a = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - a) / 86400000);
}

/** The end date that matters for the current status. */
export const endDate = (o: Pick<AcademyOverview, 'status' | 'trial_ends_at' | 'current_period_end'>) =>
  o.status === 'trial' ? o.trial_ends_at : o.current_period_end;
