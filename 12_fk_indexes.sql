-- Migration 12: covering indexes for foreign keys flagged by the performance advisor. Additive only.
create index if not exists ai_usage_student          on public.ai_usage (student_id, created_at);
create index if not exists ai_usage_user             on public.ai_usage (user_id);
create index if not exists student_reports_created   on public.student_reports (created_by);
create index if not exists student_reports_approved  on public.student_reports (approved_by);
create index if not exists home_revisions_surah      on public.home_revisions (surah);
create index if not exists academies_plan            on public.academies (plan_code);
