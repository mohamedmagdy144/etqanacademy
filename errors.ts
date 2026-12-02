import type { StrKey } from './strings';

/** Known database / auth messages -> a translated string key. First match wins. */
const RULES: [RegExp, StrKey][] = [
  [/students_name_birth_unique|duplicate key[^\n]*"students_/i, 'err.dupStudent'],
  [/class_students_one_class|class_students_pkey/i, 'err.oneClass'],
  [/parent_students_pkey|duplicate key.*parent_students/i, 'err.dupLink'],
  [/class_sessions_class_id_weekday_starts_at_key|duplicate key.*class_sessions/i, 'err.dupSession'],
  [/class_sessions.*check|ends_at/i, 'err.badSession'],
  [/last administrator cannot be (demoted|blocked)/i, 'err.lastAdminDemote'],
  [/last administrator cannot be deleted/i, 'err.lastAdminDelete'],
  [/only an administrator can change a role/i, 'err.adminOnly'],
  [/class teacher must be an active teacher/i, 'err.teacherInactive'],
  [/future|in the future|cannot be later than today/i, 'err.futureDate'],
  [/row-level security|permission denied|not authori[sz]ed|42501/i, 'err.denied'],
  [/invalid login credentials/i, 'err.badLogin'],
  [/email not confirmed/i, 'err.notConfirmed'],
  [/user already registered|already been registered/i, 'err.emailTaken'],
  [/password should be at least|password.*(weak|short|too)/i, 'err.weakPassword'],
  [/same password|different from the old password/i, 'err.samePassword'],
  [/rate limit|too many requests|over_email_send_rate_limit|security purposes/i, 'err.rateLimit'],
  [/failed to fetch|networkerror|network request failed|load failed/i, 'err.network'],
  [/jwt expired|session.*(missing|expired)|auth session missing/i, 'err.session'],
  [/unable to validate email|invalid email/i, 'err.badEmail'],
  [/student not found/i, 'err.notFound'],
  [/home_revisions_student_id_surah_revised_on_key|duplicate key[^\n]*home_revisions/i, 'err.dupHome'],
  [/has not been taught yet/i, 'err.notTaught'],
  [/subscription is not active/i, 'err.subscription'],
  [/student limit of the plan/i, 'err.studentLimit'],
  [/same academy|belong to the same/i, 'err.otherAcademy'],
  [/cannot be moved to another academy|cannot change its academy/i, 'err.moveAcademy'],
  [/AI drafting is turned off/i, 'rep.aiOff'],
  [/monthly AI limit/i, 'rep.aiLimit'],
  [/Too many AI drafts/i, 'rep.aiLimit'],
  [/period_end|student_reports_check|student_reports.*check/i, 'err.futureDate'],
];

export function errorKey(message: string): StrKey | null {
  for (const [re, key] of RULES) if (re.test(message)) return key;
  return null;
}

/** Password rule used on sign-up and reset (the database/Auth settings should match; see README). */
export function passwordProblem(pw: string): 'short' | 'letters' | null {
  if (pw.length < 10) return 'short';
  if (!/[A-Za-z؀-ۿ]/.test(pw) || !/[0-9٠-٩]/.test(pw)) return 'letters';
  return null;
}
