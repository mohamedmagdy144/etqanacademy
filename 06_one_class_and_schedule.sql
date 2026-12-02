-- 06_one_class_and_schedule
-- (3) A student belongs to at most one class (database rule) + atomic class transfer function.
-- Structured weekly sessions for classes (table class_sessions). No duplicate students (same name + birth date).
-- Refuses to run (changing nothing) if existing data would violate a new rule.

do $$
begin
  if exists (select 1 from public.class_students group by student_id having count(*) > 1) then
    raise exception 'Migration stopped: some students are in more than one class. Fix them first.';
  end if;
  if exists (select 1 from public.students where birth_date is not null
             group by lower(btrim(full_name)), birth_date having count(*) > 1) then
    raise exception 'Migration stopped: duplicate students (same name and birth date) exist. Review them first.';
  end if;
end $$;

alter table public.class_students add constraint class_students_one_class unique (student_id);
create unique index students_name_birth_unique on public.students (lower(btrim(full_name)), birth_date) where birth_date is not null;

-- Moving a student between classes in ONE step (never leaves the student without a class if it fails).
create function public.admin_set_student_class(p_student uuid, p_class uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.students where id = p_student) then raise exception 'Student not found'; end if;
  if p_class is null then
    delete from public.class_students where student_id = p_student;
  else
    if not exists (select 1 from public.classes where id = p_class) then raise exception 'Class not found'; end if;
    insert into public.class_students (class_id, student_id) values (p_class, p_student)
    on conflict (student_id) do update set class_id = excluded.class_id;
  end if;
end $$;
revoke all on function public.admin_set_student_class(uuid, uuid) from public, anon;
grant execute on function public.admin_set_student_class(uuid, uuid) to authenticated;

-- Structured weekly sessions (weekday 0 = Sunday ... 6 = Saturday). The free-text "schedule" stays as a note.
create table public.class_sessions (
  id        uuid primary key default gen_random_uuid(),
  class_id  uuid not null references public.classes(id) on delete cascade,
  weekday   smallint not null check (weekday between 0 and 6),
  starts_at time not null,
  ends_at   time not null,
  check (ends_at > starts_at),
  unique (class_id, weekday, starts_at)
);
create index class_sessions_class on public.class_sessions (class_id);
alter table public.class_sessions enable row level security;
revoke all on public.class_sessions from anon;
grant select, insert, update, delete on public.class_sessions to authenticated;
create policy class_sessions_read on public.class_sessions for select to authenticated using (
  public.is_admin() or public.teaches_class(class_id) or public.parent_sees_class(class_id)
);
create policy class_sessions_insert on public.class_sessions for insert to authenticated with check (public.is_admin());
create policy class_sessions_update on public.class_sessions for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy class_sessions_delete on public.class_sessions for delete to authenticated using (public.is_admin());

