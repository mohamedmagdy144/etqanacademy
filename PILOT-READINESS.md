# Pilot readiness (honest status)

## Verdict
- **Ready now:** a controlled **internal trial** with you and 1 or 2 trusted teachers/parents using **fictional or consenting-adult test data**.
- **Not yet recommended:** entering **real children's records**. Four requirements are still open:

| Requirement before real children | Status |
|---|---|
| Real email works (confirmation and reset reach parents) | **Not done.** Needs an SMTP provider account (see `EMAIL-SETUP.md`). Until then only your own team's addresses can receive email. |
| Backups you can restore from | **Not satisfied on the Free plan.** Either upgrade to Pro (needs your approval) or export CSVs monthly and do the restore drill (`BACKUP-AND-RECOVERY.md`). |
| Privacy notice reviewed by a qualified person | **Not done.** The text is a template, not legal advice. |
| Verified on the deployed site with a real sign-in | **Not done** until the site is deployed. |

## Already satisfied (verified)
| Requirement | Evidence |
|---|---|
| Academy isolation | 127 local tests and 77 live checks (two fictional academies, rolled back): no cross-academy reads, writes, links or moves |
| Parent sees only own children | local and live tests, including another family's child, drafts and archived children |
| Teacher sees only assigned students | local and live tests |
| Private teacher observations stay private | parents and other academies read 0 rows (live); never sent to AI |
| Consent recorded | accept-once screen, stored per user and notice version (tested locally and via the server function) |
| Secrets protected | only the public key is in the site; `service_role` appears nowhere in source or build; `.env` and backups are excluded from the project zip |
| Revoked users lose access immediately | live check: a blocked parent saw 0 children at once |

## Remaining limitations
Free-plan pausing after a week of inactivity; no leaked-password check (Pro); the first real sign-in on the deployed site is unverified; no payment gateway; privacy notice is not legally reviewed.
