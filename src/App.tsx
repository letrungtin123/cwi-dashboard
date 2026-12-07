import { lazy, Suspense, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { RefreshCw, WifiOff } from 'lucide-react'
import { DashboardShell, type DashboardSection } from './components/DashboardShell'
import { TooltipLayer } from './components/TooltipLayer'
import { useAuth } from './features/auth/AuthProvider'
import { LoginPage } from './features/auth/LoginPage'
import { RoundtablePage } from './features/roundtable/RoundtablePage'
import { SubmissionsPage } from './features/submissions/SubmissionsPage'
import { SurveyModuleTabs, type SurveyModuleTab } from './features/surveySources/SurveyModuleTabs'
import { SurveySourcesPage } from './features/surveySources/SurveySourcesPage'
import { SurveyQuartersPage } from './features/surveyQuarters/SurveyQuartersPage'
import { WebinarPage } from './features/webinar/WebinarPage'
import { QuarterlyReportDownloadsPage } from './features/quarterlyReports/QuarterlyReportDownloadsPage'
import { QuarterlyReportsPage } from './features/quarterlyReports/QuarterlyReportsPage'
import { canManageContent, isSuperadmin } from './lib/roles'
import { AdminUsersPage } from './features/adminUsers/AdminUsersPage'
import { ChangePasswordDialog } from './features/auth/ChangePasswordDialog'

// The news editor (TipTap) is large; it loads the first time "Tin tức" is opened.
const NewsAdminPage = lazy(() => import('./features/news/NewsAdminPage').then((module) => ({ default: module.NewsAdminPage })))

const sectionCopy: Record<DashboardSection, { title: string }> = {
  roundtable: {
    title: 'Danh sách đăng ký Roundtable',
  },
  webinar: {
    title: 'Danh sách đăng ký Webinar',
  },
  quarterlyReports: {
    title: 'Quản lý báo cáo quý',
  },
  quarterlyReportDownloads: {
    title: 'Danh sách tải báo cáo quý',
  },
  news: {
    title: 'Tin tức',
  },
  submissions: {
    title: 'Lượt gửi khảo sát',
  },
  adminUsers: {
    title: 'Quản lý quản trị viên',
  },
}

export default function App() {
  const { logout, retrySession, status, user } = useAuth()
  const [activeSection, setActiveSection] = useState<DashboardSection>('submissions')
  const [surveyTab, setSurveyTab] = useState<SurveyModuleTab>('submissions')
  // 'all', 'none' or a source id; kept here so "Xem danh sách" on a source opens the filtered list.
  const [submissionSourceFilter, setSubmissionSourceFilter] = useState('all')
  // 'all' or a survey quarter, e.g. '2026Q4'; "Xem danh sách" on a source also opens its quarter.
  const [submissionVersionFilter, setSubmissionVersionFilter] = useState('all')
  // Set by "Xem danh sách" under a source's Roundtable count: the Roundtable list opens filtered
  // by that source ('none' or a source id) and quarter. Cleared when the sidebar changes section.
  const [roundtableFilter, setRoundtableFilter] = useState<{ quarter: string; sourceId: string } | null>(null)
  const [changingPassword, setChangingPassword] = useState(false)

  // A different account (or the same one after signing in again) starts from the default screen,
  // so a viewer never lands on a section left open by a super admin.
  const userId = user?.id ?? null
  useEffect(() => {
    setActiveSection('submissions')
    setSurveyTab('submissions')
    setSubmissionSourceFilter('all')
    setSubmissionVersionFilter('all')
    setRoundtableFilter(null)
    setChangingPassword(false)
  }, [userId])

  if (status === 'checking') {
    return (
      <main className="loading-screen">
        <motion.div
          animate={{ opacity: [0.72, 1, 0.72] }}
          className="app-loading-card"
          transition={{ duration: 1.2, ease: 'easeInOut', repeat: Infinity }}
        >
          <div className="loading-mark" />
          <div className="app-loading-copy">
            <span />
            <strong />
          </div>
        </motion.div>
      </main>
    )
  }

  if (status === 'unavailable') {
    return (
      <main className="loading-screen">
        <motion.section animate={{ opacity: 1, y: 0 }} className="session-unavailable-card" initial={{ opacity: 0, y: 8 }}>
          <span className="session-unavailable-icon"><WifiOff aria-hidden="true" size={23} /></span>
          <div>
            <h1>Không thể kết nối phiên đăng nhập</h1>
            <p>Hệ thống chưa xác minh được phiên hiện tại. Vui lòng thử lại, không cần đăng nhập lại.</p>
          </div>
          <button className="primary-button" onClick={() => void retrySession()} type="button">
            <RefreshCw aria-hidden="true" size={16} />
            <span>Thử lại</span>
          </button>
        </motion.section>
      </main>
    )
  }

  if (status !== 'authenticated' || !user) {
    return <LoginPage />
  }

  const currentCopy = sectionCopy[activeSection]
  const title = activeSection === 'submissions' && surveyTab === 'sources'
    ? 'Nguồn mời khảo sát'
    : activeSection === 'submissions' && surveyTab === 'quarters' ? 'Quý khảo sát' : currentCopy.title
  const surveyTabs = <SurveyModuleTabs active={surveyTab} onChange={setSurveyTab} />
  const surveyPage = surveyTab === 'quarters'
    ? <SurveyQuartersPage canEdit={canManageContent(user.role)} tabs={surveyTabs} />
    : surveyTab === 'sources'
    ? (
      <SurveySourcesPage
        canEdit={canManageContent(user.role)}
        onShowRoundtable={(sourceId, quarter) => { setRoundtableFilter({ quarter, sourceId }); setActiveSection('roundtable') }}
        onShowSubmissions={(sourceFilter, surveyVersion) => { setSubmissionSourceFilter(sourceFilter); setSubmissionVersionFilter(surveyVersion); setSurveyTab('submissions') }}
        tabs={surveyTabs}
      />
    )
    : <SubmissionsPage onSourceFilterChange={setSubmissionSourceFilter} onSurveyVersionChange={setSubmissionVersionFilter} sourceFilter={submissionSourceFilter} surveyVersion={submissionVersionFilter} tabs={surveyTabs} />

  return (
    <>
      <DashboardShell
        activeSection={activeSection}
        onChangePassword={() => setChangingPassword(true)}
        onLogout={logout}
        onSectionChange={(section) => { setRoundtableFilter(null); setActiveSection(section) }}
        title={title}
        user={user}
      >
        {activeSection === 'adminUsers' && isSuperadmin(user.role) ? <AdminUsersPage /> : activeSection === 'roundtable' ? <RoundtablePage initialFilter={roundtableFilter} key={roundtableFilter ? `${roundtableFilter.sourceId}:${roundtableFilter.quarter}` : 'all'} /> : activeSection === 'webinar' ? <WebinarPage /> : activeSection === 'quarterlyReports' ? <QuarterlyReportsPage /> : activeSection === 'quarterlyReportDownloads' ? <QuarterlyReportDownloadsPage /> : activeSection === 'news' ? <Suspense fallback={<main className="dashboard-main"><p className="survey-sources-empty">Đang tải Tin tức...</p></main>}><NewsAdminPage canEdit={canManageContent(user.role)} /></Suspense> : surveyPage}
      </DashboardShell>
      {changingPassword ? <ChangePasswordDialog onClose={() => setChangingPassword(false)} /> : null}
      <TooltipLayer />
    </>
  )
}
