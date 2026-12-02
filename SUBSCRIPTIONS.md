# Plans, limits and subscription state

**Status:** the structure is built and enforced by the database. **No payment gateway is connected and nothing is billed.** Prices are *provisional* assumptions held in a database table, not in the code.

## Provisional plans (table `plans`)
| Code | Name | Active-student limit | Price (EGP / month) |
|---|---|---|---|
| basic | Basic / الأساسية | 50 | 399 |
| plus | Plus / المتقدمة | 150 | 699 |
| premium | Premium / المميزة | 300 | 1,199 |
Change a price or limit by editing the row (no code change). Add a plan by inserting a row.

## Per-academy state (table `academies`)
`status` = trial / active / suspended / cancelled, plus `trial_ends_at`, `current_period_end`, optional `student_limit_override` (a custom deal).
Derived state (function `academy_state`):
- **trial** or **active**: everything works.
- **grace**: the end date passed less than 7 days ago. Everything still works; the administrator sees a reminder.
- **locked**: ended more than 7 days ago, suspended or cancelled. **Reading keeps working** (families never lose access to history); **creating** students, classes, lessons and reports is refused by the database.
- Student limit: only **active** students count; archived ones do not. Adding or reactivating beyond the limit is refused.

## Who can do what
- **Academy administrator:** sees plan, limit, usage, state and the join code. Cannot change the plan.
- **Platform owner** (`/platform`, table `platform_admins`): lists all academies with usage, creates an academy (with a trial), changes plan / status / dates / limit, and attaches a signed-up account to an academy. Every platform function checks ownership inside the database.
- Granting platform ownership is a manual, deliberate step (see the final report). It is **not** granted to anyone yet.

## Trial and renewal
A new academy starts as a **trial** (30 days by default; the pilot academy has 90). To renew: the platform owner sets status `active` and a new `current_period_end`. Renewal is manual until a payment gateway is chosen and approved.

## Not built (needs your decision)
Payment gateway, invoices, automatic renewal, reminder emails, plan self-service. Choose a provider that supports Egypt (card and local wallets) before building.
