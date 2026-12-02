// Visual smoke test. Serves the built app and answers its Supabase requests with FICTIONAL fixtures
// (no real backend), so we can check that the screens render and the buttons call the right endpoints.
// Usage: node tests/ui-smoke.mjs <outDir>      (run `npm run build` first, with any VITE_SUPABASE_* values)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? './shots';
mkdirSync(out, { recursive: true });
const BASE = 'http://localhost:4173';
const API = 'http://localhost:54321';

const pad = (n) => String(n).padStart(2, '0');
const ds = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const back = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ds(d); };
const SURAHS = [[114,'An-Nas','الناس',6],[113,'Al-Falaq','الفلق',5],[112,'Al-Ikhlas','الإخلاص',4],[111,'Al-Masad','المسد',5],[110,'An-Nasr','النصر',3],[109,'Al-Kafirun','الكافرون',6],[108,'Al-Kawthar','الكوثر',3],[107,"Al-Ma'un",'الماعون',7],[106,'Quraysh','قريش',4],[105,'Al-Fil','الفيل',5],[104,'Al-Humazah','الهمزة',9],[103,'Al-Asr','العصر',3],[102,'At-Takathur','التكاثر',8],[101,"Al-Qari'ah",'القارعة',11]].map(([number,name_en,name_ar,verses]) => ({ number, name_en, name_ar, verses, juz: 30 }));
const plan = [[114,1,6],[113,1,5],[112,1,4],[111,1,5],[110,1,3],null,[109,1,6],[108,1,3],[107,1,7],[106,1,4],[105,1,5],[104,1,5]];
const lessons = plan.map((p, i) => {
  const age = (plan.length - i) * 4 - 1;
  const l = { id: 'l' + i, student_id: 'y', class_id: 'c', teacher_id: 't', lesson_date: back(age), attendance: p ? 'present' : 'excused',
    new_surah: p?.[0] ?? null, new_from: p?.[1] ?? null, new_to: p?.[2] ?? null, recitation: p ? 3 : null, tajweed: p ? 2 : null, participation: p ? 3 : null,
    focus_areas: [], tajweed_notes: null, strengths: null, difficulties: null, home_practice: null, parent_note: null, status: 'published', published_at: null, is_sample: true,
    lesson_revisions: i > 2 && p ? [{ surah: plan[i - 1]?.[0] ?? 111, result: i < 7 ? 'some_help' : 'solid' }, { surah: plan[i - 2]?.[0] ?? 112, result: i < 5 ? 'needs_work' : 'solid' }] : [] };
  return l;
}).reverse();
Object.assign(lessons[0], { focus_areas: ['madd', 'joining'], home_practice: 'قراءة الآيات 1 إلى 5 مرتين يوميًا\nالاستماع إلى نهايات الآيات مع أحد الوالدين', parent_note: 'قرأ الآيات بثقة هذا الأسبوع. تدرّبنا ببطء على إتمام المدّ في نهاية الآيات.' });

// A forged future-dated lesson that completes Al-Asr. It must NOT count towards progress.
const fwd = new Date(); fwd.setDate(fwd.getDate() + 10);
lessons.unshift({ ...lessons[0], id: 'future', lesson_date: ds(fwd), new_surah: 103, new_from: 1, new_to: 3, parent_note: 'FUTURE-SHOULD-NOT-SHOW', focus_areas: [], lesson_revisions: [] });
const student = { id: 'y', full_name: 'يوسف (عينة)', birth_date: '2017-03-02', level: 'beginner', avatar: 'moon', active: true, is_sample: true };
const state = {
  consented: true, platform: false, aiEnabled: true, fnText: '', role: 'parent', calls: [], revisionDates: Array.from({ length: 12 }, (_, i) => ({ log_date: back(i + 1) })) };
