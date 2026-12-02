import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';
import { useI18n } from './i18n';
import type { Achievement, Surah } from './types';

interface Ref {
  surahs: Surah[];
  achievements: Achievement[];
  surahName: (n: number) => string;
  surah: (n: number) => Surah | undefined;
}
const Ctx = createContext<Ref>({ surahs: [], achievements: [], surahName: (n) => String(n), surah: () => undefined });

/** Loads the reference lists (surahs, badge definitions) once after sign-in. */
export function RefProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { lang } = useI18n();
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [achievements, setAchievements] = useState<Achievement[]>([]);

  useEffect(() => {
    if (!session) return;
    void supabase.from('surahs').select('*').order('number').then(({ data }) => setSurahs((data as Surah[]) ?? []));
    void supabase.from('achievements').select('*').then(({ data }) => setAchievements((data as Achievement[]) ?? []));
  }, [session]);

  const value = useMemo<Ref>(() => {
    const map = new Map(surahs.map((s) => [s.number, s]));
    return {
      surahs, achievements,
      surah: (n) => map.get(n),
      surahName: (n) => { const s = map.get(n); return s ? (lang === 'ar' ? s.name_ar : s.name_en) : String(n); },
    };
  }, [surahs, achievements, lang]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useRef_ = () => useContext(Ctx);
