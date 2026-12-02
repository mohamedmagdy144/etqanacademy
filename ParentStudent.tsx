import { Link, useParams } from 'react-router-dom';
import { StudentLoader } from '../../components/StudentReport';
import { useAuth } from '../../lib/auth';
import { useI18n } from '../../lib/i18n';
import { PublishedReports } from '../../components/Reports';

/** Used by parents (their own children) and by admins (any student). The database decides what is visible. */
export function ParentStudent() {
  const { studentId = '' } = useParams();
  const { profile } = useAuth();
  const { t } = useI18n();
  const isAdmin = profile?.role === 'admin';
  return (
    <>
      <p className="no-print" style={{ marginBottom: 12 }}>
        <Link to={isAdmin ? '/admin/students' : '/parent'}>← {t('back')}</Link>
      </p>
      <StudentLoader studentId={studentId} mode={isAdmin ? 'staff' : 'parent'} />
      <div className="no-print" style={{ marginTop: 24 }}><PublishedReports studentId={studentId} /></div>
    </>
  );
}
