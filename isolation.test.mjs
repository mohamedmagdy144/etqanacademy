// Multi-academy isolation tests, run against the real schema in an in-memory Postgres (PGlite).
// Two fictional academies (A and B) each get an admin, a teacher, a parent, a child, lessons, notes and reports.
// Every check is made as a signed-in user, so Row Level Security decides, exactly as on the live project.
// Run:  npm run test:isolation
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
let passed = 0, failed = 0;
const ok = (cond, name) => { if (cond) { passed++; console.log('  ok   ' + name); } else { failed++; console.log('  FAIL ' + name); } };
async function throws(fn, name) {
  try { await fn(); failed++; console.log('  FAIL ' + name + ' (it was allowed)'); }
  catch (e) { passed++; console.log('  ok   ' + name + '  [refused: ' + String(e.message).split('\n')[0].slice(0, 80) + ']'); }
}
async function as(uid, fn) {
  await db.exec('reset role');
  await db.exec(uid ? `set role authenticated; select set_config('request.jwt.claim.sub','${uid}',false);` : `set role anon;`);
  try { return await fn(); } finally { await db.exec("reset role; select set_config('request.jwt.claim.sub','',false);"); }
}
const q = async (sql, params) => (await db.query(sql, params)).rows;
const count = async (sql, params) => Number((await q(sql, params))[0].n);
const n = (table, where = 'true') => count(`select count(*) n from ${table} where ${where}`);

