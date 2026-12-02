// Phase 1 "draft the parent update": plain templates, no AI.
// It only rearranges what the teacher typed or selected. It never adds praise, numbers or claims of its own.
// (Phase 2 will let an AI model write richer drafts from the same input. The teacher will still approve everything.)
import type { Lang } from './types';

export interface DraftInput {
  lang: Lang;
  studentFirstName: string;
  attendance: 'present' | 'absent' | 'excused' | 'late';
  newSurah?: string;           // already translated surah name
  newFrom?: number | null;
  newTo?: number | null;
  revised: string[];           // surah names
  focus: string[];             // already translated focus labels
  strengths: string;
  difficulties: string;
  home: string;
}

const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
const list = (a: string[], lang: Lang) => a.length <= 1 ? a.join('') : a.slice(0, -1).join(lang === 'ar' ? '، ' : ', ') + (lang === 'ar' ? ' و' : ' and ') + a[a.length - 1];

export function draftParentNote(d: DraftInput): string {
  const ar = d.lang === 'ar';
  const parts: string[] = [];
  if (d.attendance === 'absent' || d.attendance === 'excused') {
    parts.push(ar ? `لم يحضر ${d.studentFirstName} درس اليوم.` : `${d.studentFirstName} was not at today's lesson.`);
  } else {
    if (d.newSurah && d.newFrom != null && d.newTo != null) {
      const range = d.newFrom === d.newTo ? `${d.newFrom}` : `${d.newFrom}–${d.newTo}`;
      parts.push(ar ? `حفظ ${d.studentFirstName} اليوم من سورة ${d.newSurah}، الآيات ${range}.` : `Today ${d.studentFirstName} memorized ${d.newSurah}, verses ${range}.`);
    }
    if (d.revised.length) parts.push(ar ? `وراجع ${list(d.revised, 'ar')}.` : `He or she revised ${list(d.revised, 'en')}.`);
    if (clean(d.strengths)) parts.push(clean(d.strengths).replace(/[.。]?$/, '.'));
    const work = [...d.focus, ...(clean(d.difficulties) ? [clean(d.difficulties).replace(/[.。]$/, '')] : [])];
    if (work.length) parts.push(ar ? `نعمل حاليًا على: ${list(work, 'ar')}.` : `We are working on: ${list(work, 'en')}.`);
  }
  if (clean(d.home)) parts.push(ar ? `في البيت: ${clean(d.home).replace(/[.。]$/, '')}.` : `At home: ${clean(d.home).replace(/[.。]$/, '')}.`);
  return parts.join('\n');
}
