# Quran Academy — fixed GitHub Pages package

This package is configured for the project URL:

`https://mohamedmagdy144.github.io/etqanacademy/`

## Deploy (one-time)

1. Extract this ZIP.
2. Open the repository: https://github.com/mohamedmagdy144/etqanacademy
3. Replace the repository contents with the **contents** of this extracted folder. Keep hidden files/folders, especially `.github` and `.env.production`. Do not upload the ZIP itself or put everything inside an extra folder.
4. Commit the changes to the `main` branch.
5. Open **Settings → Pages** and set **Source** to **GitHub Actions**.
6. Open **Actions** and wait for **Deploy Quran Academy to GitHub Pages** to finish with a green check.
7. Visit `https://mohamedmagdy144.github.io/etqanacademy/`.

Every future commit to `main` automatically rebuilds and republishes the site.

## Supabase note

`.env.production` contains the same Supabase project URL and browser publishable key that were already embedded in the supplied production ZIP. A Supabase publishable/anon key is intended for browser use; it is not a `service_role` secret. The app still requires the matching Supabase database schema/migrations and authentication URL allowlist to be configured. In Supabase → Authentication → URL Configuration, add:

- Site URL: `https://mohamedmagdy144.github.io/etqanacademy/`
- Redirect URL: `https://mohamedmagdy144.github.io/etqanacademy/reset-password`

This package fixes the Vite project base path, React Router basename, password-reset return URL, and GitHub Pages deep-link fallback. GitHub Actions performs the production build on GitHub; no local Node.js installation is required.
