-- Rolls back 12 (indexes only; no data involved).
drop index if exists public.ai_usage_student, public.ai_usage_user, public.student_reports_created, public.student_reports_approved, public.home_revisions_surah, public.academies_plan;