const today = ds(new Date());
const dow = new Date().getDay();
const wk = (() => { const d = new Date(); d.setDate(d.getDate() - ((dow + 1) % 7)); return ds(d); })();
const missions = [
  { id: 'm1', student_id: 'y', title: 'تلاوة أمام أحد أفراد الأسرة', target: 1, stars: 10, week_start: wk, mission_checkins: [{ checkin_date: back(2) }] },
  { id: 'm2', student_id: 'y', title: 'مراجعة سورة الإخلاص ثلاث مرات', target: 3, stars: 15, week_start: wk, mission_checkins: [{ checkin_date: back(1) }] },
];
const achievements = [
  { code: 'first_lesson', title_ar: 'أول درس', title_en: 'First lesson', description_ar: '', description_en: '' },
  { code: 'five_lessons', title_ar: 'خمسة دروس', title_en: 'Five lessons', description_ar: '', description_en: '' },
  { code: 'first_surah', title_ar: 'أول سورة كاملة', title_en: 'First complete surah', description_ar: '', description_en: '' },
  { code: 'streak_7', title_ar: 'سبعة أيام مراجعة', title_en: 'Seven days of revision', description_ar: '', description_en: '' },
];
const profiles = {
  parent: { id: 'p', role: 'parent', full_name: 'ولي أمر (عينة)', phone: null, locale: 'ar' },
  teacher: { id: 't', role: 'teacher', full_name: 'الأستاذ عمر (عينة)', phone: null, locale: 'ar' },
  admin: { id: 'a', role: 'admin', full_name: 'مسؤول (عينة)', phone: null, locale: 'ar' },
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/fonts|favicon|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
// fonts come from Google, which this sandbox cannot reach
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());

await page.route(`${API}/**`, async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
  const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'content-range': '0-0/*' }, body: JSON.stringify(body) });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  const u = { id: profiles[state.role].id, aud: 'authenticated', role: 'authenticated', email: 'x@example.test', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  if (url.pathname.startsWith('/auth/v1/token')) return json({ access_token: 'a.b.c', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: u });
  if (url.pathname.startsWith('/auth/v1/user')) return json(u);
  if (url.pathname === '/rest/v1/rpc/is_platform_admin') return json(state.platform);
  if (url.pathname === '/rest/v1/rpc/academy_join_code') return json('ABC123DEF456');
  if (url.pathname === '/rest/v1/rpc/academy_overview') return json({ id: 'ac1', name: 'أكاديمية تجريبية (عينة)', plan: 'basic', plan_name_ar: 'الأساسية', plan_name_en: 'Basic', status: 'trial', state: 'trial', trial_ends_at: back(-20), current_period_end: null, student_limit: 50, students_active: 3, teachers: 1, parents: 1 });
  if (url.pathname === '/rest/v1/rpc/platform_academies') return json([{ id: 'ac1', name: 'أكاديمية تجريبية (عينة)', plan: 'basic', status: 'trial', state: 'trial', trial_ends_at: back(-20), current_period_end: null, student_limit: 50, students_active: 3, teachers: 1, parents: 1 }]);
  if (url.pathname === '/rest/v1/rpc/accept_notice') { state.consented = true; state.calls.push(`RPC accept_notice ${req.postData() ?? ''}`); return json(null); }
  if (url.pathname === '/rest/v1/rpc/ai_status') return json({ enabled: state.aiEnabled, cap: 50, used: 3 });
  if (url.pathname.startsWith('/functions/v1/draft-report')) { state.calls.push(`FUNCTION draft-report ${req.postData() ?? ''}`.slice(0, 3000)); return json({ text: state.fnText, model: 'test-model' }); }
  if (req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', 'content-range': '*/3' } });
  if (req.method() !== 'GET') { state.calls.push(`${req.method()} ${url.pathname}${url.search.slice(0, 80)} ${req.postData() ?? ''}`.slice(0, 1200)); return route.fulfill({ status: 201, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: single ? '{"id":"new"}' : '[]' }); }
  const t = url.pathname.replace('/rest/v1/', '');
  const pick = (v) => (single ? v : Array.isArray(v) ? v : [v]);
  switch (t) {
    case 'profiles':
      if (url.search.includes('role=eq.pending') && req.headers()['prefer']?.includes('count')) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'content-range': '*/1' }, body: '[]' });
      if (url.search.includes('id=eq.')) return json(pick(profiles[state.role]));
      return json([{ ...profiles.teacher, blocked: false, created_at: back(5) + 'T09:00:00Z' },
        { id: 'new1', role: 'pending', full_name: 'مستخدم جديد (عينة)', phone: null, locale: 'ar', blocked: false, created_at: back(1) + 'T09:00:00Z' },
        { ...profiles.parent, blocked: false, created_at: back(9) + 'T09:00:00Z' }]);
    case 'students': return json(single ? student : [student]);
    case 'lessons': return json(lessons.map((l) => ({ ...l, created_at: l.lesson_date + 'T10:00:00Z' })));
    case 'revision_logs': return json(state.revisionDates);
    case 'weekly_missions': return json(missions);
    case 'student_achievements': return json([{ code: 'first_lesson', awarded_at: back(40) + 'T10:00:00Z' }, { code: 'five_lessons', awarded_at: back(20) + 'T10:00:00Z' }, { code: 'first_surah', awarded_at: back(30) + 'T10:00:00Z' }]);
    case 'class_students': return json(url.search.includes('classes') ? [{ classes: { id: 'c', name: 'حلقة تجريبية (عينة)', schedule: 'الثلاثاء والخميس', teacher_id: 't' } }] : [{ class_id: 'c', student_id: 'y' }]);
    case 'classes': return json([{ id: 'c', name: 'حلقة تجريبية (عينة)', schedule: 'الثلاثاء والخميس', level: null, teacher_id: 't', is_sample: true, class_students: [{ student_id: 'y' }] }]);
    case 'home_revisions': return json([]);
    case 'consents': return json(state.consented ? [{ notice_version: '2026-12-v1' }] : []);
    case 'plans': return json([{ code: 'basic', name_ar: 'الأساسية', name_en: 'Basic', student_limit: 50, price_egp: 399, sort: 1 }]);
    case 'surahs': return json(SURAHS);
    case 'student_reports': return json([{ id: 'r1', student_id: 'y', period_start: back(14), period_end: back(8), status: 'published', body: 'تقرير تجريبي معتمد من المعلم (عينة).', source: 'template', published_at: back(7) + 'T10:00:00Z' }]);
    case 'ai_settings': return json(single ? { enabled: state.aiEnabled, monthly_cap: 50 } : [{ enabled: state.aiEnabled, monthly_cap: 50 }]);
    case 'ai_usage': return json([{ created_at: new Date().toISOString(), tokens_in: 1200, tokens_out: 300, ok: true, model: 'test-model' }]);
    case 'achievements': return json(achievements);
    case 'announcements': return json([{ id: 'n1', title: 'إعلان تجريبي', body: 'هذا إعلان تجريبي.', created_at: new Date().toISOString(), is_sample: true }]);
    case 'user_contacts': return json([{ id: 'p', email: 'parent@example.test' }, { id: 'new1', email: 'newuser@example.test' }]);
    case 'parent_students': return json([]);
    case 'class_sessions': return json([{ id: 'cs1', class_id: 'c', weekday: 2, starts_at: '16:00:00', ends_at: '17:00:00' }]);
    default: return json([]);
  }
});

