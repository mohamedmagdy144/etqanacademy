-- Rolls back 11 (multi-academy). Refuses to run when more than one academy exists, because merging academies would mix their data.
-- Export first if you need them: academies (join codes, plans, subscription dates), consents, platform_admins.
do $$ begin
  if (select count(*) from public.academies) > 1 then raise exception 'Cannot roll back: more than one academy exists'; end if;
end $$;

drop policy profiles_read on public.profiles;
drop policy profiles_update on public.profiles;
drop policy contacts_read on public.user_contacts;
drop policy students_read on public.students;
drop policy students_admin_write_insert on public.students;
drop policy students_admin_write_update on public.students;
drop policy students_admin_write_delete on public.students;
drop policy parent_students_read on public.parent_students;
drop policy parent_students_admin_write_insert on public.parent_students;
drop policy parent_students_admin_write_update on public.parent_students;
drop policy parent_students_admin_write_delete on public.parent_students;
drop policy classes_read on public.classes;
drop policy classes_admin_write_insert on public.classes;
drop policy classes_admin_write_update on public.classes;
drop policy classes_admin_write_delete on public.classes;
drop policy class_students_read on public.class_students;
drop policy class_students_admin_write_insert on public.class_students;
drop policy class_students_admin_write_update on public.class_students;
drop policy class_students_admin_write_delete on public.class_students;
drop policy lessons_read on public.lessons;
drop policy lessons_teacher_insert on public.lessons;
drop policy lessons_teacher_update on public.lessons;
drop policy lessons_teacher_delete on public.lessons;
drop policy lesson_revisions_write_insert on public.lesson_revisions;
drop policy lesson_revisions_write_update on public.lesson_revisions;
drop policy lesson_revisions_write_delete on public.lesson_revisions;
drop policy class_sessions_read on public.class_sessions;
drop policy class_sessions_insert on public.class_sessions;
drop policy class_sessions_update on public.class_sessions;
drop policy class_sessions_delete on public.class_sessions;
drop policy lesson_internal_read on public.lesson_internal;
drop policy lesson_internal_insert on public.lesson_internal;
drop policy lesson_internal_update on public.lesson_internal;
drop policy lesson_internal_delete on public.lesson_internal;
drop policy revision_logs_read on public.revision_logs;
drop policy revision_logs_insert on public.revision_logs;
drop policy revision_logs_delete on public.revision_logs;
drop policy missions_read on public.weekly_missions;
drop policy missions_teacher_write_insert on public.weekly_missions;
drop policy missions_teacher_write_update on public.weekly_missions;
drop policy missions_teacher_write_delete on public.weekly_missions;
drop policy checkins_insert on public.mission_checkins;
drop policy checkins_delete on public.mission_checkins;
drop policy student_achievements_read on public.student_achievements;
drop policy announcements_read on public.announcements;
drop policy announcements_admin_write_insert on public.announcements;
drop policy announcements_admin_write_update on public.announcements;
drop policy announcements_admin_write_delete on public.announcements;
drop policy reports_read on public.student_reports;
drop policy reports_insert on public.student_reports;
drop policy reports_update on public.student_reports;
drop policy reports_delete on public.student_reports;
drop policy ai_settings_read on public.ai_settings;
drop policy ai_settings_update on public.ai_settings;
drop policy ai_usage_read on public.ai_usage;
drop policy home_revisions_read on public.home_revisions;
drop policy home_revisions_insert on public.home_revisions;
drop policy home_revisions_delete on public.home_revisions;
drop policy plans_read on public.plans;
drop policy academies_read on public.academies;
drop policy academies_update on public.academies;
drop policy consents_read on public.consents;
drop policy consents_insert on public.consents;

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

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''));
  insert into public.user_contacts (id, email) values (new.id, coalesce(new.email, ''));
  return new;
end $$;

create or replace function public.check_class_teacher() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.teacher_id is not null and not exists
     (select 1 from public.profiles where id = new.teacher_id and role = 'teacher' and not blocked) then
    raise exception 'The class teacher must be an active teacher';
  end if;
  return new;
end $$;

create or replace function public.check_parent_link() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select role from public.profiles where id = new.parent_id) <> 'parent' then
    raise exception 'Only accounts with the parent role can be linked to a student';
  end if;
  return new;
end $$;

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

create or replace function public.admin_set_student_class(p_student uuid, p_class uuid) returns void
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

create or replace function public.set_student_avatar(p_student uuid, p_avatar text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_parent_of(p_student) or public.is_admin()) then
    raise exception 'Not allowed';
  end if;
  update public.students set avatar = p_avatar where id = p_student;
end $$;

create or replace function public.admin_delete_sample_data() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  delete from public.students      where is_sample;
  delete from public.classes       where is_sample;
  delete from public.announcements where is_sample;
end $$;

create or replace function public.ai_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.is_admin() or exists (select 1 from public.profiles where id = auth.uid() and role = 'teacher' and not blocked)
    then (select jsonb_build_object('enabled', s.enabled, 'cap', s.monthly_cap,
            'used', (select count(*) from public.ai_usage u where date_trunc('month', u.created_at at time zone 'Africa/Cairo') = date_trunc('month', now() at time zone 'Africa/Cairo'))) from public.ai_settings s)
    else null end
