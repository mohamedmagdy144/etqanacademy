export type Role = 'pending' | 'parent' | 'teacher' | 'admin';
export type Attendance = 'present' | 'absent' | 'excused' | 'late';
export type LessonStatus = 'draft' | 'published';
export type RevisionResult = 'solid' | 'some_help' | 'needs_work';
export type Lang = 'ar' | 'en';

export interface Profile { id: string; role: Role; full_name: string; phone: string | null; locale: Lang; blocked?: boolean; academy_id?: string | null; }
export interface LessonInternal { lesson_id: string; mistakes: string | null; observations: string | null; }
export interface Surah { number: number; name_en: string; name_ar: string; verses: number; juz: number | null; }
export interface Student {
  id: string; full_name: string; birth_date: string | null;
  level: 'beginner' | 'intermediate' | 'advanced'; avatar: string; active: boolean; is_sample: boolean;
}
export interface ClassRow { id: string; name: string; schedule: string | null; level: string | null; teacher_id: string | null; is_sample: boolean; }
export interface Revision { surah: number; result: RevisionResult; }
export interface Lesson {
  id: string; student_id: string; class_id: string | null; teacher_id: string; lesson_date: string;
  attendance: Attendance; new_surah: number | null; new_from: number | null; new_to: number | null;
  recitation: number | null; tajweed: number | null; participation: number | null;
  focus_areas: string[]; tajweed_notes: string | null; strengths: string | null;
  difficulties: string | null; home_practice: string | null; parent_note: string | null;
  status: LessonStatus; published_at: string | null; is_sample: boolean;
  lesson_revisions?: Revision[];
}
export interface Mission {
  id: string; student_id: string; title: string; target: number; stars: number; week_start: string;
  mission_checkins?: { checkin_date: string }[];
}
export interface Announcement { id: string; title: string; body: string; created_at: string; is_sample: boolean; }
export interface Achievement { code: string; title_ar: string; title_en: string; description_ar: string; description_en: string; }

export const FOCUS_AREAS = ['madd', 'joining', 'letters', 'pace', 'memory', 'confidence'] as const;
export const AVATARS = ['star', 'moon', 'book', 'lantern', 'crescent', 'leaf'] as const;
