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
   where student_id = p_student and status = 'published' and attendance in ('present','late');

  if attended >= 1 then
    insert into public.student_achievements (student_id, code) values (p_student, 'first_lesson') on conflict do nothing;
  end if;
  if attended >= 5 then
    insert into public.student_achievements (student_id, code) values (p_student, 'five_lessons') on conflict do nothing;
  end if;

  if exists (
    select 1 from public.surahs s
    where (select count(distinct v) from public.lessons l, generate_series(l.new_from, l.new_to) v
           where l.student_id = p_student and l.status = 'published' and l.new_surah = s.number) = s.verses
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
                where l.student_id = p_student and l.status = 'published' and l.attendance in ('present','late'))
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
   where l.student_id = p_student and l.status = 'published' and l.attendance in ('present','late') and lr.result = 'solid';
  if solid_n >= 5 and solid_surahs >= 3 then
    insert into public.student_achievements (student_id, code) values (p_student, 'solid_revision') on conflict do nothing;
  end if;

  -- milestones: completed surahs
  select count(*) into done_surahs from public.surahs s
   where (select count(distinct v) from public.lessons l, generate_series(l.new_from, l.new_to) v
          where l.student_id = p_student and l.status = 'published' and l.attendance in ('present','late') and l.new_surah = s.number) = s.verses;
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
