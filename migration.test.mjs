// Proves the live-database migration is safe: it starts from a copy of the CURRENT (pre-Phase-1) schema filled with
// records shaped like the live project, applies migrations 05-07, checks every record survived, checks the result is
// identical to the fresh schema.sql, then runs the rollback scripts and checks the original state came back.
// Run: npm run test:migration     (in-memory Postgres; nothing is contacted)
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
let passed = 0, failed = 0;
const ok = (c, n) => { if (c) { passed++; console.log('  ok   ' + n); } else { failed++; console.log('  FAIL ' + n); } };

const STUB = `
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
  grant usage on schema public to anon, authenticated;`;
async function fresh(schemaSql) { const d = new PGlite(); await d.exec(STUB); await d.exec(schemaSql); return d; }
const q = async (d, sql, p) => (await d.query(sql, p)).rows;
const n = async (d, sql, p) => Number((await q(d, sql, p))[0].n);

// ---- structure fingerprint (order-independent) ----
async function fingerprint(d) {
  const out = {};
  out.columns = (await q(d, `select table_name||'.'||column_name||' '||data_type||' null='||is_nullable||' def='||coalesce(column_default,'') x from information_schema.columns where table_schema='public' order by 1`)).map(r => r.x);
  out.policies = (await q(d, `select tablename||'/'||policyname||' '||cmd||' '||roles::text||' Q='||coalesce(qual,'')||' W='||coalesce(with_check,'') x from pg_policies where schemaname='public' order by 1`)).map(r => r.x);
  out.functions = (await q(d, `select pg_get_functiondef(oid) x from pg_proc where pronamespace='public'::regnamespace order by proname, oid::text`)).map(r => r.x);
  out.triggers = (await q(d, `select pg_get_triggerdef(oid) x from pg_trigger where not tgisinternal order by 1`)).map(r => r.x);
  out.constraints = (await q(d, `select conrelid::regclass::text||' '||conname||' '||pg_get_constraintdef(oid) x from pg_constraint where connamespace='public'::regnamespace order by 1`)).map(r => r.x);
  out.indexes = (await q(d, `select indexdef x from pg_indexes where schemaname='public' order by 1`)).map(r => r.x);
  out.rls = (await q(d, `select relname||' rls='||relrowsecurity x from pg_class where relnamespace='public'::regnamespace and relkind='r' order by 1`)).map(r => r.x);
  out.tableGrants = (await q(d, `select table_name||' '||grantee||' '||privilege_type x from information_schema.role_table_grants where table_schema='public' and grantee in ('anon','authenticated') order by 1`)).map(r => r.x);
  out.fnGrants = (await q(d, `select proname||' auth='||has_function_privilege('authenticated', oid,'execute')||' anon='||has_function_privilege('anon', oid,'execute') x from pg_proc where pronamespace='public'::regnamespace order by 1`)).map(r => r.x);
  return out;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function diff(a, b) { const sa = new Set(a), sb = new Set(b); return { onlyA: a.filter(x => !sb.has(x)).map(s => s.slice(0, 160)), onlyB: b.filter(x => !sa.has(x)).map(s => s.slice(0, 160)) }; }
async function compare(name, d1, d2) {
  const f1 = await fingerprint(d1), f2 = await fingerprint(d2);
  for (const k of Object.keys(f1)) {
    const eq = same([...f1[k]].sort(), [...f2[k]].sort());
    ok(eq, `${name}: ${k} identical`);
    if (!eq) console.log('       ', JSON.stringify(diff(f1[k], f2[k]), null, 1));
  }
}

// ---- 1. a copy of today's schema with live-shaped records ----
const OLD = read('./fixtures/schema-before-phase1.sql');
const live = await fresh(OLD);
const mk = async (email, name) => (await q(live, `insert into auth.users (email, raw_user_meta_data) values ($1,$2::jsonb) returning id`, [email, JSON.stringify({ full_name: name })]))[0].id;
const A = await mk('admin@x.test', 'Admin'), P = await mk('parent@x.test', 'Parent');
const TT = await mk('teacher@x.test', 'Teacher');   // extra: the live project has no teacher yet
await live.query(`update profiles set role='admin' where id=$1`, [A]);
await live.query(`update profiles set role='parent' where id=$1`, [P]);
await live.query(`update profiles set role='teacher' where id=$1`, [TT]);
const [c] = await q(live, `insert into classes (name, schedule, teacher_id) values ('Class 1','Sat 5pm',$1) returning id`, [TT]);
const st = [];
for (const [nm, bd] of [['Student One', '2016-01-02'], ['Student Two', null], ['Student Three', '2015-06-07']])
  st.push((await q(live, `insert into students (full_name, birth_date) values ($1,$2) returning id`, [nm, bd]))[0].id);
for (const s of st) await live.query(`insert into class_students values ($1,$2)`, [c.id, s]);
await live.query(`insert into parent_students (parent_id, student_id) values ($1,$2)`, [P, st[0]]);
// extra fixture lessons (the live project has none) so the privacy migration has data to preserve
await live.query(`insert into lessons (student_id,class_id,teacher_id,lesson_date,attendance,status,mistakes,strengths,parent_note)
  values ($1,$2,$3,academy_today()-3,'present','published','private mistakes A','strong','note A'),
         ($1,$2,$3,academy_today()-2,'present','draft','private mistakes B',null,null),
         ($1,$2,$3,academy_today()-1,'present','published',null,'ok',null)`, [st[0], c.id, TT]);
await live.query(`insert into lesson_revisions select id, 114, 'solid' from lessons where status='published' limit 1`);

const snap = async (d, withMistakes) => ({
  profiles: await q(d, `select id, role, full_name from profiles order by id`),
  contacts: await q(d, `select * from user_contacts order by id`),
  students: await q(d, `select id, full_name, birth_date::text, level, avatar, active, is_sample from students order by id`),
  classes: await q(d, `select id, name, schedule, teacher_id from classes order by id`),
  cs: await q(d, `select * from class_students order by student_id`),
  ps: await q(d, `select parent_id, student_id from parent_students order by 1,2`),
  lessons: await q(d, `select id, student_id, lesson_date::text, attendance, status, strengths, parent_note, published_at is not null pub ${withMistakes ? ', mistakes' : ''} from lessons order by id`),
  revs: await q(d, `select * from lesson_revisions order by 1,2`),
  ach: await q(d, `select * from student_achievements order by 1,2`),
  surahs: await n(d, `select count(*) n from surahs`),
});
const before = await snap(live, true);
console.log('\nBefore: a copy of the current schema holding', before.profiles.length, 'accounts,', before.students.length, 'students,', before.cs.length, 'class memberships,', before.lessons.length, 'lessons');

// ---- 2. apply migrations 05, 06, 07 ----
console.log('\nApplying migrations 05, 06, 07, 08');
const migs = ['05_access_hardening', '06_one_class_and_schedule', '07_lesson_privacy', '08_ai_reports', '09_learning_progress', '10_award_triggers', '11_multi_academy', '12_fk_indexes'];
for (const m of migs) { await live.exec(read(`../supabase/migrations/${m}.sql`)); ok(true, `${m} applied without error`); }
const after = await snap(live, false);
for (const k of Object.keys(before)) if (k !== 'lessons') ok(same(before[k], after[k]), `existing ${k}: every record unchanged`);
ok(same(before.lessons.map(({ mistakes, ...r }) => r), after.lessons), 'existing lessons: every record unchanged (apart from the moved column)');
const internal = await q(live, `select lesson_id, mistakes from lesson_internal order by mistakes`);
ok(internal.length === 2 && internal[0].mistakes === 'private mistakes A' && internal[1].mistakes === 'private mistakes B', 'internal notes copied in full to lesson_internal (2 of 2, text identical)');
ok((await n(live, `select count(*) n from information_schema.columns where table_name='lessons' and column_name='mistakes'`)) === 0, 'old lessons.mistakes column removed only after the copy');
ok((await n(live, `select count(*) n from profiles where blocked`)) === 0, 'no existing account was blocked');
ok((await n(live, `select count(*) n from academies`)) === 1, 'exactly one academy was created for the existing data');
for (const t of ['profiles', 'students', 'classes', 'announcements', 'ai_settings'])
  ok((await n(live, `select count(*) n from ${t} where academy_id is distinct from (select id from academies)`)) === 0, `every existing ${t} row belongs to that academy`);
ok((await n(live, `select count(*) n from ai_settings where enabled`)) === 0, 'AI is still off after the migration');

// ---- 3. the result equals a brand-new install of schema.sql ----
console.log('\nMigrated database compared with a fresh install of the new schema.sql');
const newSchema = await fresh(read('../supabase/schema.sql'));
await compare('migrated vs fresh', live, newSchema);

// ---- 4. migration refuses to run when data would break a rule (and changes nothing) ----
console.log('\nSafety stop');
{
  const t = await fresh(OLD);
  const a = (await q(t, `insert into students (full_name) values ('S') returning id`))[0].id;
  const c1 = (await q(t, `insert into classes (name) values ('X') returning id`))[0].id;
  const c2 = (await q(t, `insert into classes (name) values ('Y') returning id`))[0].id;
  await t.exec(`insert into class_students values ('${c1}','${a}'),('${c2}','${a}')`);
  await t.exec(read('../supabase/migrations/05_access_hardening.sql'));
  let stopped = false; try { await t.exec(read('../supabase/migrations/06_one_class_and_schedule.sql')); } catch (e) { stopped = /more than one class/.test(e.message); }
  ok(stopped, 'migration 06 stops with a clear message if a student is in two classes');
  ok((await n(t, `select count(*) n from class_students`)) === 2, '... and deleted nothing');
  ok((await n(t, `select count(*) n from pg_tables where tablename='class_sessions'`)) === 0, '... and created nothing (whole migration rolled back)');
}

// ---- 5. rollback restores the original state ----
console.log('\nRollback 07, 06, 05');
for (const m of ['12_down_fk_indexes', '11_down_multi_academy', '10_down_award_triggers', '09_down_learning_progress', '08_down_ai_reports', '07_down_lesson_privacy', '06_down_one_class_and_schedule', '05_down_access_hardening']) { await live.exec(read(`../supabase/rollback/${m}.sql`)); ok(true, `${m} ran without error`); }
const back = await snap(live, true);
for (const k of Object.keys(before)) ok(same(before[k], back[k]), `after rollback, ${k} identical to the original (including mistakes text)`);
const oldFresh = await fresh(OLD);
await compare('rolled back vs original', live, oldFresh);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
