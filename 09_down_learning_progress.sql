-- Rolls back 09. Home-revision ticks and the new badges earned since 09 would be lost: export them first if needed.
drop trigger mission_checkins_award on public.mission_checkins;
drop function public.trg_award_mission();
delete from public.student_achievements where code in ('consistent_4w','revision_5_of_7','solid_revision','three_surahs','ten_surahs','missions_3');
delete from public.achievements where code in ('consistent_4w','revision_5_of_7','solid_revision','three_surahs','ten_surahs','missions_3');
create or replace function public.award_achievements(p_student uuid) returns void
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
drop table public.home_revisions;
drop function public.check_home_revision();
drop function public.home_revision_day();
