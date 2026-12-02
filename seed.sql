-- =====================================================================
-- OPTIONAL sample data. All of it is FICTIONAL and flagged is_sample = true.
-- The website shows a "Sample" label on these records, and the admin screen
-- has a button that deletes every one of them at once.
--
-- How to use (after schema.sql, and after you have created a teacher account and a
-- parent account through the website and approved them as admin):
--   select public.seed_sample_data('teacher@example.com', 'parent@example.com');
-- Use the real sign-up emails of your two test accounts.
--
-- It creates one class, three fictional children and about six weeks of lessons.
--   Yusuf (sample)  linked to your test parent, taught by your test teacher
--   Maryam (sample) linked to your test parent, one lesson is still a DRAFT
--   Ahmad (sample)  NOT linked to your test parent. Use him to check that the parent cannot see him.
-- =====================================================================

create or replace function public.seed_sample_data(teacher_email text, parent_email text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  t uuid; p uuid; c uuid; acad uuid;
  y uuid; m uuid; a uuid;
  rec record;
  dates date[];
  lid uuid;
  k int; nl int;
  week_start date;
  s_plan  int[] := array[114,113,112,111,110,null,109,108,107,106,105,104,104]::int[];
  f_plan  int[] := array[1,1,1,1,1,null,1,1,1,1,1,1,4]::int[];
  to_plan int[] := array[6,5,4,5,3,null,6,3,7,4,5,3,5]::int[];
  m1 uuid; m2 uuid; m3 uuid;
begin
  select id into t from public.user_contacts where lower(email) = lower(teacher_email);
  select id into p from public.user_contacts where lower(email) = lower(parent_email);
  if t is null or p is null then
    raise exception 'Could not find both accounts. Sign up both emails on the website first.';
  end if;
  if (select role from public.profiles where id = t) <> 'teacher' then
    raise exception 'The first email must belong to an approved teacher account.';
  end if;
  if (select role from public.profiles where id = p) <> 'parent' then
    raise exception 'The second email must belong to an approved parent account.';
  end if;

  select academy_id into acad from public.profiles where id = t;   -- sample data belongs to the teacher's academy
  if (select academy_id from public.profiles where id = p) is distinct from acad then
    raise exception 'The teacher and the parent must belong to the same academy.';
  end if;

  insert into public.classes (name, schedule, level, teacher_id, is_sample, academy_id)
  values ('حلقة تجريبية (عينة)', 'الثلاثاء والخميس', 'beginner', t, true, acad) returning id into c;

  insert into public.students (full_name, birth_date, level, avatar, is_sample, academy_id)
  values ('يوسف (عينة)', current_date - interval '9 years', 'beginner', 'moon', true, acad) returning id into y;
  insert into public.students (full_name, birth_date, level, avatar, is_sample, academy_id)
  values ('مريم (عينة)', current_date - interval '7 years', 'beginner', 'leaf', true, acad) returning id into m;
  insert into public.students (full_name, birth_date, level, avatar, is_sample, academy_id)
  values ('أحمد (عينة)', current_date - interval '10 years', 'intermediate', 'book', true, acad) returning id into a;

  insert into public.class_students (class_id, student_id) values (c, y), (c, m), (c, a);
  insert into public.parent_students (parent_id, student_id, relationship) values (p, y, 'parent'), (p, m, 'parent');

  for rec in select * from (values (y, 13, false), (m, 4, true), (a, 3, false)) as v(sid, n, has_draft) loop
    nl := rec.n;
    select array_agg(d order by d) into dates from (
      select d::date as d from generate_series(current_date - 70, current_date, interval '1 day') d
      where extract(dow from d) in (2, 4) order by d desc limit nl
    ) x;

    for k in 1..nl loop
      if rec.sid = y and k = 6 then
        insert into public.lessons (student_id, class_id, teacher_id, lesson_date, attendance, status, is_sample, parent_note)
        values (rec.sid, c, t, dates[k], 'excused', 'published', true, 'غياب بعذر.');
      else
        insert into public.lessons (
          student_id, class_id, teacher_id, lesson_date, attendance,
          new_surah, new_from, new_to, recitation, tajweed, participation,
          focus_areas, strengths, difficulties, home_practice, parent_note, status, is_sample)
        values (
          rec.sid, c, t, dates[k], 'present',
          s_plan[k], f_plan[k], to_plan[k],
          case when k < 4 then 2 else 3 end, 2, 3,
          case when k = nl then array['madd','joining'] else '{}' end,
          case when k = nl then 'ثقة في القراءة، ويساعد زملاءه الأصغر.' else null end,
          case when k = nl then 'اختصار المدّ في نهاية بعض الآيات.' else null end,
          case when k = nl then 'قراءة آخر ما حُفظ مرتين يوميًا لمدة 5 إلى 10 دقائق، والاستماع إلى نهايات الآيات مع أحد الوالدين.' else null end,
          case when k = nl then 'قرأ الآيات بثقة هذا الأسبوع. تدرّبنا ببطء على إتمام المدّ في نهاية الآيات.' else null end,
          case when rec.has_draft and k = nl then 'draft'::lesson_status else 'published'::lesson_status end,
          true)
        returning id into lid;

        -- revision of the two previous surahs, with a visible improvement over time
        if rec.sid = y and k >= 3 then
          if s_plan[k-1] is not null then
            insert into public.lesson_revisions (lesson_id, surah, result)
            values (lid, s_plan[k-1], case when k < 7 then 'some_help' else 'solid' end::revision_result)
            on conflict do nothing;
          end if;
          if s_plan[k-2] is not null and s_plan[k-2] <> coalesce(s_plan[k-1], -1) then
            insert into public.lesson_revisions (lesson_id, surah, result)
            values (lid, s_plan[k-2], case when k < 5 then 'needs_work' when k < 9 then 'some_help' else 'solid' end::revision_result)
            on conflict do nothing;
          end if;
        end if;
      end if;
    end loop;
  end loop;

  -- Yusuf revised at home for the last 12 days
  insert into public.revision_logs (student_id, log_date, logged_by)
  select y, (public.academy_today() - g)::date, p from generate_series(0, 11) g;

  -- this week's missions (week starts Saturday)
  week_start := public.academy_today() - ((extract(dow from public.academy_today())::int + 1) % 7);
  insert into public.weekly_missions (student_id, title, target, stars, week_start, created_by)
  values (y, 'تلاوة أمام أحد أفراد الأسرة', 1, 10, week_start, t) returning id into m1;
  insert into public.weekly_missions (student_id, title, target, stars, week_start, created_by)
  values (y, 'مراجعة سورة الإخلاص ثلاث مرات', 3, 15, week_start, t) returning id into m2;
  insert into public.weekly_missions (student_id, title, target, stars, week_start, created_by)
  values (y, 'سورة الهمزة (الآيات 1 إلى 5) كل يوم', 7, 25, week_start, t) returning id into m3;
  insert into public.mission_checkins select m1, week_start;
  insert into public.mission_checkins select m2, d::date from generate_series(week_start, least(week_start + 1, public.academy_today()), interval '1 day') d;
  insert into public.mission_checkins select m3, d::date from generate_series(week_start, least(week_start + 3, public.academy_today()), interval '1 day') d;

  insert into public.announcements (title, body, is_sample, academy_id)
  values ('إعلان تجريبي', 'هذا إعلان تجريبي يظهر لأولياء الأمور والمعلمين. يمكنك حذف كل البيانات التجريبية من لوحة الإدارة.', true, acad);

  return 'Sample data created: 3 fictional students. Parent is linked to Yusuf and Maryam only.';
end $$;

-- Never callable from the website: only from the SQL Editor.
revoke execute on function public.seed_sample_data(text, text) from public, anon, authenticated;