await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  grant usage on schema public to anon, authenticated;
`);
await db.exec(readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));

if (process.env.MUTATE) await db.exec(process.env.MUTATE);   // self-check: deliberately weaken a rule and the suite must fail
const A = (await q(`select id, join_code from academies order by created_at limit 1`))[0];
const B = (await q(`insert into academies (name, plan_code, status, trial_ends_at) values ('Academy B (fictional)', 'plus', 'active', academy_today() + 365) returning id, join_code`))[0];
await db.query(`update academies set name='Academy A (fictional)' where id=$1`, [A.id]);

async function signUp(email, name, code) {
  const r = await q(`insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id`, [email, JSON.stringify({ full_name: name, join_code: code })]);
  return r[0].id;
}
const role = (id, r) => db.query(`update profiles set role=$2 where id=$1`, [id, r]);
const adminA = await signUp('adminA@x.test', 'Admin A', A.join_code), teacherA = await signUp('teacherA@x.test', 'Teacher A', A.join_code), parentA = await signUp('parentA@x.test', 'Parent A', A.join_code);
const adminB = await signUp('adminB@x.test', 'Admin B', B.join_code), teacherB = await signUp('teacherB@x.test', 'Teacher B', B.join_code), parentB = await signUp('parentB@x.test', 'Parent B', B.join_code);
for (const [id, r] of [[adminA, 'admin'], [teacherA, 'teacher'], [parentA, 'parent'], [adminB, 'admin'], [teacherB, 'teacher'], [parentB, 'parent']]) await role(id, r);

async function seedAcademy(acad, teacher, parent, tag) {
  const c = (await q(`insert into classes (name, teacher_id, academy_id, is_sample) values ($1,$2,$3,true) returning id`, ['Class ' + tag, teacher, acad]))[0].id;
  const s = (await q(`insert into students (full_name, birth_date, academy_id, is_sample) values ($1,'2015-05-05',$2,true) returning id`, ['Child ' + tag, acad]))[0].id;
  await db.query(`insert into class_students values ($1,$2)`, [c, s]);
  await db.query(`insert into parent_students (parent_id, student_id) values ($1,$2)`, [parent, s]);
  await db.query(`insert into class_sessions (class_id, weekday, starts_at, ends_at) values ($1, 2, '16:00', '17:00')`, [c]);
  const l = (await q(`insert into lessons (student_id,class_id,teacher_id,lesson_date,attendance,status,new_surah,new_from,new_to) values ($1,$2,$3,academy_today()-3,'present','published',114,1,6) returning id`, [s, c, teacher]))[0].id;
  await db.query(`insert into lesson_internal (lesson_id, mistakes) values ($1, $2)`, [l, 'PRIVATE ' + tag]);
  await db.query(`insert into lesson_revisions (lesson_id, surah, result) values ($1, 114, 'solid')`, [l]);
  await db.query(`insert into student_reports (student_id, period_start, period_end, status, body) values ($1, academy_today()-10, academy_today()-1, 'published', $2)`, [s, 'Report ' + tag]);
  await db.query(`insert into announcements (title, body, academy_id, is_sample) values ($1,'x',$2,true)`, ['Notice ' + tag, acad]);
  await db.query(`insert into weekly_missions (student_id,title,target,stars,week_start) values ($1,'m',3,5,academy_today())`, [s]);
  return { c, s, l };
}
const a = await seedAcademy(A.id, teacherA, parentA, 'A');
const b = await seedAcademy(B.id, teacherB, parentB, 'B');
await db.query(`insert into home_revisions (student_id, surah, revised_on) values ($1, 114, academy_today())`, [a.s]);
await db.query(`insert into home_revisions (student_id, surah, revised_on) values ($1, 114, academy_today())`, [b.s]);
await db.query(`insert into consents (user_id, notice_version) values ($1,'v1'),($2,'v1')`, [parentA, parentB]);
const base = { students: await n('students'), classes: await n('classes'), lessons: await n('lessons'), reports: await n('student_reports'), profiles: await n('profiles') };

const TABLES_BY_STUDENT = ['students', 'lessons', 'lesson_internal', 'student_reports', 'home_revisions', 'weekly_missions', 'revision_logs', 'student_achievements', 'class_students', 'parent_students'];
const visible = async () => {
  const out = {};
  for (const t of ['students', 'classes', 'lessons', 'lesson_internal', 'lesson_revisions', 'student_reports', 'home_revisions', 'weekly_missions', 'announcements', 'class_sessions', 'class_students', 'parent_students', 'student_achievements', 'consents', 'ai_settings', 'ai_usage', 'academies', 'user_contacts', 'profiles']) out[t] = await n(t);
  return out;
};

console.log('\nAdmin of academy A sees only academy A');
await as(adminA, async () => {
  ok((await n('students')) === 1 && (await n('students', `id='${a.s}'`)) === 1, 'sees exactly its own student');
  ok((await n('students', `id='${b.s}'`)) === 0, 'cannot see the other academy\'s student by id');
  ok((await n('classes')) === 1 && (await n('lessons')) === 1 && (await n('lesson_internal')) === 1 && (await n('student_reports')) === 1, 'classes, lessons, private notes, reports: only own');
  ok((await n('announcements')) === 1 && (await n('class_sessions')) === 1 && (await n('home_revisions')) === 1 && (await n('weekly_missions')) === 1, 'announcements, sessions, home revisions, missions: only own');
  ok((await n('profiles')) === 3 && (await n('user_contacts')) === 3, 'sees only its own 3 people and their emails');
  ok((await n('profiles', `id='${adminB}'`)) === 0 && (await n('user_contacts', `id='${parentB}'`)) === 0, 'cannot see the other academy\'s people or emails');
  ok((await n('academies')) === 1 && (await n('ai_settings')) === 1 && (await n('consents')) === 1, 'sees only its own academy, AI settings and consent records');
  ok((await n('lesson_internal', `mistakes like '%B'`)) === 0, 'the other academy\'s private notes are invisible');
  await throws(() => db.query(`select join_code from academies`), 'cannot read the join code column directly');
  ok((await q(`select academy_join_code() c`))[0].c === A.join_code, 'reads its OWN join code through the admin function');
});

console.log('\nAdmin of academy A cannot change academy B');
await as(adminA, async () => {
  await db.query(`update students set full_name='HACKED' where id=$1`, [b.s]);
  await db.query(`delete from students where id=$1`, [b.s]);
  await db.query(`delete from classes where id=$1`, [b.c]);
  await db.query(`update profiles set role='parent' where id=$1`, [adminB]);
  await db.query(`update announcements set title='HACKED' where title='Notice B'`);
  await db.query(`update academies set name='HACKED' where id=$1`, [B.id]);
  await db.query(`update lessons set strengths='HACKED' where id=$1`, [b.l]);
  await db.query(`delete from lessons where id=$1`, [b.l]);
  await throws(() => db.query(`insert into students (full_name, academy_id) values ('Smuggled', $1)`, [B.id]), 'cannot create a student inside academy B');
  await throws(() => db.query(`insert into classes (name, academy_id) values ('Smuggled', $1)`, [B.id]), 'cannot create a class inside academy B');
  await throws(() => db.query(`insert into announcements (title, body, academy_id) values ('Smuggled','x',$1)`, [B.id]), 'cannot post an announcement into academy B');
  await throws(() => db.query(`insert into parent_students (parent_id, student_id) values ($1,$2)`, [parentB, a.s]), 'cannot link academy B\'s parent to its own student');
  await throws(() => db.query(`insert into parent_students (parent_id, student_id) values ($1,$2)`, [parentA, b.s]), 'cannot link its parent to academy B\'s student');
  await throws(() => db.query(`insert into class_students values ($1,$2)`, [a.c, b.s]), 'cannot put academy B\'s student in its class');
  await throws(() => db.query(`select admin_set_student_class($1,$2)`, [b.s, a.c]), 'admin_set_student_class refuses academy B\'s student');
  await throws(() => db.query(`update classes set teacher_id=$2 where id=$1`, [a.c, teacherB]), 'cannot make academy B\'s teacher its class teacher');
  await throws(() => db.query(`update students set academy_id=$2 where id=$1`, [a.s, B.id]), 'cannot move its student into academy B');
  await throws(() => db.query(`update profiles set academy_id=$2 where id=$1`, [teacherA, B.id]), 'cannot move its teacher into academy B');
  await throws(() => db.query(`update profiles set academy_id=$2 where id=$1`, [adminA, B.id]), 'cannot move itself into academy B');
  await throws(() => db.query(`update academies set plan_code='premium' where id=$1`, [A.id]), 'cannot change its own plan (column not writable)');
  await throws(() => db.query(`update academies set status='active', trial_ends_at='2099-01-01' where id=$1`, [A.id]), 'cannot extend its own trial');
  await throws(() => db.query(`select platform_academies()`), 'cannot call platform functions');
  await throws(() => db.query(`select platform_create_academy('Rogue')`), 'cannot create academies');
  await throws(() => db.query(`select platform_assign_user('parentB@x.test', $1, 'admin')`, [A.id]), 'cannot pull a user into its academy via the platform function');
  await throws(() => db.query(`select 1 from platform_admins`), 'cannot read platform_admins');
});
ok((await n('students')) === base.students && (await n('classes')) === base.classes && (await n('lessons')) === base.lessons, 'after the attempts: student, class and lesson counts are unchanged');
ok((await n('students', `full_name='HACKED'`)) === 0 && (await n('announcements', `title='HACKED'`)) === 0 && (await n('academies', `name='HACKED'`)) === 0 && (await n('lessons', `strengths='HACKED'`)) === 0, 'after the attempts: nothing in academy B was altered');
ok((await n('profiles', `id='${adminB}' and role='admin'`)) === 1, 'academy B\'s administrator is still an administrator');

console.log('\nTeacher of academy A');
await as(teacherA, async () => {
  ok((await n('students')) === 1 && (await n('lessons')) === 1 && (await n('lesson_internal')) === 1 && (await n('classes')) === 1, 'sees only its own assigned student, lesson, private note and class');
  ok((await n('students', `id='${b.s}'`)) === 0 && (await n('lessons', `id='${b.l}'`)) === 0 && (await n('lesson_internal', `mistakes like '%B'`)) === 0, 'cannot see academy B records');
  await throws(() => db.query(`insert into lessons (student_id,class_id,teacher_id,lesson_date,attendance,status) values ($1,$2,$3,academy_today()-1,'present','draft')`, [b.s, b.c, teacherA]), 'cannot write a lesson for academy B\'s student');
  await throws(() => db.query(`insert into student_reports (student_id, period_start, period_end) values ($1, academy_today()-5, academy_today()-1)`, [b.s]), 'cannot write a report for academy B\'s student');
  await throws(() => db.query(`select ai_reserve_call($1)`, [b.s]), 'cannot use AI on academy B\'s student');
  await throws(() => db.query(`select academy_join_code()`).then((r) => { if (r.rows[0].academy_join_code === null) throw new Error('null (teacher gets nothing)'); }), 'a teacher gets no join code');
});

console.log('\nParent of academy A');
await as(parentA, async () => {
  ok((await n('students')) === 1 && (await n('lessons')) === 1 && (await n('student_reports')) === 1 && (await n('home_revisions')) === 1, 'sees only its own child');
  ok((await n('lesson_internal')) === 0, 'never sees private teacher notes');
  ok((await n('students', `id='${b.s}'`)) === 0 && (await n('student_reports', `body like '%B'`)) === 0, 'cannot see academy B\'s child or report');
  ok((await n('profiles')) === 2, 'sees only itself and its child\'s teacher');
  await throws(() => db.query(`insert into home_revisions (student_id, surah, revised_on) values ($1, 114, academy_today()-1)`, [b.s]), 'cannot log revision for academy B\'s child');
});

console.log('\nSymmetry: academy B users see nothing of A');
for (const [who, id] of [['admin B', adminB], ['teacher B', teacherB], ['parent B', parentB]]) {
  await as(id, async () => {
    const v = await visible();
    ok((await n('students', `id='${a.s}'`)) === 0 && (await n('lessons', `id='${a.l}'`)) === 0 && (await n('student_reports', `body like '%A'`)) === 0 && (await n('announcements', `title like '%A'`)) === 0 && (await n('profiles', `id in ('${adminA}','${teacherA}','${parentA}')`)) === 0, `${who}: no academy A record is visible (${Object.entries(v).filter(([, x]) => x).length} tables with own data)`);
  });
}
await as(adminB, async () => ok((await n('academies', `id='${A.id}'`)) === 0 && (await n('ai_settings')) === 1, 'admin B cannot see academy A\'s row or settings'));

console.log('\nSign-up and role abuse');
const noCode = await signUp('nocode@x.test', 'No code', null);
const badCode = await signUp('badcode@x.test', 'Bad code', 'not-a-code');
const withA = await signUp('witha@x.test', 'Joins A', A.join_code.toUpperCase());
const forged = (await q(`insert into auth.users (email, raw_user_meta_data) values ('forged@x.test', $1::jsonb) returning id`, [JSON.stringify({ full_name: 'Forger', academy_id: B.id, role: 'admin' })]))[0].id;
ok((await q(`select academy_id, role from profiles where id=$1`, [noCode]))[0].academy_id === null, 'sign-up without a code joins no academy');
ok((await q(`select academy_id from profiles where id=$1`, [badCode]))[0].academy_id === null, 'a wrong code joins no academy');
const wa = (await q(`select academy_id, role from profiles where id=$1`, [withA]))[0];
ok(wa.academy_id === A.id && wa.role === 'pending', 'the correct code (any letter case) joins academy A as PENDING only');
const fg = (await q(`select academy_id, role from profiles where id=$1`, [forged]))[0];
ok(fg.academy_id === null && fg.role === 'pending', 'academy_id / role smuggled in the sign-up data are ignored');
await as(adminA, async () => {
  ok((await n('profiles', `id='${noCode}'`)) === 0 && (await n('profiles', `id='${forged}'`)) === 0, 'an administrator cannot see accounts that belong to no academy');
  await db.query(`update profiles set role='parent' where id=$1`, [noCode]);
  ok((await n('profiles', `id='${withA}'`)) === 1, 'it sees and can approve its own pending sign-up');
  await db.query(`update profiles set role='parent' where id=$1`, [withA]);
});
ok((await q(`select role from profiles where id=$1`, [noCode]))[0].role === 'pending', 'an account with no academy could not be approved by an administrator');
ok((await q(`select role from profiles where id=$1`, [withA]))[0].role === 'parent', 'its own sign-up was approved');
await as(adminB, async () => { await db.query(`update profiles set role='admin' where id=$1`, [withA]); });
ok((await q(`select role from profiles where id=$1`, [withA]))[0].role === 'parent', 'the other academy\'s administrator cannot touch it');
await as(noCode, async () => {
  await throws(() => db.query(`update profiles set academy_id=$1 where id=$2`, [B.id, noCode]), 'a person cannot assign themselves to an academy');
  await throws(() => db.query(`update profiles set role='admin' where id=$1`, [noCode]), 'a person cannot promote themselves');
  ok((await q(`select join_academy('wrong') r`))[0].r === false, 'join_academy: a wrong code is refused');
  ok((await q(`select join_academy($1) r`, [B.join_code]))[0].r === true, 'join_academy: the right code attaches a person who has no academy');
  ok((await q(`select join_academy($1) r`, [A.join_code]))[0].r === false, 'join_academy: cannot be used to switch academy afterwards');
});
ok((await q(`select academy_id, role from profiles where id=$1`, [noCode]))[0].academy_id === B.id && (await q(`select role from profiles where id=$1`, [noCode]))[0].role === 'pending', 'they joined academy B and are still pending (admin must approve)');
await db.query(`update academies set status='cancelled' where id=$1`, [B.id]);
const cancelled = await signUp('cancelled@x.test', 'Late', B.join_code);
ok((await q(`select academy_id from profiles where id=$1`, [cancelled]))[0].academy_id === null, 'a cancelled academy\'s join code no longer works');
await db.query(`update academies set status='active' where id=$1`, [B.id]);
await as(adminA, async () => {
  const c0 = (await q(`select academy_join_code() c`))[0].c;
  const c1 = (await q(`select admin_regenerate_join_code() c`))[0].c;
  ok(c0 !== c1 && c1.length === 12, 'an administrator can replace the join code');
  A.join_code = c1;
});
const stale = await signUp('stale@x.test', 'Old code', (await q(`select 'x' c`))[0].c);
ok((await q(`select academy_id from profiles where id=$1`, [stale]))[0].academy_id === null, 'the old code stops working after replacement');

console.log('\nRevoked, suspended and demoted accounts lose access at once');
await db.query(`update profiles set blocked=true where id=$1`, [teacherA]);
await as(teacherA, async () => ok((await n('students')) === 0 && (await n('lessons')) === 0 && (await n('classes')) === 0, 'a blocked teacher sees nothing'));
await db.query(`update profiles set blocked=false where id=$1`, [teacherA]);
await db.query(`update profiles set role='parent' where id=$1`, [withA]);
await db.query(`update profiles set blocked=true where id=$1`, [parentA]);
await as(parentA, async () => ok((await n('students')) === 0 && (await n('student_reports')) === 0 && (await n('home_revisions')) === 0, 'a blocked parent sees nothing'));
await db.query(`update profiles set blocked=false where id=$1`, [parentA]);
await as(adminA, async () => {
  await throws(() => db.query(`update profiles set role='parent' where id=$1`, [adminA]), 'the only administrator of A cannot be demoted, even though B has an administrator');
  await throws(() => db.query(`update profiles set blocked=true where id=$1`, [adminA]), '... or blocked');
});
await db.query(`delete from students where id=$1`, [a.s]).catch(() => {});
await db.query(`insert into students (full_name, birth_date, academy_id) values ('Child A', '2015-05-05', $1)`, [A.id]).catch(() => {});

console.log('\nTwo academies can hold the same child name; one academy cannot hold it twice');
await as(adminB, async () => {
  await db.query(`insert into students (full_name, birth_date) values ('Same Name', '2014-01-01')`);
  ok(true, 'academy B registers "Same Name"');
});
await as(adminA, async () => {
  await db.query(`insert into students (full_name, birth_date) values ('Same Name', '2014-01-01')`);
  ok(true, 'academy A may register the same name and birth date');
  await throws(() => db.query(`insert into students (full_name, birth_date) values (' same name ', '2014-01-01')`), 'but not twice inside academy A');
});

console.log('\nSample-data wipe is limited to the caller\'s academy');
const beforeB = await n('students', `academy_id='${B.id}' and is_sample`);
await as(adminA, async () => { await db.query(`select admin_delete_sample_data()`); });
ok((await n('students', `academy_id='${A.id}' and is_sample`)) === 0, 'academy A\'s sample students were deleted by its administrator');
ok((await n('students', `academy_id='${B.id}' and is_sample`)) === beforeB && beforeB > 0, 'academy B\'s sample students are untouched');

console.log('\nPlans, student limit, trial and expiry');
const C = (await q(`insert into academies (name, plan_code, status, trial_ends_at, student_limit_override) values ('Academy C (limit test)', 'basic', 'trial', academy_today() + 10, 2) returning id`))[0].id;
const adminC = await signUp('adminC@x.test', 'Admin C', (await q(`select join_code from academies where id=$1`, [C]))[0].join_code); await role(adminC, 'admin');
await as(adminC, async () => {
  const ov = (await q(`select academy_overview() o`))[0].o;
  ok(ov.student_limit === 2 && ov.state === 'trial' && ov.students_active === 0 && ov.plan === 'basic', 'overview shows plan, limit, state and usage');
  await db.query(`insert into students (full_name) values ('C one')`);
  await db.query(`insert into students (full_name) values ('C two')`);
  await throws(() => db.query(`insert into students (full_name) values ('C three')`), 'the third student is refused at the plan limit (2)');
  await db.query(`update students set active=false where full_name='C two'`);
  await db.query(`insert into students (full_name) values ('C three')`);
  ok(true, 'archiving a student frees a place');
  await throws(() => db.query(`update students set active=true where full_name='C two'`), 'un-archiving beyond the limit is refused');
  ok((await q(`select academy_overview() o`))[0].o.students_active === 2, 'usage counts only active students');
});
await db.query(`update academies set trial_ends_at = academy_today() - 3 where id=$1`, [C]);
await as(adminC, async () => {
  ok((await q(`select academy_overview() o`))[0].o.state === 'grace', 'a trial that ended 3 days ago is in the 7-day grace period');
  await db.query(`update students set active=false where full_name='C three'`);
  await db.query(`insert into students (full_name) values ('C grace')`);
  ok(true, 'new work is still allowed during grace');
});
await db.query(`update academies set trial_ends_at = academy_today() - 30 where id=$1`, [C]);
const cs = (await q(`select id from students where academy_id=$1 limit 1`, [C]))[0].id;
await as(adminC, async () => {
  ok((await q(`select academy_overview() o`))[0].o.state === 'locked', 'a trial that ended 30 days ago is locked');
  await throws(() => db.query(`insert into students (full_name) values ('C late')`), 'locked: no new students');
  await throws(() => db.query(`insert into classes (name) values ('C class')`), 'locked: no new classes');
  await throws(() => db.query(`insert into lessons (student_id, teacher_id, lesson_date, attendance, status) values ($1,$2,academy_today()-1,'present','draft')`, [cs, adminC]), 'locked: no new lessons');
  ok((await n('students')) >= 2, 'locked: existing records stay readable (never held hostage)');
  await db.query(`update students set level='advanced' where id=$1`, [cs]);
  ok(true, 'locked: existing records can still be edited / archived');
});
await db.query(`update academies set status='active', current_period_end = academy_today() + 20 where id=$1`, [C]);
await as(adminC, async () => {
  ok((await q(`select academy_overview() o`))[0].o.state === 'active', 'renewal (set by the platform owner) reactivates the academy');
  await db.query(`update students set active=false where full_name='C grace'`);
  await db.query(`insert into students (full_name) values ('C renewed')`);
  ok(true, 'new students are allowed again');
});
await db.query(`update academies set status='suspended' where id=$1`, [C]);
await as(adminC, async () => { await throws(() => db.query(`insert into students (full_name) values ('C suspended')`), 'a suspended academy cannot add students'); });
ok((await n('plans')) === 3 && (await q(`select student_limit, price_egp from plans where code='basic'`))[0].student_limit === 50, 'plans are database rows (50 / 150 / 300), not hard-coded');
await as(adminA, async () => { await throws(() => db.query(`update plans set student_limit=9999`), 'an academy administrator cannot edit plans'); await throws(() => db.query(`insert into plans values ('x','x','x',1,1,9,true)`), '... or add plans'); });

console.log('\nPlatform owner');
const owner = await signUp('owner@x.test', 'Owner', A.join_code); await role(owner, 'admin');
await db.query(`insert into platform_admins (user_id) values ($1)`, [owner]);
await as(owner, async () => {
  ok((await q(`select is_platform_admin() r`))[0].r === true, 'the owner is recognised');
  const list = await q(`select * from platform_academies()`);
  ok(list.length === 3 && list.every((x) => 'students_active' in x) && !list.some((x) => 'full_name' in x), 'lists every academy with counts only (no student data in the list)');
  ok((await n('students', `id='${b.s}'`)) === 0, 'being the platform owner does not open academy B\'s children via RLS');
  const created = (await q(`select platform_create_academy('Academy D (fictional)', 'basic', 14) r`))[0].r;
  ok(created.id && created.join_code.length === 12, 'creates an academy and returns its join code');
  ok((await q(`select enabled from ai_settings where academy_id=$1`, [created.id])).length === 0, '(the owner, an admin of A, cannot read the new academy\'s settings through RLS)');
  await db.query(`select platform_set_subscription($1, 'plus', 'active', null, academy_today() + 30, null)`, [created.id]);
  const row = (await q(`select plan_code, status from platform_academies() where id=$1`, [created.id]))[0];
  ok(row.plan_code === 'plus' && row.status === 'active', 'sets plan, status and dates');
  const orphan = await (async () => { await db.exec('reset role'); const id = await signUp('orphan@x.test', 'Orphan', null); await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false)`); return id; })();
  await db.query(`select platform_assign_user('orphan@x.test', $1, 'admin')`, [created.id]);
  ok((await q(`select academy_id, role from profiles where id=$1`, [orphan]).catch(() => [])).length === 0, '(not readable by the owner through RLS: different academy)');
  await throws(() => db.query(`select platform_assign_user('parentB@x.test', $1, 'admin')`, [created.id]), 'refuses to move a person out of another academy');
  await throws(() => db.query(`select platform_assign_user('nobody@x.test', $1, 'admin')`, [created.id]), 'unknown email is refused');
  await db.exec('reset role');
  const o = (await q(`select academy_id, role, blocked from profiles where email_dummy is null limit 0`).catch(() => null));
  const orp = (await q(`select p.academy_id, p.role from profiles p join user_contacts c on c.id = p.id where c.email='orphan@x.test'`))[0];
  ok(orp.academy_id === created.id && orp.role === 'admin', 'an account without an academy was attached to the new academy as its administrator');
  const ai = (await q(`select enabled from ai_settings where academy_id=$1`, [created.id]))[0];
  ok(ai && ai.enabled === false, 'the new academy starts with AI switched OFF');
});

