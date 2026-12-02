import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth, homeFor } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { LangToggle } from '../components/Layout';
import { ErrorNote } from '../components/ui';
import { passwordProblem } from '../lib/errors';
import { supabase } from '../lib/supabase';

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-box">
        <div className="auth-top"><LangToggle /></div>
        <div className="auth-brand" lang="ar">رحلتي مع القرآن</div>
        {children}
      </div>
    </div>
  );
}

export function Setup() {
  const { t } = useI18n();
  return (
    <Shell>
      <div className="card"><h1>{t('setup.title')}</h1><p>{t('setup.body')}</p></div>
    </Shell>
  );
}

export function Login() {
  const { t } = useI18n();
  const { signIn, session, profile } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session && profile) return <Navigate to={homeFor(profile.role)} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { await signIn(email.trim(), password); nav('/'); }
    catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
    finally { setBusy(false); }
  };
  return (
    <Shell>
      <form className="card" onSubmit={submit}>
        <div><h1>{t('login.title')}</h1><p className="muted">{t('login.sub')}</p></div>
        {err && <ErrorNote message={err} />}
        <div className="field"><label htmlFor="em">{t('login.email')}</label>
          <input id="em" type="email" autoComplete="email" required dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="field"><label htmlFor="pw">{t('login.password')}</label>
          <input id="pw" type="password" autoComplete="current-password" required dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        <button className="btn btn-big" disabled={busy}>{t('login.submit')}</button>
        <p className="small"><Link to="/forgot-password">{t('login.forgot')}</Link></p>
        <p className="small muted">{t('login.noaccount')} <Link to="/signup">{t('login.create')}</Link></p>
      </form>
    </Shell>
  );
}

export function Signup() {
  const { t } = useI18n();
  const { signUp } = useAuth();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState(new URLSearchParams(window.location.search).get('code') ?? '');
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    const bad = passwordProblem(password);
    if (bad) return setErr(t(bad === 'short' ? 'pw.short' : 'pw.letters'));
    setBusy(true);
    try {
      const needsConfirm = await signUp(email.trim(), password, name.trim(), code.trim());
      if (needsConfirm) setConfirm(true); else nav('/');
    } catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
    finally { setBusy(false); }
  };
  if (confirm) return <Shell><div className="card"><p>{t('signup.confirm')}</p><Link className="btn btn-line" to="/login">{t('login.submit')}</Link></div></Shell>;
  return (
    <Shell>
      <form className="card" onSubmit={submit}>
        <div><h1>{t('signup.title')}</h1><p className="muted">{t('signup.sub')}</p></div>
        {err && <ErrorNote message={err} />}
        <div className="field"><label htmlFor="nm">{t('signup.name')}</label>
          <input id="nm" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><label htmlFor="ac">{t('signup.code')}</label>
          <input id="ac" required autoComplete="off" autoCapitalize="none" spellCheck={false} dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} />
          <span className="small muted">{t('signup.codeHint')}</span></div>
        <div className="field"><label htmlFor="em">{t('login.email')}</label>
          <input id="em" type="email" required autoComplete="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="field"><label htmlFor="pw">{t('login.password')}</label>
          <input id="pw" type="password" required autoComplete="new-password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} />
          <span className="small muted">{t('signup.passhint')}</span></div>
        <p className="small muted">{t('signup.privacy')} <Link to="/privacy">{t('signup.privacyLink')}</Link></p>
        <button className="btn btn-big" disabled={busy}>{t('signup.submit')}</button>
        <p className="small muted">{t('signup.have')} <Link to="/login">{t('login.submit')}</Link></p>
      </form>
    </Shell>
  );
}

