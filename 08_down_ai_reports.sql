-- Rolls back 08: removes the report and AI tables. Reports written since 08 would be lost: export them first.
drop function public.ai_finish_call(uuid, integer, integer, boolean, text);
drop function public.ai_reserve_call(uuid);
drop function public.ai_status();
drop table public.ai_usage;
drop table public.ai_settings;
drop table public.student_reports;
drop function public.report_stamp();