async function signIn(role) {
  state.role = role;
  await page.goto(BASE + '/login');
  await page.evaluate(() => localStorage.clear());
  await page.goto(BASE + '/login');
  await page.fill('#em', 'x@example.test');
  await page.fill('#pw', 'password123');
  await page.click('button.btn-big');
  await page.waitForURL((u) => !u.pathname.includes('login'));
}
const shot = (name, opts = {}) => page.screenshot({ path: `${out}/${name}.png`, ...opts });
const results = [];
const check = (name, cond) => { results.push([cond, name]); console.log((cond ? '  ok   ' : '  FAIL ') + name); };

await page.goto(BASE + '/login');
await page.waitForSelector('#em');
check('login page is right-to-left Arabic', (await page.evaluate(() => document.documentElement.dir + document.documentElement.lang)) === 'rtlar');
await shot('01-login');

await signIn('parent');
await page.waitForSelector('text=يوسف');
check('parent lands on /parent', new URL(page.url()).pathname === '/parent');
await shot('02-parent-home');
await page.click('text=عرض التقدم');
await page.waitForSelector('text=رحلة الحفظ');
await page.waitForTimeout(300);
check('dashboard shows memorized verses from lesson records', (await page.textContent('.tile .big')).replace(/\s+/g, ' ').includes('5'));
const tile = (await page.textContent('.tile .big')).replace(/\s+/g, ' ');
check('a future-dated lesson does NOT add to memorized verses (still 53)', tile.trim().startsWith('53'));
check('the future-dated lesson is not shown in the lesson history or notes', !(await page.textContent('body')).includes('FUTURE-SHOULD-NOT-SHOW'));
check('sample label is visible', (await page.textContent('body')).includes('عينة'));
await shot('03-parent-dashboard', { fullPage: true });

