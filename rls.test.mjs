// Runs supabase/schema.sql and seed.sql inside a REAL Postgres engine (PGlite, in memory)
// and checks who can see and change what. No Supabase account needed.
// Run:  npm run test:db
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
let passed = 0, failed = 0;

function ok(cond, name) {
  if (cond) { passed++; console.log('  ok   ' + name); }
  else { failed++; console.log('  FAIL ' + name); }
}
async function throws(fn, name) {
  try { await fn(); failed++; console.log('  FAIL ' + name + ' (it was allowed)'); }
  catch (e) { passed++; console.log('  ok   ' + name + '  [refused: ' + String(e.message).split('\n')[0].slice(0, 70) + ']'); }
}
async function as(uid, fn) {
  await db.exec('reset role');
  await db.exec(uid ? `set role authenticated; select set_config('request.jwt.claim.sub','${uid}',false);` : `set role anon;`);
  try { return await fn(); } finally { await db.exec("reset role; select set_config('request.jwt.claim.sub','',false);"); }
}
const q = async (sql, params) => (await db.query(sql, params)).rows;
const count = async (sql, params) => Number((await q(sql, params))[0].n);

// ---- minimal stand-in for Supabase's own "auth" parts -------------------
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  grant usage on schema public to anon, authenticated;
`);
await db.exec(readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../supabase/seed.sql', import.meta.url), 'utf8'));

const CODE_A = (await q(`select join_code from academies order by created_at limit 1`))[0].join_code;
async function signUp(email, name, code = CODE_A) {
  const r = await q(`insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id`,
    [email, JSON.stringify({ full_name: name, join_code: code })]);
  return r[0].id;
}
const admin = await signUp('admin@x.test', 'Admin');
const teacher = await signUp('teacher@x.test', 'Teacher One');
const teacher2 = await signUp('teacher2@x.test', 'Teacher Two');
const parent = await signUp('parent@x.test', 'Parent One');
const parent2 = await signUp('parent2@x.test', 'Parent Two');
const pending = await signUp('pending@x.test', 'Newcomer');

console.log('\nSign-up');
ok((await q(`select role from profiles where id=$1`, [pending]))[0].role === 'pending', 'new sign-ups start as pending');
for (const [id, role] of [[admin, 'admin'], [teacher, 'teacher'], [teacher2, 'teacher'], [parent, 'parent'], [parent2, 'parent']])
  await db.query(`update profiles set role=$2 where id=$1`, [id, role]);

console.log('\nSample data');
ok(/Sample data created/.test((await q(`select public.seed_sample_data('teacher@x.test','parent@x.test') as r`))[0].r), 'seed function runs');
const yusuf = (await q(`select id from students where full_name like 'يوسف%'`))[0].id;
const ahmad = (await q(`select id from students where full_name like 'أحمد%'`))[0].id;
const maryam = (await q(`select id from students where full_name like 'مريم%'`))[0].id;
ok((await count(`select count(*) n from students where is_sample`)) === 3, 'three students flagged as sample');
const ach = (await q(`select code from student_achievements where student_id=$1 order by code`, [yusuf])).map(r => r.code);
ok(['first_lesson', 'first_surah', 'five_lessons', 'streak_7'].every((c) => ach.includes(c)), 'achievements were awarded by the database: ' + ach.join(','));

const before = {
  lessons: await count(`select count(*) n from lessons`),
  logs: await count(`select count(*) n from revision_logs`),
  ticks: await count(`select count(*) n from mission_checkins`),
  verses: await count(`select count(distinct (l.new_surah, v)) n from lessons l, generate_series(l.new_from, l.new_to) v where l.student_id='${yusuf}' and l.status='published'`),
};
console.log('\nParent');
await as(parent, async () => {
  ok((await count(`select count(*) n from students`)) === 2, 'sees only her 2 linked children');
  ok((await count(`select count(*) n from students where id=$1`, [ahmad])) === 0, 'cannot see an unlinked child');
  ok((await count(`select count(*) n from lessons where student_id=$1`, [yusuf])) === 13, 'sees all 13 published lessons of Yusuf');
  ok((await count(`select count(*) n from lessons where student_id=$1`, [maryam])) === 3, "Maryam's DRAFT lesson is hidden from the parent");
  ok((await count(`select count(*) n from lessons where student_id=$1`, [ahmad])) === 0, "cannot see another child's lessons");
  ok((await count(`select count(*) n from lesson_revisions`)) > 0, 'sees revision results of her children');
  ok((await count(`select count(*) n from profiles`)) === 2, "sees only herself and her child's teacher in profiles");
  ok((await count(`select count(*) n from user_contacts`)) === 1, 'sees only her own email row');
  ok((await count(`select count(*) n from announcements`)) === 1, 'sees announcements');
  await throws(() => db.query(`update profiles set role='admin' where id=$1`, [parent]), 'cannot promote herself to admin');
  await throws(() => db.query(`insert into lessons (student_id, teacher_id, lesson_date, attendance) values ($1,$2,current_date,'present')`, [yusuf, parent]), 'cannot create lessons');
  await throws(() => db.query(`insert into student_achievements (student_id, code) values ($1,'first_lesson')`, [ahmad]), 'cannot hand out achievements');
  await throws(() => db.query(`insert into students (full_name) values ('Intruder')`), 'cannot create students');
  await throws(() => db.query(`insert into revision_logs (student_id, log_date) values ($1, current_date)`, [ahmad]), "cannot log revision for someone else's child");
  await db.query(`update lessons set parent_note='hacked' where student_id=$1`, [yusuf]);
  ok((await count(`select count(*) n from lessons where parent_note='hacked'`)) === 0, 'update of lessons silently changes nothing');
  await db.query(`insert into revision_logs (student_id, log_date) values ($1, academy_today())`, [maryam]);
  ok((await count(`select count(*) n from revision_logs where student_id=$1`, [maryam])) === 1, "can log today's home revision for her own child");
  await throws(() => db.query(`insert into revision_logs (student_id, log_date) values ($1, academy_today() + 1)`, [maryam]), 'cannot log revision for TOMORROW (future activity)');
  await throws(() => db.query(`insert into revision_logs (student_id, log_date) values ($1, academy_today() + 30)`, [yusuf]), 'cannot log revision for 30 days ahead');
  await throws(() => db.query(`insert into revision_logs (student_id, log_date) values ($1, academy_today() - 10)`, [maryam]), 'cannot back-fill revision more than 2 days in the past');
  const m = (await q(`select id from weekly_missions where student_id=$1 limit 1`, [yusuf]))[0].id;
  await db.query(`insert into mission_checkins (mission_id, checkin_date) values ($1, academy_today()) on conflict do nothing`, [m]);
  ok(true, 'can tick a mission for her own child (today)');
  await throws(() => db.query(`insert into mission_checkins (mission_id, checkin_date) values ($1, academy_today() + 1)`, [m]), 'cannot tick a mission for a future day');
  await throws(() => db.query(`insert into mission_checkins (mission_id, checkin_date) values ($1, academy_today() - 2 - 7)`, [m]), 'cannot tick a mission outside its week / far in the past');
  await db.query(`select set_student_avatar($1, 'lantern')`, [yusuf]);
  ok((await q(`select avatar from students where id=$1`, [yusuf]))[0].avatar === 'lantern', 'can change her child avatar');
  await throws(() => db.query(`select set_student_avatar($1, 'lantern')`, [ahmad]), "cannot change another child's avatar");
  await throws(() => db.query(`select seed_sample_data('a','b')`), 'cannot call the seed function');
  await throws(() => db.query(`select admin_delete_sample_data()`), 'cannot wipe sample data');
});

console.log('\nOther parent (no children linked)');
await as(parent2, async () => {
  ok((await count(`select count(*) n from students`)) === 0, 'sees no students');
  ok((await count(`select count(*) n from lessons`)) === 0, 'sees no lessons');
  ok((await count(`select count(*) n from profiles`)) === 1, 'sees only herself');
});

console.log('\nTeacher');
await as(teacher, async () => {
  ok((await count(`select count(*) n from students`)) === 3, 'sees the 3 students in her class');
  ok((await count(`select count(*) n from lessons where status='draft'`)) === 1, 'sees her own draft lesson');
  await db.query(`insert into lessons (student_id, teacher_id, lesson_date, attendance, new_surah, new_from, new_to, status)
                  values ($1,$2,academy_today() - 100,'present',104,6,9,'published')`, [yusuf, teacher]);
  ok(true, 'can record a lesson for her student');
  await throws(() => db.query(`insert into lessons (student_id, teacher_id, lesson_date, attendance, new_surah, new_from, new_to, status)
                  values ($1,$2,academy_today() + 1,'present',104,6,9,'published')`, [yusuf, teacher]), 'cannot publish a lesson dated TOMORROW');
  await throws(() => db.query(`insert into lessons (student_id, teacher_id, lesson_date, attendance, status)
                  values ($1,$2,academy_today() + 30,'present','published')`, [yusuf, teacher]), 'cannot publish a lesson dated 30 days ahead');
  await throws(() => db.query(`update lessons set lesson_date = academy_today() + 5 where student_id=$1 and status='published'`, [yusuf]), 'cannot move an existing lesson into the future');
  await throws(() => db.query(`insert into lessons (student_id, teacher_id, lesson_date, attendance, new_surah, new_from, new_to)
                  values ($1,$2,academy_today() - 101,'present',104,6,12)`, [yusuf, teacher]), 'database rejects verse 12 of a 9-verse surah');
  await throws(() => db.query(`insert into lessons (student_id, teacher_id, lesson_date, attendance) values ($1,$2,academy_today() - 102,'present')`, [yusuf, teacher2]), 'cannot record a lesson under another teacher');
  await throws(() => db.query(`insert into students (full_name) values ('Intruder')`), 'cannot create students');
  await throws(() => db.query(`update profiles set role='admin' where id=$1`, [teacher]), 'cannot promote herself');
  await db.query(`insert into weekly_missions (student_id, title, week_start) values ($1,'Test mission',current_date)`, [yusuf]);
  ok(true, 'can assign a mission to her student');
  ok((await count(`select count(*) n from user_contacts`)) === 1, "cannot read other people's emails");
});

console.log('\nOther teacher (no classes)');
await as(teacher2, async () => {
  ok((await count(`select count(*) n from students`)) === 0, 'sees no students');
  ok((await count(`select count(*) n from lessons`)) === 0, 'sees no lessons');
  await throws(() => db.query(`insert into lessons (student_id, teacher_id, lesson_date, attendance) values ($1,$2,academy_today() - 103,'present')`, [yusuf, teacher2]), "cannot write to another teacher's student");
  await throws(() => db.query(`insert into weekly_missions (student_id, title, week_start) values ($1,'x',current_date)`, [yusuf]), "cannot add missions to another teacher's student");
});

console.log('\nProgress cannot be inflated by future-dated or forged activity');
{
  const after = {
    lessons: await count(`select count(*) n from lessons`),
    logs: await count(`select count(*) n from revision_logs`),
    ticks: await count(`select count(*) n from mission_checkins`),
    verses: await count(`select count(distinct (l.new_surah, v)) n from lessons l, generate_series(l.new_from, l.new_to) v where l.student_id='${yusuf}' and l.status='published'`),
  };
  ok(after.lessons === before.lessons + 1, 'exactly one lesson was added (the legitimate past-dated one); every future-dated attempt left no trace');
  ok(after.logs === before.logs + 1, 'exactly one revision day was added (the legitimate one for today)');
  ok(after.ticks >= before.ticks && after.ticks <= before.ticks + 1, 'at most one mission tick was added (today); no future or out-of-week ticks');
  ok(after.verses === before.verses + 4, 'Yusuf memorized-verse total rose by exactly the 4 verses (6 to 9) legitimately recorded');
  ok((await count(`select count(*) n from lessons where lesson_date > academy_today()`)) === 0, 'no lesson in the database is dated in the future');
  ok((await count(`select count(*) n from revision_logs where log_date > academy_today()`)) === 0, 'no revision day is dated in the future');
  ok((await count(`select count(*) n from mission_checkins where checkin_date > academy_today()`)) === 0, 'no mission tick is dated in the future');
}


console.log('\nPhase 1 hardening: the three audit gaps and the new rules');
{
  // fresh fictional actors, independent of the sample data above
  const T = await signUp('t-demote@x.test', 'Demoted Teacher');
  const P = await signUp('p-demote@x.test', 'Demoted Parent');
  const A2 = await signUp('admin2@x.test', 'Second Admin');
  await db.query(`update profiles set role='teacher' where id=$1`, [T]);
  await db.query(`update profiles set role='parent' where id=$1`, [P]);
  await db.query(`update profiles set role='admin' where id=$1`, [A2]);
  const [c1] = await q(`insert into classes (name, teacher_id, is_sample, academy_id) values ('H class A', $1, true, (select id from public.academies order by created_at limit 1)) returning id`, [T]);
  const [c2] = await q(`insert into classes (name, is_sample, academy_id) values ('H class B', true, (select id from public.academies order by created_at limit 1)) returning id`);
  const [st] = await q(`insert into students (full_name, birth_date, is_sample, academy_id) values ('Hardening Student', '2016-05-05', true, (select id from public.academies order by created_at limit 1)) returning id`);
  await db.query(`insert into class_students values ($1,$2)`, [c1.id, st.id]);
  await db.query(`insert into parent_students (parent_id, student_id) values ($1,$2)`, [P, st.id]);
  const [pub] = await q(`insert into lessons (student_id,class_id,teacher_id,lesson_date,attendance,status,strengths,parent_note)
     values ($1,$2,$3,academy_today()-1,'present','published','Good focus','Well done') returning id`, [st.id, c1.id, T]);
  const [drf] = await q(`insert into lessons (student_id,class_id,teacher_id,lesson_date,attendance,status,parent_note)
     values ($1,$2,$3,academy_today()-2,'present','draft','DRAFT') returning id`, [st.id, c1.id, T]);

  // GAP 3: internal notes
  await as(T, async () => {
    await db.query(`insert into lesson_internal (lesson_id, mistakes, observations) values ($1,'MISTAKE-X','OBS-X')`, [pub.id]);
    ok((await count(`select count(*) n from lesson_internal`)) === 1, 'teacher can write and read internal notes of her own lesson');
  });
  await as(P, async () => {
    ok((await count(`select count(*) n from lessons where id=$1`, [pub.id])) === 1, 'parent sees the published lesson (parent-facing fields)');
    ok((await q(`select strengths, parent_note from lessons where id=$1`, [pub.id]))[0].strengths === 'Good focus', 'parent sees parent-facing strengths');
    ok((await count(`select count(*) n from lesson_internal`)) === 0, 'GAP 3 FIXED: parent cannot read internal teacher notes (0 rows)');
    await throws(() => db.query(`insert into lesson_internal (lesson_id, mistakes) values ($1,'x')`, [drf.id]), 'parent cannot write internal notes');
    await throws(() => db.query(`select mistakes from lessons limit 1`), 'the old private column no longer exists on lessons');
  });
  await as(teacher2, async () => {
    ok((await count(`select count(*) n from lesson_internal`)) === 0, "another teacher cannot read this class's internal notes");
  });
  await as(A2, async () => {
    ok((await count(`select count(*) n from lesson_internal`)) === 1, 'admin can read internal notes');
  });

  // GAP 1: demotion revokes access immediately
  await as(T, async () => {
    ok((await count(`select count(*) n from lessons where status='draft'`)) === 1, 'before demotion: teacher sees the draft');
  });
  await as(A2, async () => { await db.query(`update profiles set role='pending' where id=$1`, [T]); });
  ok((await q(`select teacher_id from classes where id=$1`, [c1.id]))[0].teacher_id === null, 'GAP 1: class assignment removed when a teacher is demoted');
  await as(T, async () => {
    ok((await count(`select count(*) n from lessons`)) === 0, 'GAP 1 FIXED: demoted teacher sees no lessons (drafts included)');
    ok((await count(`select count(*) n from students`)) === 0, 'GAP 1 FIXED: demoted teacher sees no students');
    ok((await count(`select count(*) n from lesson_internal`)) === 0, 'demoted teacher sees no internal notes');
    await throws(() => db.query(`insert into lessons (student_id,class_id,teacher_id,lesson_date,attendance) values ($1,$2,$3,academy_today()-9,'present')`, [st.id, c1.id, T]), 'GAP 1 FIXED: demoted teacher cannot write lessons');
  });
  // blocked (suspended) teacher keeps the role but loses access, and it is reversible
  await as(A2, async () => {
    await db.query(`update profiles set role='teacher' where id=$1`, [T]);
    await db.query(`update classes set teacher_id=$1 where id=$2`, [T, c1.id]);
  });
  await as(T, async () => { ok((await count(`select count(*) n from students`)) === 1, 're-approved teacher with a class sees her student again'); });
  await as(A2, async () => { await db.query(`update profiles set blocked=true where id=$1`, [T]); });
  await as(T, async () => {
    ok((await count(`select count(*) n from students`)) === 0, 'blocked teacher loses access at once');
    ok((await count(`select count(*) n from classes`)) === 0, 'blocked teacher cannot see her class');
    await throws(() => db.query(`update profiles set blocked=false where id=$1`, [T]), 'blocked user cannot unblock herself');
  });
  await as(A2, async () => { await db.query(`update profiles set blocked=false where id=$1`, [T]); });
  await as(T, async () => { ok((await count(`select count(*) n from students`)) === 1, 'unblocking restores access'); });
  await as(teacher, async () => { await db.query(`update profiles set blocked=true where id=$1`, [parent]); });
  ok((await q(`select blocked from profiles where id=$1`, [parent]))[0].blocked === false, 'a teacher cannot block anyone (the attempt changes nothing)');
  await as(P, async () => { await throws(() => db.query(`update profiles set role='admin' where id=$1`, [P]), 'a parent still cannot promote herself'); });

  // parent demotion removes links
  await as(A2, async () => { await db.query(`update profiles set role='teacher' where id=$1`, [P]); });
  ok((await count(`select count(*) n from parent_students where parent_id='${P}'`)) === 0, 'GAP 4: parent links are removed when a parent changes role');
  await db.query(`update profiles set role='parent' where id=$1`, [P]);
  await db.query(`insert into parent_students (parent_id, student_id) values ($1,$2)`, [P, st.id]);

  // GAP 2: last administrator
  await as(A2, async () => {
    await db.query(`update profiles set role='parent' where id=$1`, [A2]); // admin + the main admin remain, so this is allowed
  });
  ok((await q(`select role from profiles where id=$1`, [A2]))[0].role === 'parent', 'an admin may step down while another admin remains');
  await db.query(`update profiles set role='admin' where id=$1`, [A2]);
  await db.query(`update profiles set role='parent' where id=$1`, [admin]);
  await throws(() => db.query(`update profiles set role='parent' where id=$1`, [A2]), 'GAP 2 FIXED: the last administrator cannot be demoted');
  await throws(() => db.query(`update profiles set blocked=true where id=$1`, [A2]), 'GAP 2 FIXED: the last administrator cannot be blocked');
  await throws(() => db.query(`delete from profiles where id=$1`, [A2]), 'GAP 2 FIXED: the last administrator cannot be deleted');
  await as(A2, async () => { await throws(() => db.query(`update profiles set role='teacher' where id=$1`, [A2]), 'GAP 2 FIXED: also refused when asked through the API'); });
  await db.query(`update profiles set role='admin' where id=$1`, [admin]);

  // One class per student + atomic transfer + archive visibility
  await as(A2, async () => {
    await throws(() => db.query(`insert into class_students values ($1,$2)`, [c2.id, st.id]), 'GAP 3b FIXED: a student cannot be put in a second class');
    await db.query(`select admin_set_student_class($1,$2)`, [st.id, c2.id]);
    ok((await q(`select class_id from class_students where student_id=$1`, [st.id])).length === 1 && (await q(`select class_id from class_students where student_id=$1`, [st.id]))[0].class_id === c2.id, 'transfer moves the student in one step (still exactly one class)');
    await throws(() => db.query(`select admin_set_student_class($1,$2)`, [st.id, '00000000-0000-0000-0000-000000000000']), 'transfer to a missing class fails ...');
    ok((await count(`select count(*) n from class_students where student_id='${st.id}'`)) === 1, '... and leaves the student in the class she was in');
    await throws(() => db.query(`insert into students (full_name, birth_date) values (' hardening student ', '2016-05-05')`), 'duplicate student (same name and birth date) is refused');
    await db.query(`insert into class_sessions (class_id, weekday, starts_at, ends_at) values ($1, 2, '16:00', '17:00')`, [c2.id]);
    ok(true, 'admin can add a structured session');
    await throws(() => db.query(`insert into class_sessions (class_id, weekday, starts_at, ends_at) values ($1, 2, '18:00', '17:00')`, [c2.id]), 'a session cannot end before it starts');
  });
  await as(teacher2, async () => { await throws(() => db.query(`select admin_set_student_class($1,$2)`, [st.id, c1.id]), 'a teacher cannot transfer students'); });
  await as(P, async () => { await throws(() => db.query(`insert into class_sessions (class_id, weekday, starts_at, ends_at) values ($1,3,'10:00','11:00')`, [c2.id]), 'a parent cannot edit sessions'); });
  await db.query(`update classes set teacher_id=$1 where id=$2`, [T, c2.id]);
  await as(T, async () => { ok((await count(`select count(*) n from class_sessions`)) === 1, 'the class teacher can read the sessions of her class'); });

  // archived students: hidden from parents (all records), kept for admins
  await as(P, async () => { ok((await count(`select count(*) n from lessons where student_id='${st.id}'`)) === 1, 'before archiving: parent sees the child'); });
  await as(A2, async () => { await db.query(`update students set active=false where id=$1`, [st.id]); });
  await as(P, async () => {
    ok((await count(`select count(*) n from students`)) === 0, 'ARCHIVED: parent no longer sees the child');
    ok((await count(`select count(*) n from lessons`)) === 0, 'ARCHIVED: parent no longer sees the lessons');
    await throws(() => db.query(`insert into revision_logs (student_id, log_date) values ($1, academy_today())`, [st.id]), 'ARCHIVED: parent cannot log revision for an archived child');
  });
  await as(T, async () => { ok((await count(`select count(*) n from students where id='${st.id}'`)) === 0, 'ARCHIVED: teacher no longer sees the student'); });
  await as(A2, async () => {
    ok((await count(`select count(*) n from lessons where student_id='${st.id}'`)) === 2, 'ARCHIVED: admin still has the complete history (both lessons)');
    ok((await count(`select count(*) n from lesson_internal`)) === 1, 'ARCHIVED: admin still has the internal notes');
    await db.query(`update students set active=true where id=$1`, [st.id]);
  });
  await as(P, async () => { ok((await count(`select count(*) n from students`)) === 1, 'restoring the student makes the history visible to the parent again'); });
}

console.log('\nPending and anonymous');
await as(pending, async () => {
  ok((await count(`select count(*) n from students`)) === 0, 'pending user sees no students');
  ok((await count(`select count(*) n from announcements`)) === 0, 'pending user sees no announcements');
});
await as(null, async () => {
  await throws(() => db.query(`select * from students`), 'anonymous visitor is refused');
  await throws(() => db.query(`select * from profiles`), 'anonymous visitor cannot read profiles');
});

console.log('\nPhase 2: reports and AI limits');
{
  const T = await signUp('t-rep@x.test', 'Report Teacher'); const T2 = await signUp('t-rep2@x.test', 'Other Teacher');
  const P = await signUp('p-rep@x.test', 'Report Parent'); const P2 = await signUp('p-rep2@x.test', 'Other Parent'); const A = await signUp('a-rep@x.test', 'Report Admin');
  for (const [id, r] of [[T, 'teacher'], [T2, 'teacher'], [P, 'parent'], [P2, 'parent'], [A, 'admin']]) await db.query(`update profiles set role=$2 where id=$1`, [id, r]);
  const [c] = await q(`insert into classes (name, teacher_id, is_sample, academy_id) values ('R class', $1, true, (select id from public.academies order by created_at limit 1)) returning id`, [T]);
  const [st] = await q(`insert into students (full_name, birth_date, is_sample, academy_id) values ('Report Student', '2016-01-01', true, (select id from public.academies order by created_at limit 1)) returning id`);
  await db.query(`insert into class_students values ($1,$2)`, [c.id, st.id]);
  await db.query(`insert into parent_students (parent_id, student_id) values ($1,$2)`, [P, st.id]);
  let rid;
  await as(T, async () => {
    rid = (await q(`insert into student_reports (student_id, period_start, period_end, body, source) values ($1, academy_today()-7, academy_today()-1, 'Draft text', 'ai') returning id`, [st.id]))[0].id;
    ok(true, 'teacher can save a report draft for her own student');
    await throws(() => db.query(`insert into student_reports (student_id, period_start, period_end) values ($1, academy_today()-1, academy_today()+3)`, [st.id]), 'a report period cannot end in the future');
    ok((await q(`select approved_by from student_reports where id=$1`, [rid]))[0].approved_by === null, 'a draft has no approver');
  });
  await as(P, async () => ok((await count(`select count(*) n from student_reports`)) === 0, 'parent cannot see a DRAFT report'));
  await as(T2, async () => {
    ok((await count(`select count(*) n from student_reports`)) === 0, 'another teacher cannot see the report');
    await throws(() => db.query(`insert into student_reports (student_id, period_start, period_end) values ($1, academy_today()-30, academy_today()-20)`, [st.id]), 'another teacher cannot write a report for this student');
  });
  await as(T, async () => { await db.query(`update student_reports set status='published' where id=$1`, [rid]); });
  const pubRow = (await q(`select approved_by, published_at from student_reports where id=$1`, [rid]))[0];
  ok(pubRow.approved_by === T && pubRow.published_at !== null, 'publishing records WHO approved and WHEN');
  await as(P, async () => {
    ok((await count(`select count(*) n from student_reports`)) === 1, 'parent sees the report once the teacher published it');
    await throws(() => db.query(`insert into student_reports (student_id, period_start, period_end, status) values ($1, academy_today()-40, academy_today()-33, 'published')`, [st.id]), 'parent cannot write a report');
    const r = await db.query(`update student_reports set body='Hacked' where id=$1`, [rid]);
    ok((await q(`select body from student_reports where id=$1`, [rid]))[0].body === 'Draft text', 'parent cannot edit a report');
    ok((await count(`select count(*) n from ai_usage`)) === 0, 'parent sees no AI usage rows');
  });
  await as(P2, async () => ok((await count(`select count(*) n from student_reports`)) === 0, 'an unrelated parent cannot see the report'));
  await db.query(`update profiles set blocked=true where id=$1`, [P]);
  await as(P, async () => ok((await count(`select count(*) n from student_reports`)) === 0, 'a blocked parent loses access to reports'));
  await db.query(`update profiles set blocked=false where id=$1`, [P]);
  await db.query(`update students set active=false where id=$1`, [st.id]);
  await as(P, async () => ok((await count(`select count(*) n from student_reports`)) === 0, 'archived student: parent no longer sees reports'));
  await db.query(`update students set active=true where id=$1`, [st.id]);

  // AI switch, caps
  await as(T, async () => {
    await throws(() => db.query(`select ai_reserve_call($1)`, [st.id]), 'AI drafting is refused while the switch is OFF (default)');
    await db.query(`update ai_settings set enabled=true`);
    ok((await q(`select ai_status() s`))[0].s.enabled === false, 'a teacher cannot turn AI on (status stays off)');
  });
  await as(A, async () => { await db.query(`update ai_settings set enabled=true, monthly_cap=2`); });
  await as(P, async () => {
    ok((await q(`select ai_status() s`))[0].s === null, 'parent gets no AI status');
    await throws(() => db.query(`select ai_reserve_call($1)`, [st.id]), 'parent cannot reserve an AI call');
  });
  await as(T2, async () => await throws(() => db.query(`select ai_reserve_call($1)`, [st.id]), 'another teacher cannot reserve a call for this student'));
  await as(T, async () => {
    const id1 = (await q(`select ai_reserve_call($1) id`, [st.id]))[0].id;
    await db.query(`select ai_finish_call($1, 1200, 300, true, 'test-model')`, [id1]);
    ok((await q(`select tokens_in, ok from ai_usage where id=$1`, [id1])).length === 0, 'teacher cannot read the usage log directly');
    await db.query(`select ai_reserve_call($1)`, [st.id]);
    await throws(() => db.query(`select ai_reserve_call($1)`, [st.id]), 'monthly cap (2) stops the third call');
    await throws(() => db.query(`insert into ai_usage (user_id) values ($1)`, [T]), 'nobody can write usage rows directly');
  });
  await as(A, async () => {
    ok((await count(`select count(*) n from ai_usage where tokens_in = 1200`)) === 1, 'admin sees the usage log with token counts');
    ok((await q(`select ai_status() s`))[0].s.used === 2, 'status counts calls this month');
  });
}

console.log('\nPhase 3: home revision, achievements, duplicates');
{
  const T = await signUp('t-p3@x.test', 'P3 Teacher'); const T2 = await signUp('t-p3b@x.test', 'P3 Other Teacher');
  const P = await signUp('p-p3@x.test', 'P3 Parent'); const P2 = await signUp('p-p3b@x.test', 'P3 Other Parent');
  for (const [id, r] of [[T, 'teacher'], [T2, 'teacher'], [P, 'parent'], [P2, 'parent']]) await db.query(`update profiles set role=$2 where id=$1`, [id, r]);
  const [c] = await q(`insert into classes (name, teacher_id, is_sample, academy_id) values ('P3 class', $1, true, (select id from public.academies order by created_at limit 1)) returning id`, [T]);
  const [st] = await q(`insert into students (full_name, birth_date, is_sample, academy_id) values ('P3 Student', '2015-02-02', true, (select id from public.academies order by created_at limit 1)) returning id`);
  await db.query(`insert into class_students values ($1,$2)`, [c.id, st.id]);
  await db.query(`insert into parent_students (parent_id, student_id) values ($1,$2)`, [P, st.id]);
  const lesson = async (daysAgo, att, surah, from, to, status = 'published') =>
    (await q(`insert into lessons (student_id,class_id,teacher_id,lesson_date,attendance,status,new_surah,new_from,new_to)
              values ($1,$2,$3,academy_today()-$4::int,$5,$6,$7,$8,$9) returning id`, [st.id, c.id, T, daysAgo, att, status, surah, from, to]))[0].id;
  const has = async (code) => (await count(`select count(*) n from student_achievements where student_id=$1 and code=$2`, [st.id, code])) === 1;

  // before any lesson: nothing can be revised and nothing is awarded
  await as(P, async () => await throws(() => db.query(`insert into home_revisions (student_id, surah, revised_on) values ($1, 114, academy_today())`, [st.id]), 'home revision of a surah that was never taught is refused'));
  await lesson(28, 'present', 114, 1, 6);
  await lesson(21, 'present', 114, 1, 6);                     // the same range recorded again
  ok(await has('first_surah'), 'one complete surah earns first_surah');
  ok(!(await has('three_surahs')), 'repeating the same verses does not count as a second surah');
  await lesson(17, 'absent', 113, 1, 5);                      // absent: nothing taught
  ok(!(await has('three_surahs')), 'an absent lesson adds no progress');
  await lesson(14, 'present', 113, 1, 5);
  await lesson(7, 'present', 112, 1, 4);
  ok(await has('three_surahs'), 'three completed surahs earn the milestone');
  ok(!(await has('ten_surahs')), 'ten-surah milestone not awarded early');
  ok(await has('consistent_4w'), 'lessons in four consecutive weeks earn the consistency badge');
  const l7 = await lesson(2, 'present', null, null, null);
  const l8 = await lesson(1, 'present', null, null, null);
  ok(!(await has('solid_revision')), 'solid-revision badge not awarded before enough records');
  for (const [lid, sur] of [[l7, 114], [l7, 113], [l7, 112], [l8, 114], [l8, 113]]) await db.query(`insert into lesson_revisions (lesson_id, surah, result) values ($1,$2,'solid')`, [lid, sur]);
  await db.query(`update lessons set strengths='x' where id=$1`, [l8]);
  ok(await has('solid_revision'), 'five unaided revisions over three surahs earn the badge');
  // home revisions
  await as(P, async () => {
    await db.query(`insert into home_revisions (student_id, surah, revised_on) values ($1, 114, academy_today())`, [st.id]);
    ok(true, 'parent can tick a taught surah as revised today');
    ok((await count(`select count(*) n from revision_logs where student_id=$1 and log_date=academy_today()`, [st.id])) === 1, '... and it also counts as a revision day');
    await throws(() => db.query(`insert into home_revisions (student_id, surah, revised_on) values ($1, 114, academy_today())`, [st.id]), 'the same surah cannot be ticked twice for one day');
    await throws(() => db.query(`insert into home_revisions (student_id, surah, revised_on) values ($1, 111, academy_today())`, [st.id]), 'an untaught surah cannot be ticked');
    await throws(() => db.query(`insert into home_revisions (student_id, surah, revised_on) values ($1, 113, academy_today()+1)`, [st.id]), 'a future date is refused');
    await throws(() => db.query(`insert into home_revisions (student_id, surah, revised_on) values ($1, 113, academy_today()-5)`, [st.id]), 'a backdated tick older than two days is refused');
    ok((await count(`select count(*) n from home_revisions`)) === 1, 'parent sees her child home revisions');
  });
  await as(P2, async () => {
    ok((await count(`select count(*) n from home_revisions`)) === 0, 'an unrelated parent sees none');
    await throws(() => db.query(`insert into home_revisions (student_id, surah, revised_on) values ($1, 113, academy_today())`, [st.id]), 'an unrelated parent cannot tick');
  });
  await as(T, async () => ok((await count(`select count(*) n from home_revisions`)) === 1, 'the teacher sees the home revisions of her student'));
  await as(T2, async () => {
    ok((await count(`select count(*) n from home_revisions`)) === 0, 'another teacher sees none');
    await throws(() => db.query(`insert into home_revisions (student_id, surah, revised_on) values ($1, 113, academy_today())`, [st.id]), 'a teacher cannot add home revisions');
  });
  await db.query(`update profiles set blocked=true where id=$1`, [P]);
  await as(P, async () => {
    ok((await count(`select count(*) n from home_revisions`)) === 0, 'a blocked parent sees nothing');
    await throws(() => db.query(`insert into home_revisions (student_id, surah, revised_on) values ($1, 113, academy_today())`, [st.id]), 'a blocked parent cannot tick');
  });
  await db.query(`update profiles set blocked=false where id=$1`, [P]);
  await db.query(`update students set active=false where id=$1`, [st.id]);
  await as(P, async () => ok((await count(`select count(*) n from home_revisions`)) === 0, 'archived student: parent no longer sees home revisions'));
  await db.query(`update students set active=true where id=$1`, [st.id]);
  // a parent cannot fabricate achievements or progress directly
  await as(P, async () => {
    await throws(() => db.query(`insert into student_achievements (student_id, code) values ($1,'ten_surahs')`, [st.id]), 'a parent cannot award a badge by hand');
    await throws(() => db.query(`insert into lessons (student_id,teacher_id,lesson_date,attendance,status,new_surah,new_from,new_to) values ($1,$2,academy_today(),'present','published',110,1,3)`, [st.id, P]), 'a parent cannot create lesson progress');
  });
  // missions badge
  const ms = [];
  for (let i = 0; i < 3; i++) ms.push((await q(`insert into weekly_missions (student_id,title,target,stars,week_start) values ($1,'m',1,5,academy_today()-($2::int*7)) returning id`, [st.id, i]))[0].id);
  for (let i = 0; i < 3; i++) await db.query(`insert into mission_checkins values ($1, academy_today()-($2::int*7))`, [ms[i], i]);
  ok(await has('missions_3'), 'three finished missions earn the missions badge');
  // five revision days in one week
  const st2 = (await q(`insert into students (full_name, is_sample, academy_id) values ('P3 Student Two', true, (select id from public.academies order by created_at limit 1)) returning id`))[0].id;
  for (const d of [0, 1, 2, 3, 4]) await db.query(`insert into revision_logs (student_id, log_date) values ($1, date '2024-01-06' + $2::int)`, [st2, d]).catch(() => {});
  ok((await count(`select count(*) n from student_achievements where student_id=$1 and code='revision_5_of_7'`, [st2])) === 1, 'five revision days in one Saturday-to-Friday week earn the badge');

  // Phase 3 fixes: achievements re-check after revision results alone, and ignore future-dated lessons
  const st3 = (await q(`insert into students (full_name, is_sample, academy_id) values ('P3 Student Three', true, (select id from public.academies order by created_at limit 1)) returning id`))[0].id;
  await db.query(`insert into class_students values ($1,$2)`, [c.id, st3]);
  const has3 = async (code) => (await count(`select count(*) n from student_achievements where student_id=$1 and code=$2`, [st3, code])) === 1;
  const mk = async (daysAgo) => (await q(`insert into lessons (student_id,class_id,teacher_id,lesson_date,attendance,status) values ($1,$2,$3,academy_today()-$4::int,'present','published') returning id`, [st3, c.id, T, daysAgo]))[0].id;
  const a1 = await mk(3), a2 = await mk(2);
  for (const [lid, sur] of [[a1, 114], [a1, 113], [a1, 112], [a2, 114], [a2, 113]]) await db.query(`insert into lesson_revisions (lesson_id, surah, result) values ($1,$2,'solid')`, [lid, sur]);
  ok(await has3('solid_revision'), 'solid-revision badge is awarded right after the revision results are saved, without another lesson update');
  const st4 = (await q(`insert into students (full_name, is_sample, academy_id) values ('P3 Student Four', true, (select id from public.academies order by created_at limit 1)) returning id`))[0].id;
  await db.query(`alter table lessons disable trigger lessons_validate`);
  await db.query(`insert into lessons (student_id,class_id,teacher_id,lesson_date,attendance,status,new_surah,new_from,new_to) values ($1,$2,$3,academy_today()+5,'present','published',114,1,6)`, [st4, c.id, T]);
  await db.query(`alter table lessons enable trigger lessons_validate`);
  ok((await count(`select count(*) n from student_achievements where student_id=$1`, [st4])) === 0, 'a future-dated lesson (forced in with the guard off) earns no first_lesson / first_surah');
  await db.query(`select award_achievements($1)`, [st4]);
  ok((await count(`select count(*) n from student_achievements where student_id=$1`, [st4])) === 0, '... and a manual recalculation still ignores it');
  ok((await count(`select count(*) n from pg_trigger where tgname in ('lesson_revisions_award','home_revisions_award')`)) === 2, 'award triggers exist on lesson_revisions and home_revisions');
}

console.log('\nAdmin');
await as(admin, async () => {
  ok((await count(`select count(*) n from students`)) === 9, 'sees all students (3 sample + 6 fixtures)');
  ok((await count(`select count(*) n from user_contacts`)) === 18, 'sees all emails (to approve sign-ups)');
  await db.query(`update profiles set role='parent' where id=$1`, [pending]);
  ok((await q(`select role from profiles where id=$1`, [pending]))[0].role === 'parent', 'can approve a pending user');
  await throws(() => db.query(`insert into classes (name, teacher_id) values ('Bad', $1)`, [parent]), 'cannot make a parent the teacher of a class');
  await throws(() => db.query(`insert into parent_students (parent_id, student_id) values ($1,$2)`, [teacher, yusuf]), 'cannot link a teacher as a parent');
  await db.query(`insert into parent_students (parent_id, student_id) values ($1,$2)`, [pending, ahmad]);
  ok(true, 'can link a parent to a student');
  await throws(() => db.query(`insert into lessons (student_id, teacher_id, lesson_date, attendance) values ($1,$2,academy_today() + 3,'present')`, [yusuf, teacher]), 'even an admin cannot create a future-dated lesson');
  await db.query(`select admin_delete_sample_data()`);
  ok((await count(`select count(*) n from students`)) === 0, 'sample data wipe removes all sample students');
  ok((await count(`select count(*) n from lessons`)) === 0, '... and their lessons');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
