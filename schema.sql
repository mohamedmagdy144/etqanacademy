-- =====================================================================
-- Quran Academy platform: database schema, permissions, helpers (state after migrations 01-07)
-- Run this ONCE in the Supabase SQL Editor (Dashboard > SQL Editor > New query).
-- Safe rule of thumb: every table has Row Level Security (RLS) switched on,
-- so the database itself refuses to show a parent another family's data,
-- even if the website code had a bug.
-- =====================================================================

-- ---------- Types ----------------------------------------------------
create type user_role        as enum ('pending', 'parent', 'teacher', 'admin');
create type attendance_status as enum ('present', 'absent', 'excused', 'late');
create type lesson_status    as enum ('draft', 'published');
create type revision_result  as enum ('solid', 'some_help', 'needs_work');

-- ---------- Reference data: surahs ------------------------------------
create table public.surahs (
  number   int primary key check (number between 1 and 114),
  name_en  text not null,
  name_ar  text not null,
  verses   int  not null check (verses > 0),
  juz      int
);

-- Phase 1 ships Juz' Amma (surahs 78 to 114). Add other surahs later with plain INSERTs.
insert into public.surahs (number, name_en, name_ar, verses, juz) values
 (78,'An-Naba''','النبأ',40,30),(79,'An-Nazi''at','النازعات',46,30),(80,'''Abasa','عبس',42,30),
 (81,'At-Takwir','التكوير',29,30),(82,'Al-Infitar','الانفطار',19,30),(83,'Al-Mutaffifin','المطففين',36,30),
 (84,'Al-Inshiqaq','الانشقاق',25,30),(85,'Al-Buruj','البروج',22,30),(86,'At-Tariq','الطارق',17,30),
 (87,'Al-A''la','الأعلى',19,30),(88,'Al-Ghashiyah','الغاشية',26,30),(89,'Al-Fajr','الفجر',30,30),
 (90,'Al-Balad','البلد',20,30),(91,'Ash-Shams','الشمس',15,30),(92,'Al-Layl','الليل',21,30),
 (93,'Ad-Duha','الضحى',11,30),(94,'Ash-Sharh','الشرح',8,30),(95,'At-Tin','التين',8,30),
 (96,'Al-''Alaq','العلق',19,30),(97,'Al-Qadr','القدر',5,30),(98,'Al-Bayyinah','البينة',8,30),
 (99,'Az-Zalzalah','الزلزلة',8,30),(100,'Al-''Adiyat','العاديات',11,30),(101,'Al-Qari''ah','القارعة',11,30),
 (102,'At-Takathur','التكاثر',8,30),(103,'Al-''Asr','العصر',3,30),(104,'Al-Humazah','الهمزة',9,30),
 (105,'Al-Fil','الفيل',5,30),(106,'Quraysh','قريش',4,30),(107,'Al-Ma''un','الماعون',7,30),
 (108,'Al-Kawthar','الكوثر',3,30),(109,'Al-Kafirun','الكافرون',6,30),(110,'An-Nasr','النصر',3,30),
 (111,'Al-Masad','المسد',5,30),(112,'Al-Ikhlas','الإخلاص',4,30),(113,'Al-Falaq','الفلق',5,30),
 (114,'An-Nas','الناس',6,30);

-- ---------- People ------------------------------------------------------
-- One profile per login. New sign-ups are always 'pending' until an admin approves them.
create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  role       user_role not null default 'pending',
  blocked    boolean not null default false,   -- true = access switched off (rejected or suspended), reversible
  full_name  text not null default '',
  phone      text,
  locale     text not null default 'ar' check (locale in ('ar','en')),
  created_at timestamptz not null default now()
);

-- Emails live in their own table so only admins (and the owner) can read them.
create table public.user_contacts (
  id    uuid primary key references public.profiles(id) on delete cascade,
  email text not null
);

create table public.students (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null check (length(trim(full_name)) > 0),
  birth_date  date,
  level       text not null default 'beginner' check (level in ('beginner','intermediate','advanced')),
  avatar      text not null default 'star' check (avatar in ('star','moon','book','lantern','crescent','leaf')),
  active      boolean not null default true,
  is_sample   boolean not null default false,   -- true = fictional demo record
  created_at  timestamptz not null default now()
);
create unique index students_name_birth_unique on public.students (lower(btrim(full_name)), birth_date) where birth_date is not null;

create table public.parent_students (
  parent_id    uuid not null references public.profiles(id) on delete cascade,
  student_id   uuid not null references public.students(id) on delete cascade,
  relationship text,
  primary key (parent_id, student_id)
);
create index parent_students_student on public.parent_students (student_id);

create table public.classes (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  schedule   text,
  level      text,
  teacher_id uuid references public.profiles(id) on delete set null,
  is_sample  boolean not null default false,
  created_at timestamptz not null default now()
);
create index classes_teacher on public.classes (teacher_id);

create table public.class_students (
  class_id   uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  primary key (class_id, student_id),
  constraint class_students_one_class unique (student_id)   -- a student belongs to one class at a time
);
create index class_students_student on public.class_students (student_id);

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

-- ---------- Lessons ------------------------------------------------------
create table public.lessons (
  id             uuid primary key default gen_random_uuid(),
  student_id     uuid not null references public.students(id) on delete cascade,
  class_id       uuid references public.classes(id) on delete set null,
  teacher_id     uuid not null references public.profiles(id),
  lesson_date    date not null,
  attendance     attendance_status not null,
  new_surah      int references public.surahs(number),
  new_from       int,
  new_to         int,
  recitation     smallint check (recitation    between 1 and 3),   -- 1 needs work, 2 good, 3 strong
  tajweed        smallint check (tajweed       between 1 and 3),
  participation  smallint check (participation between 1 and 3),
  focus_areas    text[] not null default '{}',
  tajweed_notes  text,
  strengths      text,
  difficulties   text,
  home_practice  text,
  parent_note    text,
  status         lesson_status not null default 'draft',
  published_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  is_sample      boolean not null default false,
  unique (student_id, lesson_date),
  check ((new_surah is null) = (new_from is null) and (new_surah is null) = (new_to is null)),
  check (new_from is null or (new_from >= 1 and new_to >= new_from))
);
create index lessons_student_date on public.lessons (student_id, lesson_date desc);
create index lessons_teacher on public.lessons (teacher_id);
create index lessons_class on public.lessons (class_id);
create index lessons_new_surah on public.lessons (new_surah) where new_surah is not null;

create table public.lesson_revisions (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  surah     int  not null references public.surahs(number),
  result    revision_result not null default 'solid',
  primary key (lesson_id, surah)
);
create index lesson_revisions_surah on public.lesson_revisions (surah);

-- Teacher/admin-only notes. Parents can never read this table. (Parent-facing fields stay on lessons.)
create table public.lesson_internal (
  lesson_id    uuid primary key references public.lessons(id) on delete cascade,
  mistakes     text,
  observations text,
  updated_at   timestamptz not null default now()
);
comment on column public.lessons.strengths     is 'PARENT-FACING once published';
comment on column public.lessons.difficulties  is 'PARENT-FACING once published (constructive wording)';
comment on column public.lessons.tajweed_notes is 'PARENT-FACING once published';
comment on table  public.lesson_internal       is 'Teacher/admin only. Never readable by parents.';

-- ---------- Home practice, missions, achievements -------------------------
create table public.revision_logs (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  log_date   date not null,
  logged_by  uuid default auth.uid(),
  unique (student_id, log_date)
);

create table public.weekly_missions (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  title      text not null check (length(trim(title)) > 0),
  target     int  not null default 1 check (target between 1 and 14),
  stars      int  not null default 10 check (stars between 0 and 100),
  week_start date not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index weekly_missions_student_week on public.weekly_missions (student_id, week_start);

create table public.mission_checkins (
  mission_id   uuid not null references public.weekly_missions(id) on delete cascade,
  checkin_date date not null,
  primary key (mission_id, checkin_date)
);

create table public.achievements (
  code           text primary key,
  title_ar       text not null,
  title_en       text not null,
  description_ar text not null,
  description_en text not null
);
insert into public.achievements values
 ('first_lesson','أول درس','First lesson','حضرتَ أول درس لك','Attended a first lesson'),
 ('five_lessons','خمسة دروس','Five lessons','حضرتَ خمسة دروس','Attended five lessons'),
 ('first_surah','أول سورة كاملة','First complete surah','أتممتَ حفظ سورة كاملة','Completed a whole surah'),
 ('streak_7','سبعة أيام مراجعة','Seven days of revision','راجعتَ سبعة أيام متتالية','Revised seven days in a row');

create table public.student_achievements (
  student_id uuid not null references public.students(id) on delete cascade,
  code       text not null references public.achievements(code),
  awarded_at timestamptz not null default now(),
  primary key (student_id, code)
);
create index student_achievements_code on public.student_achievements (code);

create table public.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (length(trim(title)) > 0),
  body       text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  is_sample  boolean not null default false
);

-- =====================================================================
-- Helper functions used by the permission rules.
-- SECURITY DEFINER = they read the tables as the owner, which avoids
-- circular permission checks. They only ever answer about auth.uid().
-- =====================================================================
-- "Today" for the academy is always Cairo's calendar day, whatever the server's own clock says.
create function public.academy_today() returns date
language sql stable set search_path = public as $$
  select (now() at time zone 'Africa/Cairo')::date
$$;

create function public.current_user_role() returns user_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' and not blocked from public.profiles where id = auth.uid()), false)
$$;

create function public.is_parent_of(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.parent_students ps
                 join public.profiles p on p.id = ps.parent_id and p.role = 'parent' and not p.blocked
                 join public.students s on s.id = ps.student_id and s.active
                 where ps.parent_id = auth.uid() and ps.student_id = sid)
$$;

-- A teacher "has" a student when the student is in a class that teacher teaches.
create function public.is_teacher_of(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_students cs
                 join public.classes c on c.id = cs.class_id
                 join public.profiles p on p.id = c.teacher_id and p.role = 'teacher' and not p.blocked
                 join public.students s on s.id = cs.student_id and s.active
                 where cs.student_id = sid and c.teacher_id = auth.uid())
$$;

create function public.teaches_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes c
                 join public.profiles p on p.id = c.teacher_id and p.role = 'teacher' and not p.blocked
                 where c.id = cid and c.teacher_id = auth.uid())
$$;

create function public.parent_sees_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_students cs
                 join public.parent_students ps on ps.student_id = cs.student_id
                 join public.profiles p on p.id = ps.parent_id and p.role = 'parent' and not p.blocked
                 join public.students s on s.id = cs.student_id and s.active
                 where cs.class_id = cid and ps.parent_id = auth.uid())
$$;

create function public.parent_sees_teacher(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes c
                 join public.class_students cs on cs.class_id = c.id
                 join public.parent_students ps on ps.student_id = cs.student_id
                 join public.profiles p on p.id = ps.parent_id and p.role = 'parent' and not p.blocked
                 join public.students s on s.id = cs.student_id and s.active
                 where c.teacher_id = tid and ps.parent_id = auth.uid())
$$;

create function public.is_active_member() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('parent','teacher','admin') and not blocked from public.profiles where id = auth.uid()), false)
$$;

-- =====================================================================
-- Triggers: sign-up, validation, timestamps, achievements
-- =====================================================================
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''));
  insert into public.user_contacts (id, email) values (new.id, coalesce(new.email, ''));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.check_class_teacher() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.teacher_id is not null and not exists
     (select 1 from public.profiles where id = new.teacher_id and role = 'teacher' and not blocked) then
    raise exception 'The class teacher must be an active teacher';
  end if;
  return new;
end $$;
create trigger classes_teacher_check before insert or update on public.classes
  for each row execute function public.check_class_teacher();

create function public.check_parent_link() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select role from public.profiles where id = new.parent_id) <> 'parent' then
    raise exception 'Only accounts with the parent role can be linked to a student';
  end if;
  return new;
end $$;
create trigger parent_link_check before insert or update on public.parent_students
  for each row execute function public.check_parent_link();

create function public.guard_profile_update() returns trigger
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

create function public.guard_profile_delete() returns trigger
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

create function public.validate_lesson() returns trigger
language plpgsql set search_path = public as $$
declare v int;
begin
  if new.lesson_date > public.academy_today() then
    raise exception 'A lesson cannot be dated in the future';
  end if;
  if new.new_surah is not null then
    select verses into v from public.surahs where number = new.new_surah;
    if new.new_to > v then
      raise exception 'Verse % is beyond the end of this surah (% verses)', new.new_to, v;
    end if;
  end if;
  new.updated_at := now();
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  if new.status = 'draft' then
    new.published_at := null;
  end if;
  return new;
end $$;
create trigger lessons_validate before insert or update on public.lessons
  for each row execute function public.validate_lesson();

-- Home revision days and mission ticks can never be in the future, and a mission tick must fall inside that mission's week.
create function public.check_log_date() returns trigger
language plpgsql security definer set search_path = public as $$
declare ws date;
begin
  if tg_table_name = 'revision_logs' then
    if new.log_date > public.academy_today() then
      raise exception 'Revision cannot be logged for a future day';
    end if;
  else
    if new.checkin_date > public.academy_today() then
      raise exception 'A mission cannot be ticked for a future day';
    end if;
    select week_start into ws from public.weekly_missions where id = new.mission_id;
    if new.checkin_date < ws or new.checkin_date > ws + 6 then
      raise exception 'The tick must fall inside the mission week';
    end if;
  end if;
  return new;
end $$;
create trigger revision_logs_date_check before insert or update on public.revision_logs
  for each row execute function public.check_log_date();
create trigger mission_checkins_date_check before insert or update on public.mission_checkins
  for each row execute function public.check_log_date();

-- Achievements are awarded by the database from real records. Nobody can award them by hand.
create function public.award_achievements(p_student uuid) returns void
language plpgsql security definer set search_path = public as $$
declare attended int;
begin
  select count(*) into attended from public.lessons
   where student_id = p_student and status = 'published' and attendance in ('present','late');

  if attended >= 1 then
    insert into public.student_achievements (student_id, code) values (p_student, 'first_lesson')
    on conflict do nothing;
  end if;
  if attended >= 5 then
    insert into public.student_achievements (student_id, code) values (p_student, 'five_lessons')
    on conflict do nothing;
  end if;

  if exists (
    select 1 from public.surahs s
    where (select count(distinct v) from public.lessons l, generate_series(l.new_from, l.new_to) v
           where l.student_id = p_student and l.status = 'published' and l.new_surah = s.number) = s.verses
  ) then
    insert into public.student_achievements (student_id, code) values (p_student, 'first_surah')
    on conflict do nothing;
  end if;

  if exists (
    select 1 from public.revision_logs r
    where r.student_id = p_student
      and (select count(*) from public.revision_logs r2
           where r2.student_id = p_student and r2.log_date between r.log_date - 6 and r.log_date) = 7
  ) then
    insert into public.student_achievements (student_id, code) values (p_student, 'streak_7')
    on conflict do nothing;
  end if;
end $$;

create function public.trg_award() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.award_achievements(new.student_id);
  return new;
end $$;
create trigger lessons_award after insert or update on public.lessons
  for each row execute function public.trg_award();
create trigger revision_logs_award after insert on public.revision_logs
  for each row execute function public.trg_award();

-- Parents may pick their child's avatar. Admins may too. Nothing else about the student.
create function public.set_student_avatar(p_student uuid, p_avatar text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_parent_of(p_student) or public.is_admin()) then
    raise exception 'Not allowed';
  end if;
  update public.students set avatar = p_avatar where id = p_student;
end $$;

-- Admin-only button to wipe all fictional demo records (never touches real ones).
create function public.admin_delete_sample_data() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  delete from public.students      where is_sample;
  delete from public.classes       where is_sample;
  delete from public.announcements where is_sample;
end $$;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.surahs               enable row level security;
alter table public.profiles             enable row level security;
alter table public.user_contacts        enable row level security;
alter table public.students             enable row level security;
alter table public.parent_students      enable row level security;
alter table public.classes              enable row level security;
alter table public.class_students       enable row level security;
alter table public.lessons              enable row level security;
alter table public.lesson_revisions     enable row level security;
alter table public.revision_logs        enable row level security;
alter table public.weekly_missions      enable row level security;
alter table public.mission_checkins     enable row level security;
alter table public.achievements         enable row level security;
alter table public.student_achievements enable row level security;
alter table public.announcements        enable row level security;
alter table public.class_sessions       enable row level security;
alter table public.lesson_internal      enable row level security;

-- reference data
create policy surahs_read       on public.surahs       for select to authenticated using (true);
create policy achievements_read on public.achievements for select to authenticated using (true);

-- profiles: yourself; admins see all; parents see their children's teachers
create policy profiles_read on public.profiles for select to authenticated using (
  id = (select auth.uid()) or public.is_admin() or public.parent_sees_teacher(id)
);
-- one update rule: you may edit yourself but never your own role; admins may edit anyone (this is how accounts are approved)
create policy profiles_update on public.profiles for update to authenticated
  using      (id = (select auth.uid()) or public.is_admin())
  with check ((id = (select auth.uid()) and role = public.current_user_role()) or public.is_admin());

create policy contacts_read on public.user_contacts for select to authenticated using (
  id = (select auth.uid()) or public.is_admin()
);

-- students
create policy students_read on public.students for select to authenticated using (
  public.is_admin() or public.is_teacher_of(id) or public.is_parent_of(id)
);
create policy students_admin_write_insert on public.students for insert to authenticated with check (public.is_admin());
create policy students_admin_write_update on public.students for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy students_admin_write_delete on public.students for delete to authenticated using (public.is_admin());

-- parent links
create policy parent_students_read on public.parent_students for select to authenticated using (
  public.is_admin() or parent_id = (select auth.uid())
);
create policy parent_students_admin_write_insert on public.parent_students for insert to authenticated with check (public.is_admin());
create policy parent_students_admin_write_update on public.parent_students for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy parent_students_admin_write_delete on public.parent_students for delete to authenticated using (public.is_admin());

-- classes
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

-- lessons: teachers write only their own records for students they teach;
-- parents read only PUBLISHED lessons of their own children.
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

create policy lesson_revisions_read on public.lesson_revisions for select to authenticated using (
  exists (select 1 from public.lessons l where l.id = lesson_id)      -- inherits lesson visibility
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

-- structured class sessions
create policy class_sessions_read on public.class_sessions for select to authenticated using (
  public.is_admin() or public.teaches_class(class_id) or public.parent_sees_class(class_id)
);
create policy class_sessions_insert on public.class_sessions for insert to authenticated with check (public.is_admin());
create policy class_sessions_update on public.class_sessions for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy class_sessions_delete on public.class_sessions for delete to authenticated using (public.is_admin());

-- teacher-only lesson notes (parents can never read these)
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

-- home revision days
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

-- missions
create policy missions_read on public.weekly_missions for select to authenticated using (
  public.is_admin() or public.is_teacher_of(student_id) or public.is_parent_of(student_id)
);
create policy missions_teacher_write_insert on public.weekly_missions for insert to authenticated with check (public.is_admin() or public.is_teacher_of(student_id));
create policy missions_teacher_write_update on public.weekly_missions for update to authenticated using (public.is_admin() or public.is_teacher_of(student_id)) with check (public.is_admin() or public.is_teacher_of(student_id));
create policy missions_teacher_write_delete on public.weekly_missions for delete to authenticated using (public.is_admin() or public.is_teacher_of(student_id));

create policy checkins_read on public.mission_checkins for select to authenticated using (
  exists (select 1 from public.weekly_missions m where m.id = mission_id)
);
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

-- achievements are read-only for everyone (written only by award_achievements)
create policy student_achievements_read on public.student_achievements for select to authenticated using (
  public.is_admin() or public.is_teacher_of(student_id) or public.is_parent_of(student_id)
);

-- announcements
create policy announcements_read on public.announcements for select to authenticated using (
  public.is_active_member()
);
create policy announcements_admin_write_insert on public.announcements for insert to authenticated with check (public.is_admin());
create policy announcements_admin_write_update on public.announcements for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy announcements_admin_write_delete on public.announcements for delete to authenticated using (public.is_admin());

-- =====================================================================
-- Grants: nothing for anonymous visitors, table access for signed-in users
-- (RLS above decides which ROWS they can touch).
-- =====================================================================
revoke all on all tables    in schema public from anon;
revoke all on all functions in schema public from anon, authenticated, public;
revoke all on all sequences in schema public from anon;

-- Supabase hands out broad permissions on anything created later. Make "later" private by default,
-- so a future table or function is never exposed by accident (each must be granted deliberately).
alter default privileges in schema public revoke all on tables    from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Only these functions may be called from the website. Everything else is internal.
grant execute on function
  public.current_user_role(), public.is_admin(), public.is_parent_of(uuid), public.is_teacher_of(uuid),
  public.teaches_class(uuid), public.parent_sees_class(uuid), public.parent_sees_teacher(uuid),
  public.is_active_member(), public.academy_today(), public.set_student_avatar(uuid, text), public.admin_delete_sample_data(), public.admin_set_student_class(uuid, uuid)
  to authenticated;

-- user_contacts is written only by the sign-up trigger, never from the website.
revoke insert, update, delete on public.user_contacts from authenticated;
revoke insert, update, delete on public.student_achievements from authenticated;
revoke insert, delete on public.profiles from authenticated;

-- 08_ai_reports  (additive: new tables and functions only; no existing data is touched)
-- Progress reports: a teacher-approved summary for a period. AI (or a plain template) only ever writes a DRAFT.
-- Parents can read only PUBLISHED reports of their own active children.

create table public.student_reports (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references public.students(id) on delete cascade,
  period_start date not null,
  period_end   date not null,
  status       text not null default 'draft' check (status in ('draft','published')),
  body         text not null default '',
  facts        jsonb not null default '{}'::jsonb,   -- exactly what the draft was written from (audit trail)
  source       text not null default 'template' check (source in ('template','ai','manual')),
  model        text,
  created_by   uuid references public.profiles(id) on delete set null,
  approved_by  uuid references public.profiles(id) on delete set null,
  published_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (period_end >= period_start),
  check (period_end <= public.academy_today()),
  unique (student_id, period_start, period_end)
);
create index student_reports_student on public.student_reports(student_id);

-- Stamp approval details; a published report always has an approver and a time.
create or replace function public.report_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if new.status = 'published' then
    if tg_op = 'INSERT' or old.status <> 'published' then new.approved_by := auth.uid(); new.published_at := now(); end if;
  else
    new.approved_by := null; new.published_at := null;
  end if;
  return new;
end $$;
create trigger student_reports_stamp before insert or update on public.student_reports
  for each row execute function public.report_stamp();
revoke all on function public.report_stamp() from public, anon, authenticated;

revoke all on public.student_reports from anon;
grant select, insert, update, delete on public.student_reports to authenticated;
alter table public.student_reports enable row level security;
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

-- AI settings (one row) and a usage log. Drafting stays OFF until an administrator turns it on.
create table public.ai_settings (
  id          boolean primary key default true check (id),
  enabled     boolean not null default false,
  monthly_cap integer not null default 100 check (monthly_cap between 0 and 10000),
  updated_at  timestamptz not null default now()
);
insert into public.ai_settings (id) values (true);
revoke all on public.ai_settings from anon;
grant select, update on public.ai_settings to authenticated;
alter table public.ai_settings enable row level security;
create policy ai_settings_read on public.ai_settings for select to authenticated using (public.is_admin());
create policy ai_settings_update on public.ai_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

create table public.ai_usage (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles(id) on delete set null,
  student_id uuid references public.students(id) on delete set null,
  created_at timestamptz not null default now(),
  model      text,
  tokens_in  integer,
  tokens_out integer,
  ok         boolean
);
create index ai_usage_created on public.ai_usage(created_at);
revoke all on public.ai_usage from anon;
grant select on public.ai_usage to authenticated;       -- no insert/update: only the two functions below write
alter table public.ai_usage enable row level security;
create policy ai_usage_read on public.ai_usage for select to authenticated using (public.is_admin());

-- Status for the screens: is drafting on, and how much of the month's allowance is left?
create or replace function public.ai_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.is_admin() or exists (select 1 from public.profiles where id = auth.uid() and role = 'teacher' and not blocked)
    then (select jsonb_build_object('enabled', s.enabled, 'cap', s.monthly_cap,
            'used', (select count(*) from public.ai_usage u where date_trunc('month', u.created_at at time zone 'Africa/Cairo') = date_trunc('month', now() at time zone 'Africa/Cairo'))) from public.ai_settings s)
    else null end
$$;

-- Called by the drafting function BEFORE it spends money. Checks permission, the on/off switch, the monthly cap and a per-student daily limit.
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

create or replace function public.ai_finish_call(p_id uuid, p_in integer, p_out integer, p_ok boolean, p_model text) returns void
language sql security definer set search_path = public as $$
  update public.ai_usage set tokens_in = p_in, tokens_out = p_out, ok = p_ok, model = p_model where id = p_id and user_id = auth.uid()
$$;

revoke all on function public.ai_status(), public.ai_reserve_call(uuid), public.ai_finish_call(uuid, integer, integer, boolean, text) from public, anon;
grant execute on function public.ai_status(), public.ai_reserve_call(uuid), public.ai_finish_call(uuid, integer, integer, boolean, text) to authenticated;

comment on table public.student_reports is 'Teacher-approved progress reports. Parents read only status=published.';
comment on table public.ai_usage is 'Cost log for AI drafting. Contains no student text.';

-- 09_learning_progress (additive; no existing record is modified)
-- (1) home_revisions: a parent/child ticks "we revised this surah" for a surah the teacher has already taught.
--     It records consistency and updates the revision plan; it never creates memorization progress.
-- (2) More achievements, all earned from real records and rewarding consistency, not speed.

create table public.home_revisions (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  surah      int  not null references public.surahs(number),
  revised_on date not null,
  logged_by  uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (student_id, surah, revised_on)
);
create index home_revisions_student on public.home_revisions (student_id, revised_on desc);

create function public.check_home_revision() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.revised_on > public.academy_today() then raise exception 'A revision date cannot be in the future'; end if;
  if not exists (select 1 from public.lessons l
                 where l.student_id = new.student_id and l.status = 'published' and l.attendance in ('present','late')
                   and l.new_surah = new.surah and l.new_from is not null) then
    raise exception 'This surah has not been taught yet';
  end if;
  return new;
end $$;
create trigger home_revisions_check before insert or update on public.home_revisions
  for each row execute function public.check_home_revision();

-- A home revision also counts as a revision DAY (one per day at most), which feeds the streak and badges.
create function public.home_revision_day() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.revision_logs (student_id, log_date, logged_by) values (new.student_id, new.revised_on, new.logged_by)
  on conflict (student_id, log_date) do nothing;
  return new;
end $$;
create trigger home_revisions_day after insert on public.home_revisions
  for each row execute function public.home_revision_day();
revoke all on function public.check_home_revision(), public.home_revision_day() from public, anon, authenticated;

revoke all on public.home_revisions from anon;
grant select, insert, delete on public.home_revisions to authenticated;
alter table public.home_revisions enable row level security;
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
comment on table public.home_revisions is 'Parent/child-reported home revision of an already-taught surah. Consistency only; never counts as memorization.';

-- New achievements (reference rows).
insert into public.achievements values
 ('consistent_4w','أربعة أسابيع متواصلة','Four weeks in a row','حضرتَ دروسًا في أربعة أسابيع متتالية','Attended lessons in four weeks in a row'),
 ('revision_5_of_7','مراجعة خمسة أيام','Five revision days','راجعتَ خمسة أيام في أسبوع واحد','Revised on five days in one week'),
 ('solid_revision','مراجعة متقنة','Solid revision','قرأتَ خمس مراجعات من ثلاث سور مختلفة دون مساعدة','Recited five revisions from three different surahs without help'),
 ('three_surahs','ثلاث سور كاملة','Three complete surahs','أتممتَ حفظ ثلاث سور','Completed three whole surahs'),
 ('ten_surahs','عشر سور كاملة','Ten complete surahs','أتممتَ حفظ عشر سور','Completed ten whole surahs'),
 ('missions_3','ثلاث مهام','Three missions','أنجزتَ ثلاث مهام أسبوعية','Completed three weekly missions');

create or replace function public.award_achievements(p_student uuid) returns void
language plpgsql security definer set search_path = public as $$
declare attended int; done_surahs int; solid_n int; solid_surahs int; ok boolean;
begin
  select count(*) into attended from public.lessons
   where student_id = p_student and status = 'published' and attendance in ('present','late') and lesson_date <= public.academy_today();

  if attended >= 1 then
    insert into public.student_achievements (student_id, code) values (p_student, 'first_lesson') on conflict do nothing;
  end if;
  if attended >= 5 then
    insert into public.student_achievements (student_id, code) values (p_student, 'five_lessons') on conflict do nothing;
  end if;

  if exists (
    select 1 from public.surahs s
    where (select count(distinct v) from public.lessons l, generate_series(l.new_from, l.new_to) v
           where l.student_id = p_student and l.status = 'published' and l.attendance in ('present','late') and l.lesson_date <= public.academy_today() and l.new_surah = s.number) = s.verses
  ) then
    insert into public.student_achievements (student_id, code) values (p_student, 'first_surah') on conflict do nothing;
  end if;

  if exists (
    select 1 from public.revision_logs r
    where r.student_id = p_student
      and (select count(*) from public.revision_logs r2
           where r2.student_id = p_student and r2.log_date between r.log_date - 6 and r.log_date) = 7
  ) then
    insert into public.student_achievements (student_id, code) values (p_student, 'streak_7') on conflict do nothing;
  end if;

  -- consistency: lessons attended in 4 consecutive weeks (weeks run Saturday to Friday; 2000-01-01 was a Saturday)
  select exists (
    with wk as (select distinct (l.lesson_date - date '2000-01-01') / 7 as w from public.lessons l
                where l.student_id = p_student and l.status = 'published' and l.attendance in ('present','late') and l.lesson_date <= public.academy_today())
    select 1 from wk a where exists (select 1 from wk where w = a.w + 1) and exists (select 1 from wk where w = a.w + 2) and exists (select 1 from wk where w = a.w + 3)
  ) into ok;
  if ok then insert into public.student_achievements (student_id, code) values (p_student, 'consistent_4w') on conflict do nothing; end if;

  -- five revision days inside one week
  if exists (select 1 from public.revision_logs where student_id = p_student
             group by (log_date - date '2000-01-01') / 7 having count(*) >= 5) then
    insert into public.student_achievements (student_id, code) values (p_student, 'revision_5_of_7') on conflict do nothing;
  end if;

  -- five unaided revisions across at least three different surahs
  select count(*), count(distinct lr.surah) into solid_n, solid_surahs
    from public.lesson_revisions lr join public.lessons l on l.id = lr.lesson_id
   where l.student_id = p_student and l.status = 'published' and l.attendance in ('present','late') and l.lesson_date <= public.academy_today() and lr.result = 'solid';
  if solid_n >= 5 and solid_surahs >= 3 then
    insert into public.student_achievements (student_id, code) values (p_student, 'solid_revision') on conflict do nothing;
  end if;

  -- milestones: completed surahs
  select count(*) into done_surahs from public.surahs s
   where (select count(distinct v) from public.lessons l, generate_series(l.new_from, l.new_to) v
          where l.student_id = p_student and l.status = 'published' and l.attendance in ('present','late') and l.lesson_date <= public.academy_today() and l.new_surah = s.number) = s.verses;
  if done_surahs >= 3 then insert into public.student_achievements (student_id, code) values (p_student, 'three_surahs') on conflict do nothing; end if;
  if done_surahs >= 10 then insert into public.student_achievements (student_id, code) values (p_student, 'ten_surahs') on conflict do nothing; end if;

  -- three finished weekly missions
  if (select count(*) from public.weekly_missions m
       where m.student_id = p_student
         and (select count(*) from public.mission_checkins c where c.mission_id = m.id) >= m.target) >= 3 then
    insert into public.student_achievements (student_id, code) values (p_student, 'missions_3') on conflict do nothing;
  end if;
end $$;

create function public.trg_award_mission() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.award_achievements((select student_id from public.weekly_missions where id = new.mission_id));
  return new;
end $$;
create trigger mission_checkins_award after insert on public.mission_checkins
  for each row execute function public.trg_award_mission();
revoke all on function public.trg_award_mission() from public, anon, authenticated;

create function public.trg_award_from_lesson_revision() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.award_achievements((select student_id from public.lessons where id = new.lesson_id));
  return new;
end $$;
revoke all on function public.trg_award_from_lesson_revision() from public, anon, authenticated;


-- Achievements must also be re-checked when revision results or home revision ticks arrive after the lesson was saved.
create trigger lesson_revisions_award after insert or update on public.lesson_revisions
  for each row execute function public.trg_award_from_lesson_revision();
create trigger home_revisions_award after insert on public.home_revisions
  for each row execute function public.trg_award();

-- 11_multi_academy (academy isolation, plans, subscription state, consent)
-- Migration 11: multi-academy (tenant) isolation, plans, subscription state, consent record.
-- ADDITIVE for data: no row is deleted. Every existing record is attached to ONE academy (the first one).
-- Security model: every user belongs to at most one academy (profiles.academy_id). Every policy below
-- compares the row's academy with my_academy(). Nothing relies on the website to filter.

-- ---------------------------------------------------------------------
-- 1. Plans (configuration, not hard-coded in the app) and academies
-- ---------------------------------------------------------------------
create table public.plans (
  code          text primary key,
  name_ar       text not null,
  name_en       text not null,
  student_limit integer not null check (student_limit > 0),
  price_egp     integer not null check (price_egp >= 0),   -- provisional list price per month; no billing is connected
  sort          integer not null default 0,
  active        boolean not null default true
);
insert into public.plans (code, name_ar, name_en, student_limit, price_egp, sort) values
  ('basic',   'الأساسية', 'Basic',    50,  399, 1),
  ('plus',    'المتقدمة', 'Plus',    150,  699, 2),
  ('premium', 'المميزة',  'Premium', 300, 1199, 3);

create table public.academies (
  id                     uuid primary key default gen_random_uuid(),
  name                   text not null check (length(trim(name)) > 0),
  join_code              text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  plan_code              text not null default 'basic' references public.plans(code),
  status                 text not null default 'trial' check (status in ('trial','active','suspended','cancelled')),
  trial_ends_at          date,
  current_period_end     date,
  student_limit_override integer check (student_limit_override is null or student_limit_override > 0),
  created_at             timestamptz not null default now()
);

-- The existing academy becomes academy #1 (a 90-day pilot trial; the owner can change this).
insert into public.academies (name, plan_code, status, trial_ends_at)
values ('رحلتي مع القرآن', 'basic', 'trial', public.academy_today() + 90);

-- Platform owners (the people who sell and manage academies). No policy and no grant: only the functions below read it.
create table public.platform_admins (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. academy_id on every tenant-owned table, backfilled, then made mandatory
-- ---------------------------------------------------------------------
alter table public.profiles      add column academy_id uuid references public.academies(id);
alter table public.students      add column academy_id uuid references public.academies(id);
alter table public.classes       add column academy_id uuid references public.academies(id);
alter table public.announcements add column academy_id uuid references public.academies(id);
alter table public.ai_usage      add column academy_id uuid references public.academies(id);
alter table public.ai_settings   add column academy_id uuid references public.academies(id) on delete cascade;

update public.profiles      set academy_id = (select id from public.academies order by created_at limit 1);
update public.students      set academy_id = (select id from public.academies order by created_at limit 1);
update public.classes       set academy_id = (select id from public.academies order by created_at limit 1);
update public.announcements set academy_id = (select id from public.academies order by created_at limit 1);
update public.ai_usage      set academy_id = (select id from public.academies order by created_at limit 1);
update public.ai_settings   set academy_id = (select id from public.academies order by created_at limit 1);

alter table public.students      alter column academy_id set not null;
alter table public.classes       alter column academy_id set not null;
alter table public.announcements alter column academy_id set not null;
alter table public.ai_usage      alter column academy_id set not null;
alter table public.ai_settings   alter column academy_id set not null;

-- AI switch and cap are now per academy
alter table public.ai_settings drop constraint ai_settings_pkey;
alter table public.ai_settings drop column id;
alter table public.ai_settings add primary key (academy_id);

create index profiles_academy      on public.profiles (academy_id);
create index students_academy      on public.students (academy_id);
create index classes_academy       on public.classes (academy_id);
create index announcements_academy on public.announcements (academy_id);
create index ai_usage_academy      on public.ai_usage (academy_id, created_at);

-- A child's name + birth date is unique inside ONE academy, not across the platform.
drop index public.students_name_birth_unique;
create unique index students_name_birth_unique on public.students (academy_id, lower(btrim(full_name)), birth_date) where birth_date is not null;

-- Every new academy starts with AI switched OFF.
create function public.academy_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.ai_settings (academy_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger academies_defaults after insert on public.academies
  for each row execute function public.academy_defaults();
revoke all on function public.academy_defaults() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Helpers: everything answers about auth.uid() and is scoped to ONE academy
-- ---------------------------------------------------------------------
create function public.my_academy() returns uuid
language sql stable security definer set search_path = public as $$
  select academy_id from public.profiles where id = auth.uid() and not blocked
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' and not blocked and academy_id is not null from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_active_member() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('parent','teacher','admin') and not blocked and academy_id is not null from public.profiles where id = auth.uid()), false)
$$;

create function public.admin_of_student(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() and exists (select 1 from public.students where id = sid and academy_id = public.my_academy())
$$;
create function public.admin_of_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() and exists (select 1 from public.classes where id = cid and academy_id = public.my_academy())
$$;
create function public.admin_of_profile(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() and exists (select 1 from public.profiles where id = pid and academy_id = public.my_academy())
$$;

create or replace function public.is_parent_of(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.parent_students ps
                 join public.profiles p on p.id = ps.parent_id and p.role = 'parent' and not p.blocked
                 join public.students s on s.id = ps.student_id and s.active and s.academy_id = p.academy_id
                 where ps.parent_id = auth.uid() and ps.student_id = sid)
$$;

create or replace function public.is_teacher_of(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_students cs
                 join public.classes c on c.id = cs.class_id
                 join public.profiles p on p.id = c.teacher_id and p.role = 'teacher' and not p.blocked and p.academy_id = c.academy_id
                 join public.students s on s.id = cs.student_id and s.active and s.academy_id = c.academy_id
                 where cs.student_id = sid and c.teacher_id = auth.uid())
$$;

create or replace function public.teaches_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes c
                 join public.profiles p on p.id = c.teacher_id and p.role = 'teacher' and not p.blocked and p.academy_id = c.academy_id
                 where c.id = cid and c.teacher_id = auth.uid())
$$;

create or replace function public.parent_sees_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_students cs
                 join public.classes c on c.id = cs.class_id
                 join public.parent_students ps on ps.student_id = cs.student_id
                 join public.profiles p on p.id = ps.parent_id and p.role = 'parent' and not p.blocked and p.academy_id = c.academy_id
                 join public.students s on s.id = cs.student_id and s.active and s.academy_id = c.academy_id
                 where cs.class_id = cid and ps.parent_id = auth.uid())
$$;

create or replace function public.parent_sees_teacher(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes c
                 join public.class_students cs on cs.class_id = c.id
                 join public.parent_students ps on ps.student_id = cs.student_id
                 join public.profiles p on p.id = ps.parent_id and p.role = 'parent' and not p.blocked and p.academy_id = c.academy_id
                 join public.students s on s.id = cs.student_id and s.active and s.academy_id = c.academy_id
                 where c.teacher_id = tid and ps.parent_id = auth.uid())
$$;

create function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_admins pa join public.profiles p on p.id = pa.user_id
                 where pa.user_id = auth.uid() and not p.blocked)
$$;

-- ---------------------------------------------------------------------
-- 4. Triggers that keep relationships inside one academy
-- ---------------------------------------------------------------------
-- New sign-ups join an academy ONLY through its join code, and always start as 'pending'.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare a uuid;
begin
  select id into a from public.academies
   where lower(join_code) = lower(btrim(coalesce(new.raw_user_meta_data->>'join_code', ''))) and status <> 'cancelled';
  insert into public.profiles (id, full_name, academy_id)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), a);
  insert into public.user_contacts (id, email) values (new.id, coalesce(new.email, ''));
  return new;
end $$;

create or replace function public.check_class_teacher() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.teacher_id is not null and not exists
     (select 1 from public.profiles where id = new.teacher_id and role = 'teacher' and not blocked and academy_id = new.academy_id) then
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
  if (select academy_id from public.profiles where id = new.parent_id) is distinct from (select academy_id from public.students where id = new.student_id) then
    raise exception 'The parent and the student must belong to the same academy';
  end if;
  return new;
end $$;

create function public.check_class_student() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select academy_id from public.classes where id = new.class_id) is distinct from (select academy_id from public.students where id = new.student_id) then
    raise exception 'The class and the student must belong to the same academy';
  end if;
  return new;
end $$;
create trigger class_students_academy_check before insert or update on public.class_students
  for each row execute function public.check_class_student();

-- A record never moves to another academy (only the platform functions below may attach a person to one).
create function public.lock_academy_id() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.academy_id is distinct from old.academy_id and coalesce(current_setting('app.platform_op', true), '') <> '1' then
    raise exception 'A record cannot be moved to another academy' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger students_lock_academy      before update on public.students      for each row execute function public.lock_academy_id();
create trigger classes_lock_academy       before update on public.classes       for each row execute function public.lock_academy_id();
create trigger announcements_lock_academy before update on public.announcements for each row execute function public.lock_academy_id();

create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.academy_id is distinct from old.academy_id and coalesce(current_setting('app.platform_op', true), '') <> '1' then
    raise exception 'An account cannot change its academy' using errcode = '42501';
  end if;
  if auth.uid() is not null and (new.role is distinct from old.role or new.blocked is distinct from old.blocked)
     and coalesce(current_setting('app.platform_op', true), '') <> '1' and not public.is_admin() then
    raise exception 'Only an administrator can change a role or block an account' using errcode = '42501';
  end if;
  -- the last ACTIVE administrator of EACH academy is protected
  if old.role = 'admin' and not old.blocked and (new.role <> 'admin' or new.blocked) then
    perform pg_advisory_xact_lock(7001);
    if not exists (select 1 from public.profiles where role = 'admin' and not blocked and id <> old.id and academy_id is not distinct from old.academy_id) then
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
    if not exists (select 1 from public.profiles where role = 'admin' and not blocked and id <> old.id and academy_id is not distinct from old.academy_id) then
      raise exception 'The last administrator cannot be deleted';
    end if;
  end if;
  return old;
end $$;

-- ---------------------------------------------------------------------
-- 5. Subscription state and limits (enforced in the database)
-- ---------------------------------------------------------------------
-- ok = trial/active; grace = 7 days after the end date; locked = no NEW students, classes, lessons or reports
-- (existing records stay readable so an academy is never locked out of its own data).
create function public.academy_state(a uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when x.status in ('suspended','cancelled') then 'locked'
    when x.status = 'trial'  then case when x.trial_ends_at is null or x.trial_ends_at >= public.academy_today() then 'trial'
                                       when x.trial_ends_at + 7 >= public.academy_today() then 'grace' else 'locked' end
    when x.status = 'active' then case when x.current_period_end is null or x.current_period_end >= public.academy_today() then 'active'
                                       when x.current_period_end + 7 >= public.academy_today() then 'grace' else 'locked' end
    else 'locked' end
  from public.academies x where x.id = a
$$;

create function public.academy_student_limit(a uuid) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce(x.student_limit_override, p.student_limit) from public.academies x join public.plans p on p.code = x.plan_code where x.id = a
$$;

create function public.check_subscription_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare a uuid; lim int; n int; is_student boolean := (tg_table_name = 'students'); act boolean := false; was_act boolean := false;
begin
  if auth.uid() is null then return new; end if;               -- platform/SQL maintenance is never blocked
  if is_student then
    act := (to_jsonb(new)->>'active')::boolean;
    if tg_op = 'UPDATE' then
      was_act := (to_jsonb(old)->>'active')::boolean;
      if not (act and not was_act) then return new; end if;     -- only re-activating counts as "new"
    end if;
  elsif tg_op = 'UPDATE' then
    return new;
  end if;
  a := case when tg_table_name in ('students', 'classes') then (to_jsonb(new)->>'academy_id')::uuid
            else (select academy_id from public.students where id = (to_jsonb(new)->>'student_id')::uuid) end;
  if coalesce(public.academy_state(a), 'locked') = 'locked' then
    raise exception 'The academy subscription is not active' using errcode = '42501';
  end if;
  if is_student and act then
    lim := public.academy_student_limit(a);
    perform pg_advisory_xact_lock(hashtext(a::text));
    select count(*) into n from public.students where academy_id = a and active and id <> new.id;
    if n >= lim then raise exception 'The student limit of the plan has been reached'; end if;
  end if;
  return new;
end $$;
create trigger students_subscription before insert or update of active on public.students for each row execute function public.check_subscription_write();
create trigger classes_subscription  before insert on public.classes         for each row execute function public.check_subscription_write();
create trigger lessons_subscription  before insert on public.lessons         for each row execute function public.check_subscription_write();
create trigger reports_subscription  before insert on public.student_reports for each row execute function public.check_subscription_write();

-- ---------------------------------------------------------------------
-- 6. Parent consent record (a record of acceptance; not legal advice)
-- ---------------------------------------------------------------------
create table public.consents (
  user_id        uuid not null references public.profiles(id) on delete cascade,
  notice_version text not null,
  accepted_at    timestamptz not null default now(),
  primary key (user_id, notice_version)
);

-- ---------------------------------------------------------------------
-- 7. Row Level Security: drop the single-academy policies, recreate them academy-scoped
-- ---------------------------------------------------------------------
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

-- people
create policy profiles_read on public.profiles for select to authenticated using (
  id = (select auth.uid()) or public.admin_of_profile(id) or public.parent_sees_teacher(id)
);
create policy profiles_update on public.profiles for update to authenticated
  using      (id = (select auth.uid()) or public.admin_of_profile(id))
  with check ((id = (select auth.uid()) and role = public.current_user_role()) or (public.is_admin() and academy_id = public.my_academy()));
create policy contacts_read on public.user_contacts for select to authenticated using (
  id = (select auth.uid()) or public.admin_of_profile(id)
);

-- students, links, classes
create policy students_read on public.students for select to authenticated using (
  public.admin_of_student(id) or public.is_teacher_of(id) or public.is_parent_of(id)
);
create policy students_admin_write_insert on public.students for insert to authenticated with check (public.is_admin() and academy_id = public.my_academy());
create policy students_admin_write_update on public.students for update to authenticated using (public.admin_of_student(id)) with check (public.is_admin() and academy_id = public.my_academy());
create policy students_admin_write_delete on public.students for delete to authenticated using (public.admin_of_student(id));

create policy parent_students_read on public.parent_students for select to authenticated using (
  public.admin_of_student(student_id) or parent_id = (select auth.uid())
);
create policy parent_students_admin_write_insert on public.parent_students for insert to authenticated with check (public.admin_of_student(student_id));
create policy parent_students_admin_write_update on public.parent_students for update to authenticated using (public.admin_of_student(student_id)) with check (public.admin_of_student(student_id));
create policy parent_students_admin_write_delete on public.parent_students for delete to authenticated using (public.admin_of_student(student_id));

create policy classes_read on public.classes for select to authenticated using (
  public.admin_of_class(id) or public.teaches_class(id) or public.parent_sees_class(id)
);
create policy classes_admin_write_insert on public.classes for insert to authenticated with check (public.is_admin() and academy_id = public.my_academy());
create policy classes_admin_write_update on public.classes for update to authenticated using (public.admin_of_class(id)) with check (public.is_admin() and academy_id = public.my_academy());
create policy classes_admin_write_delete on public.classes for delete to authenticated using (public.admin_of_class(id));

create policy class_students_read on public.class_students for select to authenticated using (
  public.admin_of_class(class_id) or public.teaches_class(class_id) or public.is_parent_of(student_id)
);
create policy class_students_admin_write_insert on public.class_students for insert to authenticated with check (public.admin_of_class(class_id) and public.admin_of_student(student_id));
create policy class_students_admin_write_update on public.class_students for update to authenticated using (public.admin_of_class(class_id)) with check (public.admin_of_class(class_id) and public.admin_of_student(student_id));
create policy class_students_admin_write_delete on public.class_students for delete to authenticated using (public.admin_of_class(class_id));

create policy class_sessions_read on public.class_sessions for select to authenticated using (
  public.admin_of_class(class_id) or public.teaches_class(class_id) or public.parent_sees_class(class_id)
);
create policy class_sessions_insert on public.class_sessions for insert to authenticated with check (public.admin_of_class(class_id));
create policy class_sessions_update on public.class_sessions for update to authenticated using (public.admin_of_class(class_id)) with check (public.admin_of_class(class_id));
create policy class_sessions_delete on public.class_sessions for delete to authenticated using (public.admin_of_class(class_id));

-- lessons and what hangs off them
create policy lessons_read on public.lessons for select to authenticated using (
  public.admin_of_student(student_id)
  or public.is_teacher_of(student_id)
  or (status = 'published' and public.is_parent_of(student_id))
);
create policy lessons_teacher_insert on public.lessons for insert to authenticated with check (
  public.admin_of_student(student_id) or (teacher_id = (select auth.uid()) and public.is_teacher_of(student_id))
);
create policy lessons_teacher_update on public.lessons for update to authenticated
  using      (public.admin_of_student(student_id) or (teacher_id = (select auth.uid()) and public.is_teacher_of(student_id)))
  with check (public.admin_of_student(student_id) or (teacher_id = (select auth.uid()) and public.is_teacher_of(student_id)));
create policy lessons_teacher_delete on public.lessons for delete to authenticated using (
  public.admin_of_student(student_id) or (teacher_id = (select auth.uid()) and status = 'draft' and public.is_teacher_of(student_id))
);

create policy lesson_revisions_write_insert on public.lesson_revisions for insert to authenticated with check (
  exists (select 1 from public.lessons l where l.id = lesson_id
          and (public.admin_of_student(l.student_id) or (l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id)))));
create policy lesson_revisions_write_update on public.lesson_revisions for update to authenticated
  using (exists (select 1 from public.lessons l where l.id = lesson_id
          and (public.admin_of_student(l.student_id) or (l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id)))))
  with check (exists (select 1 from public.lessons l where l.id = lesson_id
          and (public.admin_of_student(l.student_id) or (l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id)))));
create policy lesson_revisions_write_delete on public.lesson_revisions for delete to authenticated using (
  exists (select 1 from public.lessons l where l.id = lesson_id
          and (public.admin_of_student(l.student_id) or (l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id)))));

create policy lesson_internal_read on public.lesson_internal for select to authenticated using (
  exists (select 1 from public.lessons l where l.id = lesson_id and (public.admin_of_student(l.student_id) or public.is_teacher_of(l.student_id)))
);
create policy lesson_internal_insert on public.lesson_internal for insert to authenticated with check (
  exists (select 1 from public.lessons l where l.id = lesson_id
    and (public.admin_of_student(l.student_id) or (l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id))))
);
create policy lesson_internal_update on public.lesson_internal for update to authenticated
  using (exists (select 1 from public.lessons l where l.id = lesson_id
    and (public.admin_of_student(l.student_id) or (l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id)))))
  with check (exists (select 1 from public.lessons l where l.id = lesson_id
    and (public.admin_of_student(l.student_id) or (l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id)))));
create policy lesson_internal_delete on public.lesson_internal for delete to authenticated using (
  exists (select 1 from public.lessons l where l.id = lesson_id
    and (public.admin_of_student(l.student_id) or (l.teacher_id = (select auth.uid()) and public.is_teacher_of(l.student_id))))
);

-- revision, missions, achievements
create policy revision_logs_read on public.revision_logs for select to authenticated using (
  public.admin_of_student(student_id) or public.is_teacher_of(student_id) or public.is_parent_of(student_id)
);
create policy revision_logs_insert on public.revision_logs for insert to authenticated with check (
  public.admin_of_student(student_id)
  or (public.is_parent_of(student_id) and log_date between public.academy_today() - 2 and public.academy_today())
);
create policy revision_logs_delete on public.revision_logs for delete to authenticated using (
  (public.admin_of_student(student_id) or public.is_parent_of(student_id)) and log_date >= public.academy_today() - 1
);

create policy missions_read on public.weekly_missions for select to authenticated using (
  public.admin_of_student(student_id) or public.is_teacher_of(student_id) or public.is_parent_of(student_id)
);
create policy missions_teacher_write_insert on public.weekly_missions for insert to authenticated with check (public.admin_of_student(student_id) or public.is_teacher_of(student_id));
create policy missions_teacher_write_update on public.weekly_missions for update to authenticated using (public.admin_of_student(student_id) or public.is_teacher_of(student_id)) with check (public.admin_of_student(student_id) or public.is_teacher_of(student_id));
create policy missions_teacher_write_delete on public.weekly_missions for delete to authenticated using (public.admin_of_student(student_id) or public.is_teacher_of(student_id));

create policy checkins_insert on public.mission_checkins for insert to authenticated with check (
  (public.is_admin() or checkin_date between public.academy_today() - 2 and public.academy_today()) and
  exists (select 1 from public.weekly_missions m
          where m.id = mission_id and (public.admin_of_student(m.student_id) or public.is_parent_of(m.student_id)))
);
create policy checkins_delete on public.mission_checkins for delete to authenticated using (
  checkin_date >= public.academy_today() - 1 and
  exists (select 1 from public.weekly_missions m
          where m.id = mission_id and (public.admin_of_student(m.student_id) or public.is_parent_of(m.student_id)))
);

create policy student_achievements_read on public.student_achievements for select to authenticated using (
  public.admin_of_student(student_id) or public.is_teacher_of(student_id) or public.is_parent_of(student_id)
);

create policy home_revisions_read on public.home_revisions for select to authenticated using (
  public.admin_of_student(student_id) or public.is_teacher_of(student_id) or public.is_parent_of(student_id)
);
create policy home_revisions_insert on public.home_revisions for insert to authenticated with check (
  public.admin_of_student(student_id)
  or (public.is_parent_of(student_id) and revised_on between public.academy_today() - 2 and public.academy_today())
);
create policy home_revisions_delete on public.home_revisions for delete to authenticated using (
  (public.admin_of_student(student_id) or public.is_parent_of(student_id)) and revised_on >= public.academy_today() - 1
);

-- announcements: only members of THIS academy
create policy announcements_read on public.announcements for select to authenticated using (
  public.is_active_member() and academy_id = public.my_academy()
);
create policy announcements_admin_write_insert on public.announcements for insert to authenticated with check (public.is_admin() and academy_id = public.my_academy());
create policy announcements_admin_write_update on public.announcements for update to authenticated using (public.is_admin() and academy_id = public.my_academy()) with check (public.is_admin() and academy_id = public.my_academy());
create policy announcements_admin_write_delete on public.announcements for delete to authenticated using (public.is_admin() and academy_id = public.my_academy());

-- reports
create policy reports_read on public.student_reports for select to authenticated using (
  public.admin_of_student(student_id) or public.is_teacher_of(student_id) or (status = 'published' and public.is_parent_of(student_id))
);
create policy reports_insert on public.student_reports for insert to authenticated with check (
  public.admin_of_student(student_id) or public.is_teacher_of(student_id)
);
create policy reports_update on public.student_reports for update to authenticated
  using (public.admin_of_student(student_id) or public.is_teacher_of(student_id))
  with check (public.admin_of_student(student_id) or public.is_teacher_of(student_id));
create policy reports_delete on public.student_reports for delete to authenticated using (
  public.admin_of_student(student_id) or (public.is_teacher_of(student_id) and status = 'draft')
);

-- AI: per academy
create policy ai_settings_read on public.ai_settings for select to authenticated using (public.is_admin() and academy_id = public.my_academy());
create policy ai_settings_update on public.ai_settings for update to authenticated using (public.is_admin() and academy_id = public.my_academy()) with check (public.is_admin() and academy_id = public.my_academy());
create policy ai_usage_read on public.ai_usage for select to authenticated using (public.is_admin() and academy_id = public.my_academy());

-- new tables
alter table public.plans           enable row level security;
alter table public.academies       enable row level security;
alter table public.platform_admins enable row level security;
alter table public.consents        enable row level security;
create policy plans_read on public.plans for select to authenticated using (public.is_active_member() or public.is_platform_admin());
create policy academies_read on public.academies for select to authenticated using (id = public.my_academy() or public.is_platform_admin());
create policy academies_update on public.academies for update to authenticated using (public.is_admin() and id = public.my_academy()) with check (public.is_admin() and id = public.my_academy());
create policy consents_read on public.consents for select to authenticated using (user_id = (select auth.uid()) or public.admin_of_profile(user_id));
create policy consents_insert on public.consents for insert to authenticated with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 8. Functions that already existed, now academy-aware
-- ---------------------------------------------------------------------
create or replace function public.admin_set_student_class(p_student uuid, p_class uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.admin_of_student(p_student) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_class is null then
    delete from public.class_students where student_id = p_student;
  else
    if not public.admin_of_class(p_class) then raise exception 'Class not found'; end if;
    insert into public.class_students (class_id, student_id) values (p_class, p_student)
    on conflict (student_id) do update set class_id = excluded.class_id;
  end if;
end $$;

create or replace function public.set_student_avatar(p_student uuid, p_avatar text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_parent_of(p_student) or public.admin_of_student(p_student)) then
    raise exception 'Not allowed';
  end if;
  update public.students set avatar = p_avatar where id = p_student;
end $$;

create or replace function public.admin_delete_sample_data() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  delete from public.students      where is_sample and academy_id = public.my_academy();
  delete from public.classes       where is_sample and academy_id = public.my_academy();
  delete from public.announcements where is_sample and academy_id = public.my_academy();
end $$;

create or replace function public.ai_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.is_admin() or exists (select 1 from public.profiles where id = auth.uid() and role = 'teacher' and not blocked and academy_id is not null)
    then (select jsonb_build_object('enabled', s.enabled, 'cap', s.monthly_cap,
            'used', (select count(*) from public.ai_usage u where u.academy_id = s.academy_id
                       and date_trunc('month', u.created_at at time zone 'Africa/Cairo') = date_trunc('month', now() at time zone 'Africa/Cairo')))
          from public.ai_settings s where s.academy_id = public.my_academy())
    else null end
$$;

create or replace function public.ai_reserve_call(p_student uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare s public.ai_settings; a uuid; used int; today_n int; rid uuid;
begin
  if not (public.admin_of_student(p_student) or public.is_teacher_of(p_student)) then raise exception 'Not allowed to draft a report for this student' using errcode = '42501'; end if;
  select academy_id into a from public.students where id = p_student;
  select * into s from public.ai_settings where academy_id = a;
  if s.academy_id is null or not s.enabled then raise exception 'AI drafting is turned off'; end if;
  perform pg_advisory_xact_lock(7002);
  select count(*) into used from public.ai_usage where academy_id = a and date_trunc('month', created_at at time zone 'Africa/Cairo') = date_trunc('month', now() at time zone 'Africa/Cairo');
  if used >= s.monthly_cap then raise exception 'The monthly AI limit has been reached'; end if;
  select count(*) into today_n from public.ai_usage where student_id = p_student and created_at > now() - interval '1 day';
  if today_n >= 5 then raise exception 'Too many AI drafts for this student today'; end if;
  insert into public.ai_usage (user_id, student_id, academy_id) values (auth.uid(), p_student, a) returning id into rid;
  return rid;
end $$;

-- ---------------------------------------------------------------------
-- 9. Academy and platform functions
-- ---------------------------------------------------------------------
-- The join code is shown only to the academy's own administrators (it is not in the readable columns).
create function public.academy_join_code() returns text
language sql stable security definer set search_path = public as $$
  select case when public.is_admin() then (select join_code from public.academies where id = public.my_academy()) end
$$;

create function public.admin_regenerate_join_code() returns text
language plpgsql security definer set search_path = public as $$
declare c text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
begin
  if not public.is_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.academies set join_code = c where id = public.my_academy();
  return c;
end $$;

-- Plan, status and usage of my own academy (what the administrator sees).
create function public.academy_overview() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.is_active_member() then (
    select jsonb_build_object(
      'id', a.id, 'name', a.name, 'plan', a.plan_code, 'plan_name_ar', p.name_ar, 'plan_name_en', p.name_en,
      'status', a.status, 'state', public.academy_state(a.id),
      'trial_ends_at', a.trial_ends_at, 'current_period_end', a.current_period_end,
      'student_limit', public.academy_student_limit(a.id),
      'students_active', (select count(*) from public.students s where s.academy_id = a.id and s.active),
      'teachers', (select count(*) from public.profiles x where x.academy_id = a.id and x.role = 'teacher' and not x.blocked),
      'parents',  (select count(*) from public.profiles x where x.academy_id = a.id and x.role = 'parent' and not x.blocked))
    from public.academies a join public.plans p on p.code = a.plan_code where a.id = public.my_academy())
  end
$$;

-- A signed-in person who has no academy yet (mistyped code) can join with the right one. Role stays 'pending'.
create function public.join_academy(p_code text) returns boolean
language plpgsql security definer set search_path = public as $$
declare a uuid; n int;
begin
  if auth.uid() is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  select id into a from public.academies where lower(join_code) = lower(btrim(coalesce(p_code, ''))) and status <> 'cancelled';
  if a is null then return false; end if;
  perform set_config('app.platform_op', '1', true);
  update public.profiles set academy_id = a where id = auth.uid() and academy_id is null and role = 'pending';
  get diagnostics n = row_count;
  perform set_config('app.platform_op', '', true);
  return n > 0;
end $$;

create function public.platform_academies() returns table (
  id uuid, name text, plan_code text, status text, state text, trial_ends_at date, current_period_end date,
  student_limit integer, students_active bigint, teachers bigint, parents bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
  return query
    select a.id, a.name, a.plan_code, a.status, public.academy_state(a.id), a.trial_ends_at, a.current_period_end,
           public.academy_student_limit(a.id),
           (select count(*) from public.students s where s.academy_id = a.id and s.active),
           (select count(*) from public.profiles x where x.academy_id = a.id and x.role = 'teacher' and not x.blocked),
           (select count(*) from public.profiles x where x.academy_id = a.id and x.role = 'parent' and not x.blocked),
           a.created_at
    from public.academies a order by a.created_at;
end $$;

create function public.platform_create_academy(p_name text, p_plan text default 'basic', p_trial_days integer default 30) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.academies;
begin
  if not public.is_platform_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into public.academies (name, plan_code, status, trial_ends_at)
  values (btrim(p_name), p_plan, 'trial', public.academy_today() + greatest(p_trial_days, 0)) returning * into a;
  return jsonb_build_object('id', a.id, 'join_code', a.join_code);
end $$;

create function public.platform_set_subscription(p_academy uuid, p_plan text, p_status text, p_trial_ends date, p_period_end date, p_limit_override integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.academies set plan_code = p_plan, status = p_status, trial_ends_at = p_trial_ends,
         current_period_end = p_period_end, student_limit_override = p_limit_override where id = p_academy;
  if not found then raise exception 'Academy not found'; end if;
end $$;

-- Attach an account that has no academy yet (found by email) to an academy with a role. Never moves someone out of another academy.
create function public.platform_assign_user(p_email text, p_academy uuid, p_role user_role) returns void
language plpgsql security definer set search_path = public as $$
declare u uuid; cur uuid;
begin
  if not public.is_platform_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
  select id into u from public.user_contacts where lower(email) = lower(btrim(p_email));
  if u is null then raise exception 'No account with that email'; end if;
  select academy_id into cur from public.profiles where id = u;
  if cur is not null and cur <> p_academy then raise exception 'This account already belongs to another academy'; end if;
  perform set_config('app.platform_op', '1', true);
  update public.profiles set academy_id = p_academy, role = p_role, blocked = false where id = u;
  perform set_config('app.platform_op', '', true);
end $$;

-- Parent consent: a person can record only their own acceptance.
create function public.accept_notice(p_version text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into public.consents (user_id, notice_version) values (auth.uid(), p_version) on conflict do nothing;
end $$;

-- ---------------------------------------------------------------------
-- 10. Permissions
-- ---------------------------------------------------------------------
revoke all on public.plans, public.academies, public.platform_admins, public.consents from anon;
revoke all on public.platform_admins from authenticated;
grant select on public.plans to authenticated;
revoke all on public.academies from authenticated;
-- the join code is deliberately NOT selectable; administrators read it through academy_join_code()
grant select (id, name, plan_code, status, trial_ends_at, current_period_end, student_limit_override, created_at) on public.academies to authenticated;
grant update (name) on public.academies to authenticated;
grant select, insert on public.consents to authenticated;

revoke all on function
  public.my_academy(), public.admin_of_student(uuid), public.admin_of_class(uuid), public.admin_of_profile(uuid), public.is_platform_admin(),
  public.academy_state(uuid), public.academy_student_limit(uuid), public.academy_join_code(), public.admin_regenerate_join_code(),
  public.academy_overview(), public.join_academy(text), public.platform_academies(), public.platform_create_academy(text, text, integer),
  public.platform_set_subscription(uuid, text, text, date, date, integer), public.platform_assign_user(text, uuid, user_role), public.accept_notice(text)
  from public, anon;
revoke all on function public.academy_state(uuid), public.academy_student_limit(uuid) from authenticated;
revoke all on function public.check_class_student(), public.lock_academy_id(), public.check_subscription_write() from public, anon, authenticated;
grant execute on function
  public.my_academy(), public.admin_of_student(uuid), public.admin_of_class(uuid), public.admin_of_profile(uuid), public.is_platform_admin(),
  public.academy_join_code(), public.admin_regenerate_join_code(), public.academy_overview(), public.join_academy(text),
  public.platform_academies(), public.platform_create_academy(text, text, integer),
  public.platform_set_subscription(uuid, text, text, date, date, integer), public.platform_assign_user(text, uuid, user_role), public.accept_notice(text)
  to authenticated;

-- new records default to the signed-in person's academy (a different value is refused by the policies)
alter table public.students      alter column academy_id set default public.my_academy();
alter table public.classes       alter column academy_id set default public.my_academy();
alter table public.announcements alter column academy_id set default public.my_academy();

comment on table public.academies is 'One row per Quran academy (tenant). join_code is readable only through academy_join_code().';
comment on table public.platform_admins is 'Platform owners. No policy and no grant: read only inside the platform_* functions.';
create index if not exists ai_usage_student          on public.ai_usage (student_id, created_at);
create index if not exists ai_usage_user             on public.ai_usage (user_id);
create index if not exists student_reports_created   on public.student_reports (created_by);
create index if not exists student_reports_approved  on public.student_reports (approved_by);
create index if not exists home_revisions_surah      on public.home_revisions (surah);
create index if not exists academies_plan            on public.academies (plan_code);