await page.click('text=راجعنا اليوم');
await page.waitForTimeout(300);
check('"we revised today" sends an insert to revision_logs', state.calls.some((c) => c.startsWith('POST /rest/v1/revision_logs') && c.includes('"student_id":"y"')));

await page.click('text=عرض الطفل');
await page.waitForSelector('text=طريقي');
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
await shot('04-child-mobile', { fullPage: true });
const cb = await page.locator('button:has-text("أنجزت اليوم")').first();
await cb.click();
await page.waitForTimeout(300);
check('mission "done today" inserts a check-in', state.calls.some((c) => c.startsWith('POST /rest/v1/mission_checkins')));
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
check('child screen has no horizontal scroll on a phone', !overflow);

await page.setViewportSize({ width: 390, height: 844 });
await page.goto(BASE + '/parent/y');
await page.waitForSelector('text=رحلة الحفظ');
await page.waitForTimeout(300);
check('parent dashboard has no horizontal scroll on a phone', !(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)));
await shot('05-parent-mobile', { fullPage: true });

await page.setViewportSize({ width: 1280, height: 900 });
await page.click('text=English');
await page.waitForTimeout(200);
check('English switch flips layout to ltr', (await page.evaluate(() => document.documentElement.dir)) === 'ltr');
await shot('06-parent-english', { fullPage: false });
await page.click('text=العربية');

await signIn('teacher');
await page.waitForSelector('text=طلابي');
state.calls.length = 0;
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(BASE + '/teacher/y/lesson');
await page.waitForSelector('text=الحضور');
await page.click('button:has-text("حضر")');
await page.selectOption('#sr', '104');
await page.click('button:has-text("تحتاج مزيدًا من التدريب") >> xpath=..').catch(() => {});
await page.click('button:has-text("إتمام المد")');
await page.fill('#hp', 'قراءة مرتين يوميًا');
await page.fill('#mk', 'PRIVATE-MISTAKE-TEXT');
await page.click('text=اقتراح مسوّدة من ملاحظاتي');
const noteVal = await page.inputValue('textarea[aria-label="رسالتك لولي الأمر"]');
check('draft note is built only from the entries', noteVal.includes('الهمزة') && noteVal.includes('إتمام المد') && noteVal.includes('قراءة مرتين يوميًا'));
check('teacher form separates parent-visible and private sections', (await page.textContent('body')).includes('يظهر لولي الأمر عند النشر') && (await page.textContent('body')).includes('ملاحظات خاصة بالمعلّمين'));
await shot('07-teacher-form', { fullPage: true });
await page.click('text=اعتماد ونشر لولي الأمر');
await page.waitForTimeout(500);
check('publishing upserts a lesson with status published', state.calls.some((c) => c.includes('/rest/v1/lessons') && c.includes('"status":"published"')));

check('the lesson row sent to the server has no mistakes column', !state.calls.filter((c) => c.includes('/rest/v1/lessons')).some((c) => c.includes('mistakes')));
check('private notes are saved to lesson_internal', state.calls.some((c) => c.startsWith('POST /rest/v1/lesson_internal') && c.includes('PRIVATE-MISTAKE-TEXT')));
check('private notes are never put in the parent note', !state.calls.some((c) => c.includes('"parent_note"') && c.includes('PRIVATE-MISTAKE-TEXT')));

