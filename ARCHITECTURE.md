# Architecture and decisions

## Stack and why
| Choice | Why |
|---|---|
| **React + Vite + TypeScript** | Most common web stack, huge pool of freelancers if you hire later. Fast builds, static output, no server to run |
| **Supabase** (Postgres + Auth) | Free to start, real SQL database, built-in login, and Row Level Security so privacy is enforced by the database, not by hopeful website code |
| **Vercel / Netlify** | Free static hosting with automatic deploys from GitHub |
| **No custom backend in Phase 1** | Fewer moving parts and lower cost. Supabase Edge Functions are added in Phase 2 only for what must stay secret (AI keys) |
| **Plain CSS** | Small, fast on phones, easy to restyle. Fonts: Amiri (Quran-style Arabic) and Readex Pro (UI) |

## Roles and who sees what
| | Own profile | Students | Lessons | Home logs & missions | Emails |
|---|---|---|---|---|---|
| Pending | yes | no | no | no | own |
| Parent | yes | own children | **published only**, own children | read/write own children | own |
| Teacher | yes | students in classes they teach | read and write own lessons for their students | assign missions | own |
| Admin | all | all | all | all | all |

Enforced in `supabase/schema.sql` and checked by `tests/rls.test.mjs` (69 checks locally, plus 73 run once in the live project, including attempts to escalate roles, read other families, forge achievements, write verses beyond a surah's length, and date records in the future).

## Data model (short)
`profiles` → `parent_students` ← `students` → `class_students` ← `classes` (teacher) ; `lessons` (+ `lesson_revisions`) per student per date (one lesson per student per day) ; `revision_logs` (home revision days) ; `weekly_missions` + `mission_checkins` ; `achievements` + `student_achievements` ; `announcements` ; `surahs` (Juz' Amma loaded; add other surahs with INSERTs).

Every sample row has `is_sample = true`, shown with a yellow label, removable by one admin function.

## Principle: numbers come only from records
All figures (verses memorized, streaks, retention %, skill levels, stars) are calculated in `src/lib/progress.ts` from teacher-published lessons and logs. No records, no number. Skills are shown as the average of the teacher's own ratings and are labelled as learning observations, not judgements of the child.

Stars: 2 per memorized verse, 5 per attended lesson, 3 per home revision day, plus mission rewards. The formula is shown to parents and children.

## Phase 2: AI reports (built; AI switched OFF until the owner adds a key)
Built as planned below. Files: `src/lib/report.ts` (facts, template, guardrails), `supabase/functions/draft-report`, `student_reports` / `ai_settings` / `ai_usage` tables (migration 08), teacher page `/teacher/:id/report`, parent card, admin page `/admin/ai`. Private lesson notes are never read by this code. Original plan:
1. A Supabase Edge Function `draft-report` receives only structured lesson records for one student and period (never names beyond a first name, no contact data).
2. It calls an AI provider through a thin adapter (`provider.ts` with a single `complete(prompt)` method) so Claude, OpenAI, Gemini or a cheaper model can be swapped by changing one setting.
3. Prompt rules: use only supplied facts, never invent progress, no diagnosis or personality claims, Arabic output, flag when data is thin.
4. Output is saved as a **draft** and only reaches parents after the teacher presses approve (same workflow already used in Phase 1).
5. Cost control: one call per student per week, a monthly cap stored in the database, and logging of tokens used per call.
6. Rough cost guide: a weekly report is a few thousand tokens, so well under a cent each on small models. Confirm current prices with the provider before budgeting.

## Phase 3: progress engine, revision and learning profile (built)
- `src/lib/progress.ts`: `coverage` is a union of verse ranges, so teaching the same verses twice never inflates totals; `versesGained` is a set difference per period.
- `src/lib/revision.ts`: transparent rules (intervals, due, overdue, neglected, weekly plan). `src/lib/learning.ts`: 28-day vs previous 28-day trends.
- `home_revisions` (migration 09): written only by a linked parent (RLS), validated by trigger (taught surah, not future, unique per day). It also adds a `revision_logs` day. Badges are awarded by `award_achievements` from real records only; users cannot insert them.
- UI: `components/Learning.tsx`, `StudentReport.tsx` (shared by parent and teacher, read-only for staff), `child/ChildJourney.tsx`.
- Full-Quran expansion: all calculations are keyed by surah number and verse, so no curriculum is hard-coded beyond the surah list.

## Phase 4 (summary, not started)
Phase 3: learning-profile observations over time (framed as teaching notes, never labels), adaptive revision schedule (spaced repetition from `lesson_revisions` results), more activities.
Phase 4: subscriptions and payments (Egyptian options to evaluate: Paymob, Fawry; Stripe availability in Egypt is limited), notifications (email first, WhatsApp Business later), certificates (PDF), academy analytics, multi-academy support (adds an `academy_id` column and policies).

## Known limits of Phase 1
- No child logins; the child screen is opened from the parent's account.
- Sign-ups need manual approval (intentional, for child safety).
- Date logic uses the device's time zone; week starts on Saturday.
- Verified here: database rules (real Postgres), calculation logic (unit tests), screens and button wiring (browser test against a stand-in backend). Also verified in your live Supabase project (rolled-back test, 73 checks). **Not** verified: the website's own requests to the live project (network blocked here) and email settings. Sign in once after deployment as the final check.

## Phase 4: multi-academy (tenant) isolation
- `academies` (one per customer) with `plans`, subscription status and dates. Every user has one `profiles.academy_id`; `students`, `classes`, `announcements`, `ai_settings`, `ai_usage` carry `academy_id` (not null, locked against change). Records such as lessons and reports belong to an academy through their student or class.
- Access is decided by security-definer helpers (`my_academy`, `admin_of_student`, `admin_of_class`, `admin_of_profile`, plus the earlier `is_teacher_of`, `is_parent_of`), each comparing the row's academy with the caller's. No screen filter is relied on.
- Triggers refuse cross-academy links (parent to student, student to class, teacher to class) and any change of academy; subscription triggers enforce the state and the student limit on writes. Reading is never blocked by a lapsed subscription.
- Sign-up: the academy code in the sign-up metadata attaches the new profile to that academy as `pending`; a wrong or missing code attaches nothing. An administrator of that academy must still approve the person.
- Platform owner: `platform_admins` has no policy and no grant; only `platform_*` functions read it, and each checks ownership first.
- Parent consent: `consents` records acceptance of a versioned privacy notice per user.
- Migrations 11 (multi-academy) and 12 (indexes) are live; rollbacks are in `supabase/rollback/`.
