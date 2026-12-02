import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { NOTICE_VERSION } from '../lib/academy';
import { useI18n } from '../lib/i18n';
import { ErrorNote } from '../components/ui';
import { LangToggle } from '../components/Layout';
import type { StrKey } from '../lib/strings';

const SECTIONS: [StrKey, StrKey][] = [
  ['priv.h1', 'priv.p1'], ['priv.h2', 'priv.p2'], ['priv.h3', 'priv.p3'], ['priv.h4', 'priv.p4'], ['priv.h5', 'priv.p5'], ['priv.h6', 'priv.p6'],
];

export function PrivacyText() {
  const { t } = useI18n();
  return (
    <div className="stack">
      {SECTIONS.map(([h, p]) => <section key={h}><h2 style={{ fontSize: 18 }}>{t(h)}</h2><p>{t(p)}</p></section>)}
      <p className="small muted">{t('priv.legal')}</p>
    </div>
  );
}

/** Public page: it contains only the notice text, never any data. */
export function Privacy() {
  const { t } = useI18n();
  return (
    <div className="auth">
      <div className="auth-box" style={{ maxWidth: 680 }}>
        <div className="auth-top"><LangToggle /></div>
        <article className="card">
          <h1>{t('priv.title')}</h1>
          <PrivacyText />
          <Link className="btn btn-line" to="/login">{t('priv.back')}</Link>
        </article>
      </div>
    </div>
  );
}

/** Shown once to every parent (and again when NOTICE_VERSION changes). Records the acceptance in the database. */
export function ConsentScreen({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const accept = async () => {
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc('accept_notice', { p_version: NOTICE_VERSION });
    setBusy(false);
    if (error) setErr(error.message); else onDone();
  };
  return (
    <div className="auth">
      <div className="auth-box" style={{ maxWidth: 680 }}>
      <article className="card">
        <h1>{t('consent.title')}</h1>
        <p className="muted">{t('consent.lead')}</p>
        <PrivacyText />
        {err && <ErrorNote message={err} />}
        <label className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
          <input type="checkbox" style={{ width: 24, minHeight: 24, flex: 'none' }} checked={ok} onChange={(e) => setOk(e.target.checked)} />
          <span>{t('consent.check')}</span>
        </label>
        <button className="btn btn-big" disabled={!ok || busy} onClick={accept}>{t('consent.accept')}</button>
      </article>
      </div>
    </div>
  );
}
