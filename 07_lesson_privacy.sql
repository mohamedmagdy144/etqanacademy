-- 07_lesson_privacy
-- (5) Teacher-INTERNAL observations move to their own table that parents can never read (database rule, not a screen rule).
-- Parent-facing fields stay on lessons: parent_note, home_practice, strengths, difficulties, tajweed_notes (visible once published).
-- Internal: lesson_internal.mistakes (moved from lessons.mistakes, copied first) and lesson_internal.observations (new).

create table public.lesson_internal (
  lesson_id    uuid primary key references public.lessons(id) on delete cascade,
  mistakes     text,
  observations text,
  updated_at   timestamptz not null default now()
);
revoke all on public.lesson_internal from anon;
grant select, insert, update, delete on public.lesson_internal to authenticated;
alter table public.lesson_internal enable row level security;

-- Copy existing data BEFORE the old column is dropped; stop if anything would be lost.
insert into public.lesson_internal (lesson_id, mistakes)
  select id, mistakes from public.lessons where mistakes is not null and btrim(mistakes) <> '';
do $$
begin
  if (select count(*) from public.lessons where mistakes is not null and btrim(mistakes) <> '')
     <> (select count(*) from public.lesson_internal where mistakes is not null) then
    raise exception 'Migration stopped: internal notes were not copied completely.';
  end if;
end $$;
alter table public.lessons drop column mistakes;

-- Only admins and the student's CURRENT teachers can read; only the lesson's own teacher (or an admin) can write.
create policy lesson_internal_read on public.lesson_internal for select to authenticated using (
  public.is_admin() or exists (select 1 from public.lessons l where l.id = lesson_id and public.is_teacher_of(l.student_id))
);
create policy lesson_internal_insert on public.lesson_internal for insert to authenticated with check (
  public.is_admin() or exists (select 1 from public.lessons l where l.id = lesson_id
    and l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id))
);
create policy lesson_internal_update on public.lesson_internal for update to authenticated
  using (public.is_admin() or exists (select 1 from public.lessons l where l.id = lesson_id
    and l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id)))
  with check (public.is_admin() or exists (select 1 from public.lessons l where l.id = lesson_id
    and l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id)));
create policy lesson_internal_delete on public.lesson_internal for delete to authenticated using (
  public.is_admin() or exists (select 1 from public.lessons l where l.id = lesson_id
    and l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id))
);

comment on column public.lessons.strengths     is 'PARENT-FACING once published';
comment on column public.lessons.difficulties  is 'PARENT-FACING once published (constructive wording)';
comment on column public.lessons.tajweed_notes is 'PARENT-FACING once published';
comment on table  public.lesson_internal       is 'Teacher/admin only. Never readable by parents.';

