# Release-stage checks (not possible from the build environment)

1. Deploy (Netlify/Vercel) and set `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`.
2. Supabase → Authentication → URL Configuration: Site URL + Redirect URL `https://SITE/reset-password`.
3. Custom SMTP configured; **Confirm email stays ON**. Send a real sign-up confirmation and a real password reset; confirm both links land correctly.
4. Auth password settings: minimum length 10, letters + digits (leaked-password protection needs the Pro plan).
5. Click through with real accounts against the live project: admin (users, students, classes, roster), teacher (save draft, publish with private notes), parent (sees published lesson, no private notes).
6. Store the pre-migration backup privately; never commit it.

## Phase 4 additions
7. Deploy using `docs/DEPLOYMENT.md`; run the smoke test in step 6 of that guide.
8. Email: follow `docs/EMAIL-SETUP.md` and tick its three-step test.
9. Upgrade Supabase to Pro (or accept the Free-plan limits) before real families join; do the restore drill in `docs/BACKUP-AND-RECOVERY.md`.
10. Have a qualified adviser review the privacy notice and consent wording (`src/lib/strings.ts`, keys `priv.*` and `consent.*`). Bump `NOTICE_VERSION` in `src/lib/academy.ts` after any change; every parent is asked again.
11. Decide whether to grant platform ownership to your administrator account (needed only to manage several academies from `/platform`).
12. Share the academy code or invite link only with people you intend to approve; regenerate the code on the Academy page if it leaks.
