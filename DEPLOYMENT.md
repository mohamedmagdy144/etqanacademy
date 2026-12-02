# Deploying the platform (Netlify or Vercel, free tier)

**Status: prepared, not deployed.** Deployment needs your own hosting account, which I cannot create or sign in to for you.
The build, single-page routing (refresh on any page works), security headers and environment handling are all configured and tested.

## What is already configured
| Item | Where |
|---|---|
| Build command and output folder | `netlify.toml` (`npm run build`, `dist`), `vercel.json` |
| Refresh / deep links (SPA routing) | `public/_redirects`, redirect rule in both config files |
| Security headers (no framing, no sniffing, strict CSP, HSTS, no search indexing) | `netlify.toml`, `vercel.json` |
| Node version | 20 |

The content-security policy only allows the site itself, Google Fonts and your Supabase project. It was tested against the real build with no violations.

## Environment variables (only two, both public by design)
| Name | Value | Where to find it |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://<project-id>.supabase.co` | Supabase → Project Settings → API |
| `VITE_SUPABASE_ANON_KEY` | the **anon / publishable** key | same page |

- The anon key is meant to be public: every table is protected by row-level security, so it cannot read anything on its own.
- **Never** put the `service_role` key in these variables or anywhere in the website. The code contains no such key (checked by search).
- **Local vs production:** locally the values live in a file called `.env` (never committed). In production you type them into the host's dashboard. You may use two separate Supabase projects (one for testing, one for real families) by giving each environment its own pair.
- The optional AI key (`ANTHROPIC_API_KEY`) is a **Supabase Edge Function secret**, never a website variable. It is not needed and AI stays off.

## Easiest route for a beginner: drag-and-drop (no GitHub needed)
1. Open the file `quran-academy-site.zip` that comes with this project and unzip it. It is the finished website, already built with your project's public address and public key.
2. In Netlify: **Add new site → Deploy manually** (or "Drag and drop") and drop the unzipped folder. You get an address like `https://random-name.netlify.app`. Refresh-safe routing and security headers travel inside the folder (`_redirects`, `_headers`).
3. Go to *Site configuration → Change site name* to pick a nicer address.
4. Do step 4 below (Supabase URL settings) and then the smoke test in step 6.
To update the site later, send me the new folder or deploy it the same way.

## Steps (Netlify with GitHub, for automatic updates)
1. Create a free account at netlify.com and a **private** GitHub repository containing this folder (without `.env`).
2. Netlify → Add new site → Import from GitHub → pick the repository. Settings are read from `netlify.toml`.
3. Site configuration → Environment variables → add the two variables above → Deploy.
4. Supabase → Authentication → URL Configuration:
   - **Site URL** = your Netlify address (for example `https://your-academy.netlify.app`).
   - **Redirect URLs** = add `https://your-academy.netlify.app/reset-password`.
5. Set up email (see `EMAIL-SETUP.md`). Without it, only members of your Supabase team can receive emails.
6. Smoke test: open the site, sign in, refresh a deep page such as `/admin/academy` (it must not show "page not found"), sign out.

Vercel works the same way (Add New → Project, framework Vite, same two variables).

## Verified here vs not verified
- Verified locally: production build, headers policy, refresh behaviour, Arabic RTL and English layouts, phone / tablet / desktop layouts, offline and error screens.
- **Not verified from this environment:** a real request from a deployed site to Supabase (the sandbox cannot reach those hosts) and real email delivery. Do the smoke test in step 6 once after deploying.

## Custom domain (when you own one)
Netlify → Domain management → Add a domain, then add the DNS records Netlify shows at your domain registrar. HTTPS certificates are issued automatically. Afterwards update Supabase **Site URL** and **Redirect URLs** to the new domain, and your email sender domain if it differs. A domain costs about USD 10 to 15 a year; it is optional for the pilot.

## HTTPS and error handling
Netlify and Vercel serve HTTPS automatically and the headers force it (HSTS). If something unexpected breaks in the browser, the app shows a calm Arabic error screen with a reload button instead of a blank page, and shows a banner when the device is offline.