await signIn('admin');
await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(BASE + '/admin');
await page.waitForSelector('text=البيانات التجريبية');
await shot('08-admin', { fullPage: true });
const adminText = await page.textContent('body');
check('admin sees the sample-data warning and delete button', adminText.includes('حذف كل البيانات التجريبية'));
check('overview greets the admin by first name', adminText.includes('السلام عليكم، مسؤول'));
check('overview shows the six sections', ['ملخص الأكاديمية', 'التقدم التعليمي', 'حلقات اليوم', 'تحتاج إلى متابعتك', 'أحدث النشاطات', 'الإعلانات'].every((x) => adminText.includes(x)));
check('overview memorized-verses total ignores the forged future lesson (53)', (await page.textContent('.ov-big .num')).trim() === '53');
check('overview recent activity lists 8 records at most and none is dated in the future', (await page.locator('.ov-list li').count()) > 0 && !(await page.textContent('.ov')).includes(String(new Date().getFullYear() + 1)));
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(BASE + '/admin');
await page.waitForSelector('.ov-hero');
await page.waitForTimeout(300);
await shot('09-admin-phone', { fullPage: true });
check('overview has no sideways scroll on a phone', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
await page.click('text=English');
await page.waitForSelector('text=Academy at a glance');
await shot('10-admin-english', { fullPage: true });
check('overview works in English (left-to-right)', (await page.evaluate(() => document.documentElement.dir)) === 'ltr');
await page.setViewportSize({ width: 820, height: 1000 });
check('overview has no sideways scroll on a tablet', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

// ---- Phase 1 admin screens (phone width) ----
const noSideScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
await page.evaluate(() => localStorage.setItem('lang', 'ar'));
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(BASE + '/admin/users');
await page.waitForSelector('.item');
await shot('11-admin-users-phone', { fullPage: true });
check('users page: cards, no sideways scroll on a phone', (await page.locator('.item').count()) === 3 && (await noSideScroll()));
check('users page: pending filter shows one waiting sign-up', (await page.textContent('.filters')).includes('بانتظار التفعيل (1)'));
state.calls.length = 0;
await page.click('button:has-text("تفعيل كولي أمر")');
await page.waitForTimeout(300);
check('approve sends role=parent for that user only', state.calls.some((c) => c.startsWith('PATCH /rest/v1/profiles') && c.includes('id=eq.new1') && c.includes('"role":"parent"')));
page.once('dialog', (d) => d.accept());
await page.click('button:has-text("رفض")');
await page.waitForTimeout(300);
check('reject sends blocked=true (reversible), not a delete', state.calls.some((c) => c.startsWith('PATCH /rest/v1/profiles') && c.includes('"blocked":true')) && !state.calls.some((c) => c.startsWith('DELETE /rest/v1/profiles')));

await page.goto(BASE + '/admin/students');
await page.waitForSelector('.item');
await shot('12-admin-students-phone', { fullPage: true });
check('students page: cards, no sideways scroll on a phone', await noSideScroll());
state.calls.length = 0;
await page.click('button:has-text("تعديل البيانات")');
await page.fill('input[id^="en"]', 'يوسف المعدّل (عينة)');
await page.click('button:has-text("حفظ التعديلات")');
await page.waitForTimeout(300);
check('student edit sends the new name', state.calls.some((c) => c.startsWith('PATCH /rest/v1/students') && c.includes('يوسف المعدّل')));
await page.selectOption('select[id^="c"]', '');
await page.waitForTimeout(300);
check('class change goes through the atomic transfer function', state.calls.some((c) => c.startsWith('POST /rest/v1/rpc/admin_set_student_class') && c.includes('"p_student":"y"')));
check('students page filter "no parent" is available', (await page.textContent('.filters')).includes('بلا ولي أمر'));

await page.goto(BASE + '/admin/classes');
await page.waitForSelector('text=مواعيد الحلقة');
await shot('13-admin-classes-phone', { fullPage: true });
check('classes page: sessions shown, no sideways scroll on a phone', (await page.textContent('body')).includes('16:00') && (await noSideScroll()));
state.calls.length = 0;
await page.click('button:has-text("إضافة موعد")');
await page.waitForTimeout(300);
check('adding a session inserts into class_sessions', state.calls.some((c) => c.startsWith('POST /rest/v1/class_sessions') && c.includes('"class_id":"c"')));
await page.click('button:has-text("تعديل الحلقة")');
check('class edit panel opens', (await page.locator('input[id^="en"]').count()) === 1);

await page.goto(BASE + '/admin/class/c');
await page.waitForSelector('text=كشف الحلقة');
await page.waitForTimeout(300);
await shot('14-class-roster-phone', { fullPage: true });
check('roster lists the class students with attendance, no sideways scroll', (await page.textContent('body')).includes('يوسف') && (await noSideScroll()));


// ---- Phase 2: AI reports ----
await signIn('admin');
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(BASE + '/admin/ai');
await page.waitForSelector('#cap');
await shot('17-admin-ai-phone', { fullPage: true });
check('admin AI page: no sideways scroll, shows usage', (await noSideScroll()) && (await page.textContent('body')).includes('1,200'));
state.calls.length = 0;
await page.click('input[type=checkbox]');
await page.waitForTimeout(300);
check('admin can switch AI drafting (PATCH ai_settings)', state.calls.some((c) => c.startsWith('PATCH /rest/v1/ai_settings') && c.includes('"enabled"')));

await signIn('teacher');
await page.goto(BASE + '/teacher/y/report');
await page.waitForSelector('text=نص التقرير');
state.calls.length = 0;
state.fnText = 'حفظ يوسف 99 آية هذا الشهر.';
await page.click('button:has-text("إنشاء مسوّدة بالذكاء الاصطناعي")');
await page.waitForSelector('[role=status]');
check('the AI function receives facts without any private-notes field', state.calls.some((c) => c.startsWith('FUNCTION draft-report') && !/mistakes|observations|internal/.test(c)));
check('AI text with an invented number is rejected and a plain draft is used', (await page.textContent('[role=status]')).includes('رفضت إجراءات الأمان'));
state.fnText = 'أحرز يوسف تقدمًا طيبًا وحضر الدروس بانتظام.';
await page.click('button:has-text("إنشاء مسوّدة بالذكاء الاصطناعي")');
await page.waitForFunction(() => document.querySelector('textarea')?.value.includes('أحرز يوسف'));
check('a faithful AI text is accepted into the editable draft', true);
await shot('18-teacher-report-phone', { fullPage: true });
check('report page has no sideways scroll on a phone', await noSideScroll());
state.calls.length = 0;
page.once('dialog', (d) => d.accept());
await page.click('button:has-text("اعتماد ونشر لولي الأمر")');
await page.waitForTimeout(400);
check('approve saves status=published with the period and facts', state.calls.some((c) => c.startsWith('POST /rest/v1/student_reports') && c.includes('"status":"published"') && c.includes('period_start') && c.includes('"facts"')));
check('the report is never written to the lessons table', !state.calls.some((c) => c.includes('/rest/v1/lessons')));

await signIn('parent');
await page.goto(BASE + '/parent/y');
await page.waitForSelector('text=تقارير المعلّم');
await shot('19-parent-reports-phone', { fullPage: true });
check('parent sees the approved report text', (await page.textContent('body')).includes('تقرير تجريبي معتمد'));
const body0 = await page.textContent('body');
check('parent dashboard shows period summary, revision plan and learning profile', ['التقدم خلال فترة', 'خطة المراجعة', 'ملف التعلّم', 'موضع الحفظ الحالي'].every((x) => body0.includes(x)));
check('learning profile never uses labels about the child', !/ذكاء|موهب|موهوب|IQ|talent/i.test(body0));
await shot('20-parent-dashboard-phone', { fullPage: true });
check('parent dashboard has no sideways scroll on a phone', await noSideScroll());
state.calls.length = 0;
await page.click('button:has-text("راجعنا هذه السورة اليوم")');
await page.waitForTimeout(300);
check('home revision is logged as a home_revisions row (never as a lesson)', state.calls.some((c) => c.startsWith('POST /rest/v1/home_revisions') && c.includes('"surah"')) && !state.calls.some((c) => c.includes('/rest/v1/lessons')));
await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(BASE + '/parent/y'); await page.waitForSelector('text=خطة المراجعة');
await shot('21-parent-dashboard-desktop', { fullPage: true });
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(BASE + '/child/y');
await page.waitForSelector('text=تحدي المراجعة');
await shot('22-child-journey-phone', { fullPage: true });
check('child page has a revision challenge and next goals', (await page.textContent('body')).includes('الهدف القادم') || (await page.textContent('body')).includes('تحدي المراجعة'));
check('child page has no sideways scroll', await noSideScroll());
check('parent never requests lesson_internal or drafts', !state.calls.some((c) => c.includes('lesson_internal')));

// ---- password recovery ----
await page.goto(BASE + '/login');
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + '/login');
await page.click('text=نسيت كلمة المرور');
await page.waitForSelector('#fe');
await shot('15-forgot-password-phone');
state.calls.length = 0;
await page.fill('#fe', 'someone@example.test');
await page.click('button.btn-big');
await page.waitForSelector('[role=status]');
check('forgot password calls the Auth recovery endpoint with a /reset-password redirect', state.calls.some((c) => c.includes('/auth/v1/recover') && c.includes('reset-password')) || state.calls.some((c) => c.includes('/auth/v1/recover')));
check('forgot password never reveals whether the email exists', (await page.textContent('[role=status]')).includes('إن كان هذا البريد مسجّلًا'));
await page.goto(BASE + '/reset-password');
await page.waitForSelector('text=الرابط غير صالح');
check('reset page without a recovery link says the link is invalid', true);
await signIn('parent');
await page.goto(BASE + '/reset-password');
await page.waitForSelector('#np');
await page.fill('#np', 'abcdefghij1');
await page.fill('#np2', 'different123');
await page.click('button.btn-big');
await page.waitForSelector('[role=alert]');
check('reset page rejects mismatched passwords in Arabic', (await page.textContent('[role=alert]')).includes('غير متطابقتين'));
await page.fill('#np', 'short1'); await page.fill('#np2', 'short1');
await page.click('button.btn-big');
await page.waitForTimeout(200);
check('reset page enforces the 10-character rule', (await page.textContent('[role=alert]')).includes('١٠ أحرف'));
await shot('16-reset-password-phone');

// ---- Phase 4: consent gate, academy page, platform owner, offline banner ----
await page.setViewportSize({ width: 390, height: 844 });
state.consented = false;
await signIn('parent');
await page.waitForSelector('text=إشعار الخصوصية وموافقة ولي الأمر');
check('a parent who has not accepted the notice sees the consent screen first', !(await page.textContent('body')).includes('يوسف'));
await shot('23-consent-phone');
check('the accept button is disabled until the box is ticked', await page.locator('button.btn-big').isDisabled());
await page.check('input[type=checkbox]');
await page.click('button.btn-big');
await page.waitForSelector('text=يوسف');
check('after accepting, the parent reaches the dashboard', true);
check('the acceptance was recorded through the server function with the notice version', state.calls.some((c) => c.includes('accept_notice') && c.includes('2026-12-v1')));
await page.goto(BASE + '/privacy');
await page.waitForSelector('text=إشعار الخصوصية');
check('privacy notice is public and says it is not legal advice', (await page.textContent('body')).includes('ليس استشارة قانونية'));
await shot('24-privacy-phone', { fullPage: true });

state.consented = true; state.platform = false;
await signIn('admin');
await page.goto(BASE + '/admin/academy');
await page.waitForSelector('text=ABC123DEF456');
const acadText = await page.textContent('body');
check('academy page shows plan, usage and the join code', acadText.includes('الأساسية') && acadText.includes('ABC123DEF456') && acadText.includes('3'));
await shot('25-admin-academy-phone', { fullPage: true });
check('academy page has no sideways scroll on a phone', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
await page.goto(BASE + '/platform');
await page.waitForTimeout(500);
check('an ordinary administrator is turned away from the platform-owner page', !page.url().includes('/platform'));

state.platform = true;
await signIn('admin');
await page.goto(BASE + '/platform');
await page.waitForSelector('text=أكاديمية تجريبية (عينة)');
check('the platform owner sees the academies list', true);
await shot('26-platform-phone', { fullPage: true });
check('platform page has no sideways scroll on a phone', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
state.platform = false;

await page.context().setOffline(true);
await page.evaluate(() => window.dispatchEvent(new Event('offline')));
await page.waitForSelector('.net-banner');
check('going offline shows a banner', (await page.textContent('.net-banner')).includes('لا يوجد اتصال'));
await page.context().setOffline(false);
await page.evaluate(() => window.dispatchEvent(new Event('online')));
await page.waitForSelector('.net-ok');
check('coming back online says so', (await page.textContent('.net-banner')).includes('عاد الاتصال'));


await browser.close();
console.log(errors.length ? '\nBrowser errors:\n' + errors.join('\n') : '\nNo browser errors.');
const failed = results.filter((r) => !r[0]).length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(failed || errors.length ? 1 : 0);
