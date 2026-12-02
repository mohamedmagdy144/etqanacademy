-- Migration 10: achievements ignore future-dated lessons and are re-checked after revision results and home revision ticks.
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
