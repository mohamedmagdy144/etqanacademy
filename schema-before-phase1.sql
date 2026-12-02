-- =====================================================================
-- Quran Academy platform: Phase 1 database schema, permissions, helpers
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
  primary key (class_id, student_id)
);
create index class_students_student on public.class_students (student_id);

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
  mistakes       text,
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
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false)
$$;

create function public.is_parent_of(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.parent_students ps
                 where ps.parent_id = auth.uid() and ps.student_id = sid)
$$;

-- A teacher "has" a student when the student is in a class that teacher teaches.
create function public.is_teacher_of(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_students cs
                 join public.classes c on c.id = cs.class_id
                 where cs.student_id = sid and c.teacher_id = auth.uid())
$$;

create function public.teaches_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes c where c.id = cid and c.teacher_id = auth.uid())
$$;

create function public.parent_sees_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_students cs
                 join public.parent_students ps on ps.student_id = cs.student_id
                 where cs.class_id = cid and ps.parent_id = auth.uid())
$$;

create function public.parent_sees_teacher(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes c
                 join public.class_students cs on cs.class_id = c.id
                 join public.parent_students ps on ps.student_id = cs.student_id
                 where c.teacher_id = tid and ps.parent_id = auth.uid())
$$;

create function public.is_active_member() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('parent','teacher','admin') from public.profiles where id = auth.uid()), false)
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
  if new.teacher_id is not null
     and (select role from public.profiles where id = new.teacher_id) <> 'teacher' then
    raise exception 'The class teacher must have the teacher role';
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
  public.is_admin() or teacher_id = (select auth.uid()) or public.parent_sees_class(id)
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
  public.is_admin() or (teacher_id = (select auth.uid()) and status = 'draft')
);

create policy lesson_revisions_read on public.lesson_revisions for select to authenticated using (
  exists (select 1 from public.lessons l where l.id = lesson_id)      -- inherits lesson visibility
);
create policy lesson_revisions_write_insert on public.lesson_revisions for insert to authenticated with check (exists (select 1 from public.lessons l where l.id = lesson_id and (public.is_admin() or l.teacher_id = (select auth.uid()))));
create policy lesson_revisions_write_update on public.lesson_revisions for update to authenticated using (exists (select 1 from public.lessons l where l.id = lesson_id and (public.is_admin() or l.teacher_id = (select auth.uid())))) with check (exists (select 1 from public.lessons l where l.id = lesson_id and (public.is_admin() or l.teacher_id = (select auth.uid()))));
create policy lesson_revisions_write_delete on public.lesson_revisions for delete to authenticated using (exists (select 1 from public.lessons l where l.id = lesson_id and (public.is_admin() or l.teacher_id = (select auth.uid()))));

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
  public.is_active_member(), public.academy_today(), public.set_student_avatar(uuid, text), public.admin_delete_sample_data()
  to authenticated;

-- user_contacts is written only by the sign-up trigger, never from the website.
revoke insert, update, delete on public.user_contacts from authenticated;
revoke insert, update, delete on public.student_achievements from authenticated;
revoke insert, delete on public.profiles from authenticated;
