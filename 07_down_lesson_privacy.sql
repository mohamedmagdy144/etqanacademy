-- Rolls back 07: puts lessons.mistakes back (copying internal mistakes back) and removes lesson_internal.
-- NOTE: lesson_internal.observations (new in 07) has no old home and would be lost: export it first if used.
alter table public.lessons add column mistakes text;
update public.lessons l set mistakes = i.mistakes from public.lesson_internal i where i.lesson_id = l.id;
drop table public.lesson_internal;
comment on column public.lessons.strengths is null;
comment on column public.lessons.difficulties is null;
comment on column public.lessons.tajweed_notes is null;
