# Backups and recovery

## What you have today (Supabase **Free** plan)
- Supabase's backup page lists daily backups with 7-day retention for **Pro**, 14 days for **Team**, up to 30 for **Enterprise**; **point-in-time recovery** is a paid add-on. It does not list automatic daily backups for the Free plan and recommends regular exports. (Source: Supabase docs, "Database Backups". Re-check before relying on it.)
- Free projects are also **paused after a week without activity**, and the database is limited in size.
- **Conclusion:** on the Free plan you must keep your own backups. **Before real families join, upgrade to Pro (about USD 25/month) — I have not changed your plan and will not without your approval.**

## Manual backup (monthly, and before every database change)
Easiest, no tools: Supabase → Table Editor → each table → Export as CSV (profiles, students, classes, class_students, parent_students, lessons, lesson_revisions, lesson_internal, student_reports, revision_logs, home_revisions, weekly_missions, mission_checkins, student_achievements, announcements, academies, consents). Store the files **privately** (they contain children's names and emails). Never upload them to GitHub.

With a computer and the Supabase CLI: `supabase db dump --db-url "<connection string>" -f backup.sql` (the connection string is in Project Settings → Database; it contains your database password, so keep it private).

A JSON snapshot of every table was taken before migration 11 (stored privately outside the project) and before migrations 05–07.

## How changes protect history
- Every migration in `supabase/migrations/` is **additive for data**; none deletes lessons, reports or relationships. Each has a tested rollback in `supabase/rollback/`.
- `npm run test:migration` applies all migrations to a copy of an older database, compares the result with `schema.sql`, and tests every rollback.
- Students are **archived**, not deleted; deleting a student deletes only that student's own records (lessons, reports) and is a separate, confirmed action.
- Reports keep the exact facts they were written from (audit trail).

## Recovery
| Situation | What to do |
|---|---|
| A record was changed or deleted by mistake | Pro plan: restore from a daily backup (Supabase → Database → Backups), preferably into a **new** project first to copy out the lost rows. Free plan: re-import from your last CSV export. |
| A migration misbehaves | Run its rollback script from `supabase/rollback/` in the SQL Editor (newest first). Test on a copy first. |
| Someone's account is compromised | Admin → Users → block the account (access ends immediately), then reset their password. |
| Project paused (Free plan) | Dashboard → Restore project. Data is kept. |
| Lost admin access | Another admin of the same academy can promote you. The last admin of an academy cannot be demoted or blocked. If no admin is left, the platform owner can assign a role through the database. |

## Restore drill (do once before launch)
Create a **separate test** Supabase project, load `supabase/schema.sql`, import a CSV export, sign in. This proves your backup is usable. Do not use the production project for the drill.