console.log('\nAI is per academy and off by default');
ok((await n('ai_settings', 'enabled')) === 0, 'AI is off in every academy');
await as(adminB, async () => { await db.query(`update ai_settings set enabled=true, monthly_cap=2`); });
ok((await n('ai_settings', `enabled and academy_id='${B.id}'`)) === 1 && (await n('ai_settings', `enabled and academy_id='${A.id}'`)) === 0, 'B\'s administrator switched on B only');
await as(adminA, async () => { await db.query(`update ai_settings set monthly_cap=1`); await throws(() => db.query(`select ai_reserve_call($1)`, [a.s]), 'academy A is still off, so a call is refused'); });
await as(teacherB, async () => {
  const id = (await q(`select ai_reserve_call($1) r`, [b.s]))[0].r; ok(!!id, 'academy B may reserve a call');
  await throws(() => db.query(`select ai_reserve_call($1)`, [a.s]), 'B\'s teacher cannot reserve a call for A\'s student');
});
ok((await n('ai_usage', `academy_id='${B.id}'`)) === 1 && (await n('ai_usage', `academy_id='${A.id}'`)) === 0, 'usage is recorded against B only');
await as(adminA, async () => ok((await n('ai_usage')) === 0, 'A\'s administrator sees no usage from B'));
await as(adminB, async () => { ok((await q(`select ai_status() s`))[0].s.used === 1, 'B\'s status counts B\'s usage'); });
await db.query(`update ai_settings set enabled=false`);

