import { Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth, homeFor } from './lib/auth';
import { configured } from './lib/supabase';
import { useI18n } from './lib/i18n';
import type { Role } from './lib/types';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui';
import { Login, Signup, Pending, Setup, ForgotPassword, ResetPassword } from './pages/Auth';
import { ParentHome } from './pages/parent/ParentHome';
import { ParentStudent } from './pages/parent/ParentStudent';
import { ChildJourney } from './pages/child/ChildJourney';
import { TeacherHome } from './pages/teacher/TeacherHome';
import { LessonForm } from './pages/teacher/LessonForm';
import { TeacherStudent } from './pages/teacher/TeacherStudent';
import { AdminHome } from './pages/admin/AdminHome';
import { AdminUsers } from './pages/admin/AdminUsers';
import { AdminStudents } from './pages/admin/AdminStudents';
import { AdminClasses } from './pages/admin/AdminClasses';
import { AdminAi } from './pages/admin/AdminAi';
import { ReportPage } from './pages/teacher/ReportPage';
import { ClassRoster } from './pages/admin/ClassRoster';
import { AdminAcademy } from './pages/admin/AdminAcademy';
import { Platform } from './pages/platform/Platform';
import { Privacy, ConsentScreen } from './pages/Privacy';
import { NOTICE_VERSION } from './lib/academy';
import { supabase } from './lib/supabase';
import { useAsync } from './lib/hooks';
import { ErrorNote } from './components/ui';

/** A parent must record the privacy-notice acceptance once (and again when the notice version changes). */
function ParentConsent({ uid, children }: { uid: string; children: ReactNode }) {
  const { data, error, loading, reload } = useAsync(async () => {
    const { data: rows, error: e } = await supabase.from('consents').select('notice_version').eq('user_id', uid).eq('notice_version', NOTICE_VERSION);
    if (e) throw new Error(e.message);
    return (rows ?? []).length > 0;
  }, [uid]);
  if (error) return <ErrorNote message={error} />;
  if (loading || data === null) return <Spinner />;
  return data ? <>{children}</> : <ConsentScreen onDone={reload} />;
}

function Guard({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { session, profile, loading, isPlatform } = useAuth();
  if (loading) return <Spinner />;
  if (!session) return <Navigate to="/login" replace />;
  if (!profile) return <Spinner />;
  if (!roles.includes(profile.role)) return <Navigate to={homeFor(profile.role)} replace />;
  if (profile.role === 'parent') return <ParentConsent uid={profile.id}>{children}</ParentConsent>;
  void isPlatform;
  return <>{children}</>;
}

/** Platform-owner screens: the page hides itself, and the database refuses everything for anyone else. */
function PlatformGuard({ children }: { children: ReactNode }) {
  const { session, profile, loading, isPlatform } = useAuth();
  if (loading) return <Spinner />;
  if (!session || !profile) return <Navigate to="/login" replace />;
  if (!isPlatform) return <Navigate to={homeFor(profile.role)} replace />;
  return <>{children}</>;
}

function Home() {
  const { session, profile, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!session) return <Navigate to="/login" replace />;
  if (!profile) return <Spinner />;
  return <Navigate to={homeFor(profile.role)} replace />;
}

export default function App() {
  const { t } = useI18n();
  if (!configured) return <Setup />;
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/pending" element={<Guard roles={['pending']}><Pending /></Guard>} />

      <Route path="/child/:studentId" element={<Guard roles={['parent', 'admin']}><ChildJourney /></Guard>} />

      <Route element={<Layout />}>
        <Route path="/parent" element={<Guard roles={['parent']}><ParentHome /></Guard>} />
        <Route path="/parent/:studentId" element={<Guard roles={['parent']}><ParentStudent /></Guard>} />
        <Route path="/admin/academy" element={<Guard roles={['admin']}><AdminAcademy /></Guard>} />
        <Route path="/platform" element={<PlatformGuard><Platform /></PlatformGuard>} />
        <Route path="/teacher" element={<Guard roles={['teacher']}><TeacherHome /></Guard>} />
        <Route path="/teacher/:studentId" element={<Guard roles={['teacher']}><TeacherStudent /></Guard>} />
        <Route path="/teacher/:studentId/lesson" element={<Guard roles={['teacher']}><LessonForm /></Guard>} />
        <Route path="/teacher/:studentId/report" element={<Guard roles={['teacher']}><ReportPage /></Guard>} />
        <Route path="/admin/ai" element={<Guard roles={['admin']}><AdminAi /></Guard>} />
        <Route path="/admin" element={<Guard roles={['admin']}><AdminHome /></Guard>} />
        <Route path="/admin/users" element={<Guard roles={['admin']}><AdminUsers /></Guard>} />
        <Route path="/admin/students" element={<Guard roles={['admin']}><AdminStudents /></Guard>} />
        <Route path="/admin/classes" element={<Guard roles={['admin']}><AdminClasses /></Guard>} />
        <Route path="/admin/class/:classId" element={<Guard roles={['admin']}><ClassRoster /></Guard>} />
        <Route path="/admin/student/:studentId" element={<Guard roles={['admin']}><ParentStudent /></Guard>} />
      </Route>
      <Route path="*" element={<div className="state">{t('notfound')}</div>} />
    </Routes>
  );
}
