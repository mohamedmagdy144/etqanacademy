import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, configured } from './supabase';
import type { Profile, Role } from './types';

interface Auth {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  /** True for the platform owner (can manage academies). Checked by the database, not the page. */
  isPlatform: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  /** Returns true when the person must confirm their email before signing in. */
  signUp: (email: string, password: string, fullName: string, joinCode: string) => Promise<boolean>;
  /** Sends the password-reset email. The link returns to /reset-password. */
  requestReset: (email: string) => Promise<void>;
  setNewPassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}
const Ctx = createContext<Auth | null>(null);

export const homeFor = (role: Role | undefined) =>
  role === 'admin' ? '/admin' : role === 'teacher' ? '/teacher' : role === 'parent' ? '/parent' : '/pending';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(configured);
  const [isPlatform, setIsPlatform] = useState(false);

  const loadProfile = useCallback(async (uid: string | undefined) => {
    if (!uid) { setProfile(null); setIsPlatform(false); return; }
    const { data } = await supabase.from('profiles').select('id, role, full_name, phone, locale, blocked, academy_id').eq('id', uid).maybeSingle();
    const p = (data as Profile | null) ?? null;
    // A blocked account is treated like a pending one: it can sign in but sees nothing.
    setProfile(p && p.blocked ? { ...p, role: 'pending' } : p);
    if (p && !p.blocked && p.role !== 'pending') {
      const r = await supabase.rpc('is_platform_admin');
      setIsPlatform(r.data === true);
    } else setIsPlatform(false);
  }, []);

  useEffect(() => {
    if (!configured) return;
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadProfile(data.session?.user.id);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      // Defer the database call: calling Supabase inside this callback can deadlock the client.
      setTimeout(() => { void loadProfile(s?.user.id); }, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const value: Auth = {
    session, profile, loading, isPlatform,
    signIn: async (email, password) => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    },
    signUp: async (email, password, fullName, joinCode) => {
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName, join_code: joinCode } } });
      if (error) throw error;
      return !data.session;
    },
    requestReset: async (email) => {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}reset-password` });
      if (error) throw error;
    },
    setNewPassword: async (password) => {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
    },
    signOut: async () => { await supabase.auth.signOut(); setProfile(null); setIsPlatform(false); },
    refreshProfile: () => loadProfile(session?.user.id),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside provider');
  return c;
}
