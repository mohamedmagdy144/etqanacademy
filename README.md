# رحلتي مع القرآن — Quran Academy Platform (Phase 1)

A private, mobile-first, Arabic-first web app for a children's Quran academy.
Parents, children, teachers and administrators each get their own screens, and everything is saved in a real database.

**What works in Phase 1 (all of it is real, not mock-ups)**

| Area | What you can do |
|---|---|
| Sign-up and roles | Anyone can sign up, but they see nothing until an admin approves them as parent, teacher or admin |
| Admin | An elegant Overview (academy numbers, learning progress, today's classes, what needs attention, recent activity), create students, classes, assign teachers, link parents to children, post announcements, see academy numbers, delete all sample data in one click |
| Teacher | Record a lesson in about two minutes (attendance, new verses, revision, tajweed notes, strengths, difficulties, home practice), edit a parent note, **approve and publish it**. Drafts stay hidden from parents |
| Parent | Dashboard with position, completed surahs, verses memorized, revision due (with a weekly plan), period summary (7/30/90 days/all), learning profile trends, achievements, teacher note, home practice, lesson history and published reports. Tick home revision. Print a report |
| Child view | Journey path, weekly missions, revision challenge, next goals, stars, level, badges, "I revised today" |
| Arabic / English | Switch any time. Arabic is the default and the layout flips right-to-left |

**What is NOT built yet** (so please do not promise it to parents yet)

- Live AI report writing. The code is built (Phase 2) but switched off and no key is set. Until the owner adds one, the "Suggest a draft" button is a plain template that only rearranges what the teacher typed.
- Separate child logins. In Phase 1 the child view is opened from the parent's account ("Child's view" button).
- A payment gateway, automatic renewal, WhatsApp or push notifications, certificates. (Plans, limits and trial/expiry rules exist; billing is manual until you choose a provider.)
- Adaptive (spaced-repetition-tuned) revision. Phase 3 revision plans are fixed, visible rules, not machine-learned.

---

## Part 1. Set up (about 30 minutes, no coding)

You need: a free [Supabase](https://supabase.com) account, a free [GitHub](https://github.com) account and a free [Vercel](https://vercel.com) account (or Netlify). A laptop with [Node.js 20+](https://nodejs.org) is needed once, to test on your own computer. You can skip that and deploy straight away if you prefer.

### Step 1. Create the database (already done for this project; kept for reference)
1. In Supabase click **New project**. Choose a name and a strong database password (save it). Pick the region closest to Egypt (for example Frankfurt).
2. Open **SQL Editor → New query**. Open the file `supabase/schema.sql` from this folder, copy everything, paste it in and press **Run**. It should say "Success".
   This creates the tables and the privacy rules. Run it **once**.
3. Open **Project Settings → API**. Copy two things: the **Project URL** and the **anon public** key. (Never use the `service_role` key in this project.)

### Step 2. Run it on your computer (optional but recommended)
```
npm install
copy .env.example .env      (on Mac/Linux: cp .env.example .env)
```
Open `.env` in a text editor and paste your two values. Then:
```
npm run dev
```
Open the address it prints (usually http://localhost:5173).

### Step 3. Create the first admin (you)
1. On the website click **Create an account** and sign up with your own email.
   (**Keep "Confirm email" ON** in Authentication → Providers → Email. Supabase's built-in email service only reaches your own team and is rate-limited, so it is fine for creating your own admin account, but real parents need custom SMTP before launch: see "Phase 1 additions" below. Never turn confirmation off as a workaround.)
2. In Supabase **SQL Editor** run this, with your real email:
   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from public.user_contacts where email = 'YOUR-EMAIL-HERE');
   ```
3. Refresh the website. You are now the administrator.

From now on you never need SQL again: new people sign up themselves, and you activate them on the **Users** screen.

### Step 4. Try it with sample data (clearly marked, deletable)
1. Make two more accounts (use a private window): one will be a **teacher**, one a **parent**. In the admin **Users** screen set their roles.
2. In the SQL Editor open `supabase/seed.sql`, run it, then run:
   ```sql
   select public.seed_sample_data('TEACHER-EMAIL', 'PARENT-EMAIL');
   ```
3. Sign in as the teacher: you will see the three fictional children and can record a lesson. Sign in as the parent: you will see two of them, but never "Ahmad (sample)", which proves the privacy rules work.
4. **Before real families join**, open the admin **Overview** and press **Delete all sample data**. Every sample record carries a yellow "Sample" label and is flagged in the database, so real records are never touched.

---

## Part 2. Put it online (free)

**Netlify or Vercel (either works; settings for both are included):**
1. Upload this folder to a new **private** GitHub repository (GitHub Desktop makes this a few clicks).
2. On vercel.com choose **Add New → Project**, pick the repository. Framework: **Vite** (auto-detected).
3. Under **Environment Variables** add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` with the same two values.
4. Press **Deploy**. You get an address like `your-academy.vercel.app`. A custom domain can be added later in Vercel settings.
5. In Supabase go to **Authentication → URL Configuration** and set **Site URL** to your Vercel address, so confirmation and password-reset emails link to the right place. Production sign-ups require custom SMTP (see "Phase 1 additions").

To update the site later: change the code, push to GitHub, and Vercel redeploys by itself. Netlify works the same way (the file `public/_redirects` is already included).

---

## Operations documents (Phase 4)
| Document | What it covers |
|---|---|
| `docs/DEPLOYMENT.md` | Hosting, environment variables, the exact deploy steps |
| `docs/EMAIL-SETUP.md` | SMTP setup, templates, how to test real email |
| `docs/BACKUP-AND-RECOVERY.md` | Backups, Free-plan limits, recovery, restore drill |
| `docs/SUBSCRIPTIONS.md` | Plans, limits, trial and renewal states, platform owner |
| `docs/ONBOARDING.md` | First-day guide for an administrator, teacher and parent |

## Several academies on one platform
Every user belongs to exactly one academy. Every student, class, announcement and AI setting carries an academy, and **database policies** (not the screens) restrict each person to their own academy. To join, a person needs the **academy code** (or invite link `/signup?code=...`); they still wait for the administrator to approve them, and nobody can move themselves or anyone else to another academy.

## Part 3. Running the academy day to day

- **New family:** parent signs up with the academy code → you open **Users**, set role **Parent**, link their child(ren) → done.
- **New student:** **Students → New student**, choose the class. Then link the parent in **Users**.
- **New teacher:** teacher signs up → set role **Teacher** → create or edit a **Class** and choose them as teacher.
- **After each lesson (teacher):** open the student → **Record a lesson** → fill in → **Approve and publish to parent**. "Save as draft" keeps it private. A published lesson can be withdrawn.
- **Backups:** Supabase free plan does not include automatic downloadable backups. Once a month use **Database → Backups** (or upgrade to Pro before you hold real data you cannot lose).
- **Free plan limit to know:** Supabase pauses free projects after a week of no activity. A paid plan avoids this. For a live academy, budget for Supabase Pro (about $25/month) when you have paying families.

## Phase 1 additions: accounts, password recovery and security

**Applying the database changes.** `supabase/migrations/05..10` are already applied to the live project. They are also folded into `supabase/schema.sql` for a fresh install. Each has a tested rollback in `supabase/rollback/`.

**Password recovery (needs two dashboard settings, done once by the owner).**
1. Supabase → Authentication → URL Configuration. Set **Site URL** to the real website address once it is deployed. Add to **Redirect URLs**: `https://YOUR-SITE/reset-password` (and `http://localhost:5173/reset-password` while developing).
2. Supabase → Authentication → SMTP Settings. Email confirmation stays ON. The built-in email service only reaches your own team and is heavily rate-limited, so for real parents set up a custom SMTP provider (any transactional email service) and test it.
3. Test: open the site → *Forgot your password?* → enter an account email → open the email → the link lands on `/reset-password` → choose a new password → sign in.

**Passwords.** The site requires at least 10 characters with letters and numbers. In Supabase → Authentication → Sign In / Providers → Email, set *Minimum password length* to 10 and *Password requirements* to letters + digits so the server enforces the same rule. Leaked-password protection is a Pro-plan feature, so it is not available on the free plan.

**Accounts.** New sign-ups wait as *pending*. Administrators approve (parent or teacher) or reject. Reject is a reversible **block**, nothing is deleted. A demoted or blocked teacher/parent loses access immediately (enforced in the database). The last active administrator cannot be demoted, blocked or deleted.

**Lesson privacy.** Mistakes and private observations live in `lesson_internal`, which only the student's current teacher and administrators can read. Strengths, difficulties (kindly worded), tajweed notes, home practice and the parent note are visible to parents once a lesson is published.

## Phase 2: reports and AI drafting

Teachers create a progress report for a period from their **published** lessons. It starts as a plain draft written from the records (free). If an administrator turns AI drafting on, an AI model can phrase it instead; the text is checked (no invented numbers or surahs, no diagnosis-like words) and falls back to the plain draft if it fails. **A parent only sees a report after the teacher approves it.** Private teacher notes are never sent anywhere.

To turn real AI drafting on (owner, when ready): Supabase → Edge Functions → Secrets → add `ANTHROPIC_API_KEY` (optionally `AI_MODEL`), then Admin → AI reports → switch on and set the monthly limit. Until then everything works with plain drafts.

## Phase 3: learning journey, revision plan, learning profile

- **Parent dashboard:** position, completed surahs, verses, what is due for revision, period summary (7 / 30 / 90 days / all), achievements, latest teacher feedback and published reports. Secondary sections fold away on phones.
- **Revision plan (rules, no AI, no cost):** a surah is *due* after 3 days (never revised / needs work), 7 days (some help or home tick), 14 days (solid). *Overdue* is 7 days past due. *Neglected* is 30 days untouched. The weekly plan has at most 2 surahs a day. Revision of a surah the child was never taught is not counted.
- **Home revision:** a parent or child can tick "We revised this surah today". It counts as revision only, never as new memorization. Once per surah per day, not in the future, only for surahs already taught.
- **Learning profile:** compares the last 28 days with the 28 days before (attendance, consistency, participation, recitation, tajweed, revision). Wording is "growing / steady / may need support / not enough data". No labels about the child.
- **Reports:** the Phase 2 report now also covers new verses, completed surahs, revision, achievements and next steps, with a home recommendation. Teacher approval is still required. Private notes are never used.
- **Future-dated lessons** never count: progress calculations take a "today" cutoff and the database refuses future lessons and ignores them when awarding badges.
- **Badges** are re-checked after every lesson save, revision result, revision day, home revision tick and finished mission.
- **Migrations 09 and 10** add `home_revisions`, the new badges and the award triggers. Rollbacks are in `supabase/rollback/`.

## Privacy and safety (children's data)
- Every table has Row Level Security. The database itself refuses to show a parent another family's data, even if the website had a bug.
- Parents only see **published** lessons of their own children. Teachers only see students in classes assigned to them. Only admins see emails or manage people.
- Achievements are awarded by the database from real records. Nobody can award them by hand.
- Nothing is public. Every page needs a signed-in, approved account. Search engines are told not to index it.
- You are handling children's data: add a privacy notice and get parents' consent before launch. This project does not provide legal text.

## Test results and limits
See `docs/TEST-RESULTS.md` for exactly what was tested (and what was not).

## For developers
- `npm test` runs the progress/draft logic tests. `npm run test:db` runs the permission checks against a real in-memory Postgres (no account needed). `npm run build` type-checks and builds.
- `docs/ARCHITECTURE.md` explains the stack, data model, and the stack, data model and the phases.
