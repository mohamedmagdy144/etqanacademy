import { Component, useEffect, useState, type ReactNode } from 'react';
import { useI18n } from '../lib/i18n';

/** Tells people when the device has no internet, so a failed save is never a mystery. */
export function OfflineBanner() {
  const { t } = useI18n();
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [justBack, setJustBack] = useState(false);
  useEffect(() => {
    const off = () => { setOnline(false); setJustBack(false); };
    const on = () => { setOnline(true); setJustBack(true); window.setTimeout(() => setJustBack(false), 4000); };
    window.addEventListener('offline', off); window.addEventListener('online', on);
    return () => { window.removeEventListener('offline', off); window.removeEventListener('online', on); };
  }, []);
  if (online && !justBack) return null;
  return <div className={`net-banner ${online ? 'net-ok' : 'net-off'}`} role="status" aria-live="polite">{online ? t('net.back') : t('net.offline')}</div>;
}

function Fallback() {
  const { t } = useI18n();
  return (
    <div className="state" role="alert" style={{ padding: 32 }}>
      <h1>{t('boundary.title')}</h1>
      <p className="muted">{t('boundary.body')}</p>
      <button className="btn" onClick={() => window.location.reload()}>{t('boundary.reload')}</button>
    </div>
  );
}

/** A screen that crashes shows a calm message instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err: unknown) { console.error('Screen crashed', err); }
  render() { return this.state.failed ? <Fallback /> : this.props.children; }
}
