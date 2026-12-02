# Test results

All tests use **fictional** students only ("Yusuf (sample)", "Maryam (sample)", "Ahmad (sample)"). No real child data was used anywhere.

Last full run: all four suites below, in this order, on the final code.

| Suite | What it proves | Result |
|---|---|---|
| `npm run test:db` | Runs the real database script in a real Postgres engine and attacks it as each type of user | **114 / 114 passed** (includes 45 Phase 1 hardening checks) |
| `npm test` | Progress, streak, attendance, retention and parent-note logic | **41 / 41 passed** (13 progress + 11 admin-overview + 17 Arabic error mapping / password rule) |
| `node tests/ui-smoke.mjs` | Opens the built website in a browser (desktop and phone), signs in as parent, teacher and admin, and presses the main buttons | **42 / 42 passed**, no browser errors (backend is a mock; covers Overview, lesson save/publish with private notes, admin users/students/classes/roster at phone width, forgot/reset password screens) |
| `npm run build` | Type-check and production build | passes |
| `npm audit` (production) | Known security problems in libraries | **0 found** |

## Database security (69 checks), grouped
- **Sign-up:** new accounts start as *pending* and see nothing.
- **Parents:** see only their own children; never an unlinked child; **draft lessons are hidden**; cannot create lessons or students; cannot make themselves admin; cannot award badges; cannot read other people's emails; can log home revision and tick missions for their own children only.
- **Teachers:** see only students in classes assigned to them; can write lessons only under their own name for their own students; cannot touch another teacher's students; cannot create students or change their own role; the database rejects verse numbers beyond a surah's length.
- **Admins:** see everything; can approve accounts and link parents; cannot link a teacher as a parent or make a parent a class teacher.
- **Visitors who are not signed in:** refused everywhere.
- **Sample data:** every demo record is flagged and one admin action removes all of it without touching real records.

## "Future-dated activity cannot increase progress" (your requirement)
This was **not** protected in the first version: it was possible to log revision for tomorrow, or publish a lesson dated weeks ahead, and progress would have gone up. It is fixed and tested:
- A lesson cannot be dated after today (Cairo date), by anyone including admins, on creation or by editing an old one.
- Home revision cannot be logged for a future day, and parents can only log today or the previous 2 days.
- A mission tick cannot be in the future and must fall inside that mission's week.
- The app also ignores any future-dated record when it calculates progress (second line of defence), verified in the browser test with a forged future lesson that would have completed a surah.
- The tests count the records before and after the attacks and confirm that only the legitimate entries changed the totals.

## Live database test (your real Supabase project)
Run directly inside the live project (Frankfurt) with fictional accounts and students, then **rolled back on purpose**: afterwards the database held 0 users, 0 students, 0 lessons, 37 surahs, 4 achievements. **73 / 73 checks passed, 0 failed.** It covered: sign-up trigger, parent/teacher/admin/pending/signed-out access, hidden drafts, no role escalation, no calling internal functions, future-date rejections (lesson, revision, mission tick, even for admin), verse-range validation, the exact before/after progress counts, badges awarded by the database, and the admin sample-data wipe.
Supabase's own advisors report no access-rule or performance warnings except 10 intentional notes (small helper functions that only answer questions about the signed-in user and that the access rules need).

## Not tested (honest list)
- **The website talking to the live project over the internet.** This workspace cannot reach supabase.co, so the app's own requests (including its combined "embedded" queries) were only tested against a stand-in backend. The first real sign-in after deployment is the final check.
- **Email sign-up on the live project.** Supabase's built-in email only reaches team members and is rate-limited. Email confirmation must stay ON; set up custom SMTP (see `EMAIL-SETUP.md`) before parents sign up.
- **A deployed website.** Not deployed yet.
- **Real phones.** Phone layout was tested with a simulated 390 px screen, not physical devices.
- **Arabic fonts online.** The sandbox cannot reach Google Fonts; the app falls back to system fonts there. On the real site the Amiri and Readex fonts load normally.
- **Email sending** (confirmation emails) and anything involving payments (not built).

## Admin Overview redesign
Every figure comes from `src/lib/overview.ts`, tested with fictional records: empty academy shows no numbers; future-dated lessons never count; drafts are excluded from progress; attendance, class status and the needs-attention list follow the records. The database has no class session times and no memorization goals, so "today's classes" shows each class's schedule text with how many students have attendance recorded today, and no goal-completion percentage is shown.

## Phase 1 additions

| Check | Result |
|---|---|
| `npm run test:migration`: records preserved, identical to a fresh install, safety stop, rollback | **50 / 50 passed** |
| Live database, rolled-back test with fictional rows (2026-11-29): teacher saves draft + private notes; parent sees no draft; after publish parent sees the lesson and 0 private rows; parent write to private notes blocked; demoted teacher loses access; last admin cannot be demoted or deleted | **all as expected** |
| Live record counts after that test: profiles 2, students 3, classes 1, class_students 3, parent_students 1, lessons 0 | **unchanged** |

Not verified from the build environment (it cannot reach Supabase): real HTTP calls from the website to the live project, real emails (password reset, confirmation). These are manual checks, listed in the README.