function JoinForm() {
  const { t } = useI18n();
  const { refreshProfile } = useAuth();
  const [code, setCode] = useState('');
  const [bad, setBad] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBad(false); setErr(null);
    const { data, error } = await supabase.rpc('join_academy', { p_code: code });
    if (error) return setErr(error.message);
    if (data === true) await refreshProfile(); else setBad(true);
  };
  return (
    <form className="stack" onSubmit={submit}>
      {err && <ErrorNote message={err} />}
      {bad && <p className="note note-error" role="alert">{t('pending.badCode')}</p>}
      <div className="field"><label htmlFor="jc">{t('signup.code')}</label>
        <input id="jc" required autoComplete="off" autoCapitalize="none" dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} /></div>
      <button className="btn">{t('pending.join')}</button>
    </form>
  );
}

export function Pending() {
  const { t } = useI18n();
  const { refreshProfile, signOut, profile } = useAuth();
  const nav = useNavigate();
  return (
    <Shell>
      <div className="card">
        <h1>{t('pending.title')}</h1>
        <p>{profile?.blocked ? t('pending.blocked') : profile && !profile.academy_id ? t('pending.noAcademy') : t('pending.body')}</p>
        {profile && !profile.academy_id && !profile.blocked && <JoinForm />}
        <div className="row">
          <button className="btn" onClick={async () => { await refreshProfile(); nav('/'); }}>{t('pending.check')}</button>
          <button className="btn btn-line" onClick={async () => { await signOut(); nav('/login'); }}>{t('signout')}</button>
        </div>
        <p className="small muted">{profile?.full_name}</p>
      </div>
    </Shell>
  );
}

export function ForgotPassword() {
  const { t } = useI18n();
  const { requestReset } = useAuth();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await requestReset(email.trim()); setSent(true); }
    catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
    finally { setBusy(false); }
  };
  return (
    <Shell>
      {sent ? (
        <div className="card"><p role="status">{t('forgot.sent')}</p><Link className="btn btn-line" to="/login">{t('forgot.back')}</Link></div>
      ) : (
        <form className="card" onSubmit={submit}>
          <div><h1>{t('forgot.title')}</h1><p className="muted">{t('forgot.sub')}</p></div>
          {err && <ErrorNote message={err} />}
          <div className="field"><label htmlFor="fe">{t('login.email')}</label>
            <input id="fe" type="email" required autoComplete="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <button className="btn btn-big" disabled={busy}>{t('forgot.submit')}</button>
          <p className="small"><Link to="/login">{t('forgot.back')}</Link></p>
        </form>
      )}
    </Shell>
  );
}

/** Opened from the emailed link. Supabase turns the link into a short recovery session, then we set the new password. */
export function ResetPassword() {
  const { t } = useI18n();
  const { session, loading, setNewPassword, profile } = useAuth();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  if (loading) return <Shell><div className="card" role="status">{t('loading')}</div></Shell>;
  if (!session) return <Shell><div className="card"><p role="alert">{t('reset.invalid')}</p><Link className="btn" to="/forgot-password">{t('forgot.submit')}</Link></div></Shell>;
  if (done) return <Shell><div className="card"><p role="status">{t('reset.done')}</p><button className="btn btn-big" onClick={() => nav(profile ? homeFor(profile.role) : '/')}>{t('reset.continue')}</button></div></Shell>;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    const bad = passwordProblem(pw);
    if (bad) return setErr(t(bad === 'short' ? 'pw.short' : 'pw.letters'));
    if (pw !== pw2) return setErr(t('reset.mismatch'));
    setBusy(true);
    try { await setNewPassword(pw); setDone(true); }
    catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
    finally { setBusy(false); }
  };
  return (
    <Shell>
      <form className="card" onSubmit={submit}>
        <div><h1>{t('reset.title')}</h1><p className="muted small">{t('signup.passhint')}</p></div>
        {err && <ErrorNote message={err} />}
        <div className="field"><label htmlFor="np">{t('reset.new')}</label>
          <input id="np" type="password" required autoComplete="new-password" dir="ltr" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
        <div className="field"><label htmlFor="np2">{t('reset.again')}</label>
          <input id="np2" type="password" required autoComplete="new-password" dir="ltr" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
        <button className="btn btn-big" disabled={busy}>{t('reset.submit')}</button>
      </form>
    </Shell>
  );
}
