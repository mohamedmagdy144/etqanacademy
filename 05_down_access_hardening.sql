-- Rolls back 05: restores the previous helper functions and policies, removes the guard triggers and the blocked column
-- (blocked flags would be lost: unblock people first if you rely on them).
drop trigger profiles_guard_update on public.profiles;
drop trigger profiles_guard_delete on public.profiles;
drop function public.guard_profile_update();
drop function public.guard_profile_delete();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false)
$$;
create or replace function public.is_active_member() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('parent','teacher','admin') from public.profiles where id = auth.uid()), false)
$$;
create or replace function public.is_parent_of(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.parent_students ps
                 where ps.parent_id = auth.uid() and ps.student_id = sid)
$$;
create or replace function public.is_teacher_of(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_students cs
                 join public.classes c on c.id = cs.class_id
                 where cs.student_id = sid and c.teacher_id = auth.uid())
$$;
create or replace function public.teaches_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes c where c.id = cid and c.teacher_id = auth.uid())
$$;
create or replace function public.parent_sees_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_students cs
                 join public.parent_students ps on ps.student_id = cs.student_id
                 where cs.class_id = cid and ps.parent_id = auth.uid())
$$;
create or replace function public.parent_sees_teacher(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes c
                 join public.class_students cs on cs.class_id = c.id
                 join public.parent_students ps on ps.student_id = cs.student_id
                 where c.teacher_id = tid and ps.parent_id = auth.uid())
$$;
create or replace function public.check_class_teacher() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.teacher_id is not null
     and (select role from public.profiles where id = new.teacher_id) <> 'teacher' then
    raise exception 'The class teacher must have the teacher role';
  end if;
  return new;
end $$;

drop policy classes_read on public.classes;
create policy classes_read on public.classes for select to authenticated using (
  public.is_admin() or teacher_id = (select auth.uid()) or public.parent_sees_class(id));
drop policy lessons_teacher_delete on public.lessons;
create policy lessons_teacher_delete on public.lessons for delete to authenticated using (
  public.is_admin() or (teacher_id = (select auth.uid()) and status = 'draft'));
drop policy lesson_revisions_write_insert on public.lesson_revisions;
drop policy lesson_revisions_write_update on public.lesson_revisions;
drop policy lesson_revisions_write_delete on public.lesson_revisions;
create policy lesson_revisions_write_insert on public.lesson_revisions for insert to authenticated with check (exists (select 1 from public.lessons l where l.id = lesson_id and (public.is_admin() or l.teacher_id = (select auth.uid()))));
create policy lesson_revisions_write_update on public.lesson_revisions for update to authenticated using (exists (select 1 from public.lessons l where l.id = lesson_id and (public.is_admin() or l.teacher_id = (select auth.uid())))) with check (exists (select 1 from public.lessons l where l.id = lesson_id and (public.is_admin() or l.teacher_id = (select auth.uid()))));
create policy lesson_revisions_write_delete on public.lesson_revisions for delete to authenticated using (exists (select 1 from public.lessons l where l.id = lesson_id and (public.is_admin() or l.teacher_id = (select auth.uid()))));

alter table public.profiles drop column blocked;