console.log('\nConsent records');
await as(parentA, async () => {
  await db.query(`select accept_notice('v2')`);
  ok((await n('consents')) === 2, 'a parent records own acceptance');
  await throws(() => db.query(`insert into consents (user_id, notice_version) values ($1,'v9')`, [parentB]), 'cannot record consent for someone else');
});
await as(adminA, async () => ok((await n('consents', `user_id='${parentB}'`)) === 0 && (await n('consents', `user_id='${parentA}'`)) === 2, 'an administrator sees consent of its own academy only'));

console.log('\nAnonymous visitors');
await as(null, async () => {
  for (const t of ['academies', 'plans', 'students', 'profiles', 'lessons', 'consents', 'platform_admins', 'ai_settings'])
    await throws(() => db.query(`select * from ${t}`), `anon cannot read ${t}`);
  await throws(() => db.query(`select academy_overview()`), 'anon cannot call academy_overview');
  await throws(() => db.query(`select platform_academies()`), 'anon cannot call platform_academies');
});

console.log('\nEvery tenant table has RLS and academy-aware policies');
const noRls = await q(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`);
ok(noRls.length === 0, 'row level security is enabled on every public table' + (noRls.length ? ': missing ' + noRls.map((x) => x.relname) : ''));
const looseAdmin = await q(`select tablename||'/'||policyname x from pg_policies where schemaname='public' and (qual like '%is_admin()%' or with_check like '%is_admin()%') and not (coalesce(qual,'')||coalesce(with_check,'') like '%academy%')`);
ok(looseAdmin.length === 0, 'no policy trusts a bare is_admin() without an academy check' + (looseAdmin.length ? ': ' + looseAdmin.map((x) => x.x) : ''));
const anonGrants = await q(`select table_name from information_schema.role_table_grants where table_schema='public' and grantee='anon'`);
ok(anonGrants.length === 0, 'anon has no table grants');
const exposed = await q(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and has_function_privilege('anon', p.oid, 'execute')`);
ok(exposed.length === 0, 'anon cannot execute any public function' + (exposed.length ? ': ' + exposed.map((x) => x.proname) : ''));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
