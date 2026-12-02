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