## Phase 2 additions
| Check | Result |
|---|---|
| Report/AI permission tests (local Postgres): 138 total now | **138 / 138 passed** |
| Migration test incl. 08 apply, fresh-install equality, rollback | **52 / 52 passed** |
| Unit tests incl. 15 report/guardrail tests | **56 / 56 passed** |
| Browser test (mock backend) incl. admin AI, teacher report, parent view | **52 / 52 passed** |
| Live database, rolled back, fictional rows: AI off by default; reserve refused while off; parent cannot see draft; parent sees published; parent cannot edit; other teacher sees nothing; approver + time recorded; cap stops extra calls; usage table not directly writable | **all as expected** |
| Live counts before and after: profiles 2, students 3, classes 1, class_students 3, parent_students 1, lessons 0, reports 0, ai_usage 0, AI off, no test rows | **unchanged** |

Not verified: a real AI provider call (no key is set, by design), and the website's real HTTP calls to the Edge Function.

## Phase 3 additions
| Check | Result |
|---|---|
| Type check | **clean** |
| Unit tests (progress, revision, learning, report facts) | **97 / 97 passed** |
| Permission tests (local Postgres) | **166 / 166 passed** |
| Migration test (05-09 apply, fresh-install equality, rollback) | **54 / 54 passed** |
| Browser test (mock backend, phone/tablet/desktop screenshots) | **58 / 58 passed** |
| `npm audit --omit=dev` | **0 vulnerabilities** |
| Live database, rolled back, fictional rows (2026-11-30): same verse range taught twice gives 6 distinct verses; duplicate same-day lesson refused; future lesson refused; teacher cannot add home revision; parent can tick a taught surah; duplicate, untaught-surah and future ticks refused; parent sees 0 private notes and 2 own lessons; unrelated parent sees 0 lessons / 0 home revisions and cannot add one; users cannot write badges; badges `first_lesson`, `first_surah` awarded from real lessons; archived student hidden from parent | **all as expected (16 checks)** |
| Live counts before and after: profiles 2, auth users 2, students 3, classes 1, class_students 3, parent_students 1, lessons 0, lesson_internal 0, reports 0, home_revisions 0, achievements 0, revision_logs 0, AI off, 0 test rows | **unchanged** |

Not verified: real HTTP calls from the website to Supabase, real emails, a real AI provider call (no key, by design).

## Phase 3 review fixes (2026-11-30)
| Check | Result |
|---|---|
| Unit tests (5 new: coverage, journey, next verse ignore future lessons; boundary on today) | **102 / 102 passed** |
| Permission tests (new: badge after revision results alone; future lesson earns nothing; triggers exist) | **170 / 170 passed** |
| Migration test incl. migration 10 and its rollback | **56 / 56 passed** |
| Migration 10 applied live (additive: one function replaced, two triggers added) | **success** |
| Live, rolled back, fictional rows: solid_revision awarded right after revision results saved; future-dated lesson earns 0 badges; 2 new triggers present | **as expected** |
| Live counts after: profiles 2, auth users 2, students 3, classes 1, class_students 3, parent_students 1, lessons 0, lesson_revisions 0, reports 0, home_revisions 0, achievements 0, revision_logs 0, AI off, 0 test rows, lesson guard trigger still enabled | **unchanged** |

## Phase 4 (2026-12-01)

### Run locally (sandbox)
| Check | Result |
|---|---|
| Type check | clean |
| Unit tests (adds subscription dates and academy error messages) | **107 / 107 passed** |
| Permission tests (local Postgres, existing policies re-run on the multi-academy schema) | **170 / 170 passed** |
| Two-academy isolation tests (`npm run test:isolation`) | **127 / 127 passed** |
| Migration tests (05 to 12 apply, equal to `schema.sql`, every rollback) | **67 / 67 passed** |
| Browser tests (mock backend; adds consent gate, academy page, platform page, offline banner; phone, tablet, desktop) | **70 / 70 passed, no browser errors** |
| Content-security policy against the real build (login and privacy pages) | no violations |
| Production build | passes |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Search for `service_role` in source and build output | none |

### Run against the live database (all with fictional rows, rolled back)
| Check | Result |
|---|---|
| Migration 11 applied (after a fresh private backup) and migration 12 (indexes) | success |
| Existing data after migration 11: 2 accounts, 3 students, 1 class, 3 class memberships, 1 parent link, AI off, all attached to academy "رحلتي مع القرآن" | **preserved** |
| Two fictional academies, sign-ups through the real trigger with join codes, 77 checks across admin A, admin B, teacher, parent, no-academy account, pending member, blocked and archived users, plan limit, suspended, expired trial, renewal | **all 77 as expected** |
| Counts before and after: identical; 0 test rows; lesson guard triggers still enabled | **unchanged** |
| Security advisor | only the expected notes: intentionally callable functions (each checks its caller inside), `platform_admins` has no policy on purpose (deny all), leaked-password protection is a Pro-plan feature |
| Performance advisor | six unindexed foreign keys fixed by migration 12; "unused index" notes are expected on an empty database |

### Not tested (needs your accounts)
Real email delivery (confirmation and reset), a real browser session against the deployed site, a real AI call (no key, by design), real payment (none connected).