$$;

create or replace function public.ai_reserve_call(p_student uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare s public.ai_settings; used int; today_n int; rid uuid;
begin
  if not (public.is_admin() or public.is_teacher_of(p_student)) then raise exception 'Not allowed to draft a report for this student' using errcode = '42501'; end if;
  select * into s from public.ai_settings where id;
  if not s.enabled then raise exception 'AI drafting is turned off'; end if;
  perform pg_advisory_xact_lock(7002);
  select count(*) into used from public.ai_usage where date_trunc('month', created_at at time zone 'Africa/Cairo') = date_trunc('month', now() at time zone 'Africa/Cairo');
  if used >= s.monthly_cap then raise exception 'The monthly AI limit has been reached'; end if;
  select count(*) into today_n from public.ai_usage where student_id = p_student and created_at > now() - interval '1 day';
  if today_n >= 5 then raise exception 'Too many AI drafts for this student today'; end if;
  insert into public.ai_usage (user_id, student_id) values (auth.uid(), p_student) returning id into rid;
  return rid;
end $$;


create policy profiles_read on public.profiles for select to authenticated using (
  id = (select auth.uid()) or public.is_admin() or public.parent_sees_teacher(id)
);
create policy profiles_update on public.profiles for update to authenticated
  using      (id = (select auth.uid()) or public.is_admin())
  with check ((id = (select auth.uid()) and role = public.current_user_role()) or public.is_admin());
create policy contacts_read on public.user_contacts for select to authenticated using (
  id = (select auth.uid()) or public.is_admin()
);
create policy students_read on public.students for select to authenticated using (
  public.is_admin() or public.is_teacher_of(id) or public.is_parent_of(id)
);
create policy students_admin_write_insert on public.students for insert to authenticated with check (public.is_admin());
create policy students_admin_write_update on public.students for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy students_admin_write_delete on public.students for delete to authenticated using (public.is_admin());
create policy parent_students_read on public.parent_students for select to authenticated using (
  public.is_admin() or parent_id = (select auth.uid())
);
create policy parent_students_admin_write_insert on public.parent_students for insert to authenticated with check (public.is_admin());
create policy parent_students_admin_write_update on public.parent_students for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy parent_students_admin_write_delete on public.parent_students for delete to authenticated using (public.is_admin());
create policy classes_read on public.classes for select to authenticated using (
  public.is_admin() or public.teaches_class(id) or public.parent_sees_class(id)
);
create policy classes_admin_write_insert on public.classes for insert to authenticated with check (public.is_admin());
create policy classes_admin_write_update on public.classes for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy classes_admin_write_delete on public.classes for delete to authenticated using (public.is_admin());
create policy class_students_read on public.class_students for select to authenticated using (
  public.is_admin() or public.teaches_class(class_id) or public.is_parent_of(student_id)
);
create policy class_students_admin_write_insert on public.class_students for insert to authenticated with check (public.is_admin());
create policy class_students_admin_write_update on public.class_students for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy class_students_admin_write_delete on public.class_students for delete to authenticated using (public.is_admin());
create policy lessons_read on public.lessons for select to authenticated using (
  public.is_admin()
  or public.is_teacher_of(student_id)
  or (status = 'published' and public.is_parent_of(student_id))
);
create policy lessons_teacher_insert on public.lessons for insert to authenticated with check (
  public.is_admin() or (teacher_id = (select auth.uid()) and public.is_teacher_of(student_id))
);
create policy lessons_teacher_update on public.lessons for update to authenticated
  using      (public.is_admin() or (teacher_id = (select auth.uid()) and public.is_teacher_of(student_id)))
  with check (public.is_admin() or (teacher_id = (select auth.uid()) and public.is_teacher_of(student_id)));
create policy lessons_teacher_delete on public.lessons for delete to authenticated using (
  public.is_admin() or (teacher_id = (select auth.uid()) and status = 'draft' and public.is_teacher_of(student_id))
);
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
create policy class_sessions_read on public.class_sessions for select to authenticated using (
  public.is_admin() or public.teaches_class(class_id) or public.parent_sees_class(class_id)
);
create policy class_sessions_insert on public.class_sessions for insert to authenticated with check (public.is_admin());
create policy class_sessions_update on public.class_sessions for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy class_sessions_delete on public.class_sessions for delete to authenticated using (public.is_admin());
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
create policy revision_logs_read on public.revision_logs for select to authenticated using (
  public.is_admin() or public.is_teacher_of(student_id) or public.is_parent_of(student_id)
);
create policy revision_logs_insert on public.revision_logs for insert to authenticated with check (
  public.is_admin()
  or (public.is_parent_of(student_id) and log_date between public.academy_today() - 2 and public.academy_today())
);
create policy revision_logs_delete on public.revision_logs for delete to authenticated using (
  (public.is_admin() or public.is_parent_of(student_id)) and log_date >= public.academy_today() - 1
);
create policy missions_read on public.weekly_missions for select to authenticated using (
  public.is_admin() or public.is_teacher_of(student_id) or public.is_parent_of(student_id)
);
create policy missions_teacher_write_insert on public.weekly_missions for insert to authenticated with check (public.is_admin() or public.is_teacher_of(student_id));
create policy missions_teacher_write_update on public.weekly_missions for update to authenticated using (public.is_admin() or public.is_teacher_of(student_id)) with check (public.is_admin() or public.is_teacher_of(student_id));
create policy missions_teacher_write_delete on public.weekly_missions for delete to authenticated using (public.is_admin() or public.is_teacher_of(student_id));
create policy checkins_insert on public.mission_checkins for insert to authenticated with check (
  (public.is_admin() or checkin_date between public.academy_today() - 2 and public.academy_today()) and
  exists (select 1 from public.weekly_missions m
          where m.id = mission_id and (public.is_admin() or public.is_parent_of(m.student_id)))
);
create policy checkins_delete on public.mission_checkins for delete to authenticated using (
  checkin_date >= public.academy_today() - 1 and
  exists (select 1 from public.weekly_missions m
          where m.id = mission_id and (public.is_admin() or public.is_parent_of(m.student_id)))
);
create policy student_achievements_read on public.student_achievements for select to authenticated using (
  public.is_admin() or public.is_teacher_of(student_id) or public.is_parent_of(student_id)
);
create policy announcements_read on public.announcements for select to authenticated using (
  public.is_active_member()
);
create policy announcements_admin_write_insert on public.announcements for insert to authenticated with check (public.is_admin());
create policy announcements_admin_write_update on public.announcements for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy announcements_admin_write_delete on public.announcements for delete to authenticated using (public.is_admin());
create policy reports_read on public.student_reports for select to authenticated using (
  public.is_admin() or public.is_teacher_of(student_id) or (status = 'published' and public.is_parent_of(student_id))
);
create policy reports_insert on public.student_reports for insert to authenticated with check (
  public.is_admin() or public.is_teacher_of(student_id)
);
create policy reports_update on public.student_reports for update to authenticated
  using (public.is_admin() or public.is_teacher_of(student_id))
  with check (public.is_admin() or public.is_teacher_of(student_id));
create policy reports_delete on public.student_reports for delete to authenticated using (
  public.is_admin() or (public.is_teacher_of(student_id) and status = 'draft')
);
create policy ai_settings_read on public.ai_settings for select to authenticated using (public.is_admin());
create policy ai_settings_update on public.ai_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy ai_usage_read on public.ai_usage for select to authenticated using (public.is_admin());
create policy home_revisions_read on public.home_revisions for select to authenticated using (
  public.is_admin() or public.is_teacher_of(student_id) or public.is_parent_of(student_id)
);
create policy home_revisions_insert on public.home_revisions for insert to authenticated with check (
  public.is_admin()
  or (public.is_parent_of(student_id) and revised_on between public.academy_today() - 2 and public.academy_today())
);
create policy home_revisions_delete on public.home_revisions for delete to authenticated using (
  (public.is_admin() or public.is_parent_of(student_id)) and revised_on >= public.academy_today() - 1
);

drop trigger class_students_academy_check on public.class_students;
drop trigger students_lock_academy on public.students;
drop trigger classes_lock_academy on public.classes;
drop trigger announcements_lock_academy on public.announcements;
drop trigger students_subscription on public.students;
drop trigger classes_subscription on public.classes;
drop trigger lessons_subscription on public.lessons;
drop trigger reports_subscription on public.student_reports;
drop function public.check_class_student();
drop function public.lock_academy_id();
drop function public.check_subscription_write();
drop function public.academy_defaults() cascade;
drop function public.admin_of_student(uuid);
drop function public.admin_of_class(uuid);
drop function public.admin_of_profile(uuid);
drop function public.academy_join_code();
drop function public.admin_regenerate_join_code();
drop function public.academy_overview();
drop function public.join_academy(text);
drop function public.platform_academies();
drop function public.platform_create_academy(text, text, integer);
drop function public.platform_set_subscription(uuid, text, text, date, date, integer);
drop function public.platform_assign_user(text, uuid, user_role);
drop function public.accept_notice(text);
drop function public.is_platform_admin();
drop function public.academy_state(uuid);
drop function public.academy_student_limit(uuid);

alter table public.ai_settings drop constraint ai_settings_pkey;
alter table public.ai_settings add column id boolean not null default true check (id);
alter table public.ai_settings add primary key (id);
alter table public.ai_settings drop column academy_id;

drop index public.students_name_birth_unique;
create unique index students_name_birth_unique on public.students (lower(btrim(full_name)), birth_date) where birth_date is not null;

alter table public.students      drop column academy_id;
alter table public.classes       drop column academy_id;
alter table public.announcements drop column academy_id;
alter table public.ai_usage      drop column academy_id;
alter table public.profiles      drop column academy_id;

drop table public.consents;
drop table public.platform_admins;
drop table public.academies;
drop table public.plans;
drop function public.my_academy();
