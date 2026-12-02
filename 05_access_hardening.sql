-- 05_access_hardening  (run as ONE unit: if any statement fails, nothing is changed)
-- Fixes (1) demoted users keeping access, (2) the last administrator being removable, (4) stale relationships.
-- Adds: profiles.blocked (reversible "reject / suspend"), role-aware helper functions, a guard trigger.
-- Existing records are not modified except one new column (default false) on profiles.

alter table public.profiles add column blocked boolean not null default false;

-- Helpers now also require: the right ROLE, account NOT blocked, and (for parents/teachers) an ACTIVE student.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' and not blocked from public.profiles where id = auth.uid()), false)
$$;
create or replace function public.is_active_member() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('parent','teacher','admin') and not blocked from public.profiles where id = auth.uid()), false)
$$;
create or replace function public.is_parent_of(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.parent_students ps
                 join public.profiles p on p.id = ps.parent_id and p.role = 'parent' and not p.blocked
                 join public.students s on s.id = ps.student_id and s.active
                 where ps.parent_id = auth.uid() and ps.student_id = sid)
$$;
create or replace function public.is_teacher_of(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_students cs
                 join public.classes c on c.id = cs.class_id
                 join public.profiles p on p.id = c.teacher_id and p.role = 'teacher' and not p.blocked
                 join public.students s on s.id = cs.student_id and s.active
                 where cs.student_id = sid and c.teacher_id = auth.uid())
$$;
create or replace function public.teaches_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes c
                 join public.profiles p on p.id = c.teacher_id and p.role = 'teacher' and not p.blocked
                 where c.id = cid and c.teacher_id = auth.uid())
$$;
create or replace function public.parent_sees_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_students cs
                 join public.parent_students ps on ps.student_id = cs.student_id
                 join public.profiles p on p.id = ps.parent_id and p.role = 'parent' and not p.blocked
                 join public.students s on s.id = cs.student_id and s.active
                 where cs.class_id = cid and ps.parent_id = auth.uid())
$$;
create or replace function public.parent_sees_teacher(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes c
                 join public.class_students cs on cs.class_id = c.id
                 join public.parent_students ps on ps.student_id = cs.student_id
                 join public.profiles p on p.id = ps.parent_id and p.role = 'parent' and not p.blocked
                 join public.students s on s.id = cs.student_id and s.active
                 where c.teacher_id = tid and ps.parent_id = auth.uid())
$$;

-- A class teacher must be an active (not blocked) teacher.
create or replace function public.check_class_teacher() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.teacher_id is not null and not exists
     (select 1 from public.profiles where id = new.teacher_id and role = 'teacher' and not blocked) then
    raise exception 'The class teacher must be an active teacher';
  end if;
  return new;
end $$;

-- Classes: a teacher sees a class only while she is an active teacher of it.
drop policy classes_read on public.classes;
create policy classes_read on public.classes for select to authenticated using (
  public.is_admin() or public.teaches_class(id) or public.parent_sees_class(id)
);

-- Lessons and revisions: writing requires being the CURRENT active teacher of the student.
drop policy lessons_teacher_delete on public.lessons;
create policy lessons_teacher_delete on public.lessons for delete to authenticated using (
  public.is_admin() or (teacher_id = (select auth.uid()) and status = 'draft' and public.is_teacher_of(student_id))
);
drop policy lesson_revisions_write_insert on public.lesson_revisions;
drop policy lesson_revisions_write_update on public.lesson_revisions;
drop policy lesson_revisions_write_delete on public.lesson_revisions;
create policy lesson_revisions_write_insert on public.lesson_revisions for insert to authenticated with check (
  exists (select 1 from public.lessons l where l.id = lesson_id
          and (public.is_admin() or (l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id)))));
create policy lesson_revisions_write_update on public.lesson_revisions for update to authenticated
  using (exists (select 1 from public.lessons l where l.id = lesson_id
          and (public.is_admin() or (l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id)))))
  with check (exists (select 1 from public.lessons l where l.id = lesson_id
          and (public.is_admin() or (l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id)))));
create policy lesson_revisions_write_delete on public.lesson_revisions for delete to authenticated using (
  exists (select 1 from public.lessons l where l.id = lesson_id
          and (public.is_admin() or (l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id)))));

-- Profile guard: only admins change role/blocked; the last active admin can never be demoted, blocked or deleted;
-- changing a role removes relationships that no longer make sense.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and (new.role is distinct from old.role or new.blocked is distinct from old.blocked)
     and not public.is_admin() then
    raise exception 'Only an administrator can change a role or block an account' using errcode = '42501';
  end if;
  if old.role = 'admin' and not old.blocked and (new.role <> 'admin' or new.blocked) then
    perform pg_advisory_xact_lock(7001);
    if not exists (select 1 from public.profiles where role = 'admin' and not blocked and id <> old.id) then
      raise exception 'The last administrator cannot be demoted or blocked';
    end if;
  end if;
  if new.role is distinct from old.role then
    if old.role = 'teacher' then update public.classes set teacher_id = null where teacher_id = old.id; end if;
    if old.role = 'parent'  then delete from public.parent_students where parent_id = old.id; end if;
  end if;
  return new;
end $$;
create trigger profiles_guard_update before update on public.profiles
  for each row execute function public.guard_profile_update();

create or replace function public.guard_profile_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'admin' and not old.blocked then
    perform pg_advisory_xact_lock(7001);
    if not exists (select 1 from public.profiles where role = 'admin' and not blocked and id <> old.id) then
      raise exception 'The last administrator cannot be deleted';
    end if;
  end if;
  return old;
end $$;
create trigger profiles_guard_delete before delete on public.profiles
  for each row execute function public.guard_profile_delete();

-- Internal functions stay private (not callable from the website).
revoke all on function public.guard_profile_update(), public.guard_profile_delete() from public, anon, authenticated;

