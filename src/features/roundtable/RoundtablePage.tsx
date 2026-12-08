import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Briefcase,
  Building2,
  CalendarDays,
  ChevronRight,
  CircleAlert,
  FileText,
  Languages,
  Link2,
  Mail,
  MessageCircleQuestion,
  Phone,
  QrCode,
  RefreshCw,
  Search,
  UserCheck,
  UsersRound,
  X,
} from 'lucide-react'
import {
  getRoundtableRegistrationDetail,
  getRoundtableRegistrationStats,
  getWebinarRegistrationDetail,
  getWebinarRegistrationStats,
  listRoundtableRegistrationsPage,
  listSurveySources,
  listWebinarRegistrationsPage,
} from '@/lib/api'
import { useAuth } from '@/features/auth/AuthProvider'
import { EmptyState, privacyConsentLabels, ReportBadge, ReportDownloadLink, SkeletonLine, StatsSkeleton, StatTile, StatusBadge } from '@/components/DataDisplay'
import { useDialogKeyboard } from '@/lib/useDialogKeyboard'
import { ExportDataButton } from '@/components/ExportDataButton'
import { PublicLinkBar } from '@/components/PublicLinkBar'
import { RoundtableEventSettings } from './RoundtableEventSettings'
import { formatDateTime, formatNumber, valueToText } from '@/lib/format'
import { getLandingUrl } from '@/lib/landing'
import { canManageContent } from '@/lib/roles'
import { CustomSelect, type SelectOption } from '@/components/CustomSelect'
import { TablePagination } from '@/components/TablePagination'
import { roundtableRegistrationQrFileName, roundtableRegistrationUrl, SOURCE_LINK_LANGUAGES } from '@/features/surveySources/surveySourceLinks'
import type {
  ExportFilters,
  RoundtableLinkStatus,
  RoundtableRegistrationDetail,
  RoundtableRegistrationFilters,
  RoundtableRegistrationListItem,
  RoundtableRegistrationStats,
  SurveySource,
} from '@/types'

type LinkFilter = 'all' | RoundtableLinkStatus
export type EventRegistrationKind = 'roundtable' | 'webinar'

const eventCopy: Record<EventRegistrationKind, { eventName: string; eventTitle: string }> = {
  roundtable: { eventName: 'Roundtable', eventTitle: 'CEO Roundtable' },
  webinar: { eventName: 'Webinar', eventTitle: 'Webinar' },
}

const defaultPageSize = 10
// The API owns the sort key and signs the cursor so new registrations cannot
// make the dashboard drift from the server's newest-first pagination order.
type PageCursor = string | null
const searchDebounceMs = 350



// How a registration is matched to a survey: Roundtable by the same email in the same quarter,
// Webinar by the same email. The status changes by itself when that survey is sent.
function surveyMatchText(isRoundtable: boolean) {
  return isRoundtable ? 'cùng email, cùng quý' : 'cùng email'
}

function getLinkOptions(isRoundtable: boolean): Array<SelectOption<LinkFilter>> {
  return [
    { description: 'Hiển thị toàn bộ đăng ký', label: 'Tất cả đăng ký', value: 'all' },
    { description: `Người đăng ký đã gửi khảo sát (${surveyMatchText(isRoundtable)})`, label: 'Đã khảo sát', value: 'linked' },
    { description: `Chưa gửi khảo sát (${surveyMatchText(isRoundtable)}). Tự chuyển sang “Đã khảo sát” khi họ gửi`, label: 'Chưa khảo sát', value: 'standalone' },
  ]
}

function buildFilters(search: string, linkStatus: LinkFilter, quarter: string, sourceFilter: string, limit: number, cursor: PageCursor): RoundtableRegistrationFilters {
  return {
    cursor: cursor ?? undefined,
    limit,
    linkStatus: linkStatus === 'all' ? undefined : linkStatus,
    quarter: quarter === 'all' ? undefined : quarter,
    search: search || undefined,
    sourceId: sourceFilter === 'all' ? undefined : sourceFilter,
  }
}

// Invitation sources ("nguồn mời") shared with the survey; Roundtable only.
function buildSourceOptions(sources: SurveySource[]): Array<SelectOption<string>> {
  return [
    { description: 'Không lọc theo nguồn mời', label: 'Tất cả nguồn', value: 'all' },
    { description: 'Đăng ký qua link chung hoặc vào thẳng website', label: 'Không có nguồn mời', value: 'none' },
    ...sources.map((source) => {
      const total = formatNumber(source.totalRoundtableCount ?? 0)
      return {
        description: source.isActive ? `${total} đăng ký (mọi quý)` : `Đã ngưng · ${total} đăng ký (mọi quý)`,
        label: source.name,
        value: source.id,
      }
    }),
  ]
}

// Language the registration form was shown in; nothing for older registrations (not recorded).
function RegistrationLanguageBadge({ language }: { language: 'vi' | 'en' | null }) {
  if (!language) return null
  return (
    <span className={`language-badge is-${language}`} title={language === 'en' ? 'Đăng ký bằng tiếng Anh' : 'Đăng ký bằng tiếng Việt'}>
      {language === 'en' ? 'EN' : 'VI'}
    </span>
  )
}

// Roundtable quarters come from the stored registrations, newest first.
function buildQuarterOptions(stats: RoundtableRegistrationStats | null): Array<SelectOption<string>> {
  return [
    { description: 'Hiển thị đăng ký của mọi quý', label: 'Tất cả quý', value: 'all' },
    ...(stats?.quarters ?? []).map((item) => ({
      description: `${formatNumber(item.totalRegistrations)} lượt đăng ký`,
      label: `Quý ${item.quarter}`,
      value: item.quarter,
    })),
  ]
}

function displayText(value: string | null | undefined, fallback = 'Chưa có dữ liệu') {
  const normalized = value?.trim()
  return normalized || fallback
}



function LinkBadge({ linked }: { linked: boolean }) {
  return (
    <span className={linked ? 'roundtable-link-badge is-linked' : 'roundtable-link-badge is-standalone'}>
      {linked ? 'Đã khảo sát' : 'Chưa khảo sát'}
    </span>
  )
}





function TableSkeleton({ eventName }: { eventName: string }) {
  return (
    <div className="table-loading" role="status" aria-label={`Đang tải danh sách ${eventName}`}>
      <span className="sr-only">Đang tải danh sách {eventName}</span>
      <div className="table-skeleton desktop-table">
        {Array.from({ length: 7 }, (_, index) => (
          <div className="table-skeleton-row roundtable-skeleton-row" key={index}>
            <SkeletonLine className="skeleton-person" />
            <SkeletonLine className="skeleton-status" />
            <SkeletonLine className="skeleton-report" />
            <SkeletonLine className="skeleton-date" />
            <SkeletonLine className="skeleton-action" />
          </div>
        ))}
      </div>
      <div className="mobile-card-list mobile-skeleton">
        {Array.from({ length: 4 }, (_, index) => (
          <article className="submission-card skeleton-card" key={index}>
            <SkeletonLine className="skeleton-person" />
            <SkeletonLine className="skeleton-status" />
            <SkeletonLine className="skeleton-date" />
          </article>
        ))}
      </div>
    </div>
  )
}

function DrawerSkeleton({ eventName }: { eventName: string }) {
  return (
    <div className="drawer-content drawer-skeleton" role="status" aria-label={`Đang tải chi tiết ${eventName}`}>
      <SkeletonLine className="skeleton-drawer-title" />
      <SkeletonLine className="skeleton-drawer-line" />
      <SkeletonLine className="skeleton-drawer-line short" />
      {Array.from({ length: 4 }, (_, index) => (
        <div className="detail-section" key={index}>
          <SkeletonLine className="skeleton-answer-question" />
          <SkeletonLine className="skeleton-answer-value" />
        </div>
      ))}
    </div>
  )
}


function sourceLabel(item: RoundtableRegistrationListItem) {
  return item.invitationSource?.name || 'Không có'
}

// showSource: Roundtable only (Webinar registrations have no invitation source or recorded language).
function RoundtableTable({ items, onSelect, showSource }: { items: RoundtableRegistrationListItem[]; onSelect: (id: string) => void; showSource: boolean }) {
  return (
    <>
      <div className="table-wrap desktop-table roundtable-table">
        <div className="table-scroll">
          <table>
          <thead>
            <tr>
              <th>Người đăng ký</th>
              <th>Thông tin nhập</th>
              <th>Trạng thái khảo sát</th>
              <th>Thời gian</th>
              <th aria-label="Thao tác" />
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <div className="person-cell">
                    <strong>{item.fullName}</strong>
                    <span>{item.email}</span>
                  </div>
                </td>
                <td>
                  <div className="stack-cell">
                    {item.quarter ? <span className="roundtable-quarter-line">Quý: {item.quarter}{showSource ? <RegistrationLanguageBadge language={item.language} /> : null}</span> : null}
                    {showSource ? <span>Nguồn mời: {sourceLabel(item)}</span> : null}
                    <span>Chức vụ: {displayText(item.position, 'Chưa nhập')}</span>
                    {item.phone ? <span>SĐT: {item.phone}</span> : null}
                    {item.companyName ? <span>Công ty: {item.companyName}</span> : null}
                    <span>ID: {item.id}</span>
                  </div>
                </td>
                <td>
                  <div className="stack-cell">
                    <LinkBadge linked={Boolean(item.linkedSubmission)} />
                    {item.linkedSubmission ? (
                      <span>{item.linkedSubmission.fullName} · {item.linkedSubmission.answersCount} câu</span>
                    ) : (
                      <span>Chưa có lượt gửi khảo sát liên quan</span>
                    )}
                  </div>
                </td>
                <td>{formatDateTime(item.registeredAt)}</td>
                <td>
                  <button aria-label="Xem chi tiết" className="icon-button" data-tooltip="Xem chi tiết" onClick={() => onSelect(item.id)} type="button">
                    <ChevronRight aria-hidden="true" size={18} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          </table>
        </div>
      </div>

      <div className="mobile-card-list">
        {items.map((item, index) => (
          <motion.article
            animate={{ opacity: 1, y: 0 }}
            className="submission-card roundtable-card"
            initial={{ opacity: 0, y: 8 }}
            key={item.id}
            transition={{ delay: Math.min(index * 0.02, 0.18), duration: 0.18 }}
          >
            <div className="submission-card-head">
              <div>
                <strong>{item.fullName}</strong>
                <span>{displayText(item.position, 'Chưa nhập chức vụ')}</span>
              </div>
              <button aria-label="Xem chi tiết" className="icon-button" data-tooltip="Xem chi tiết" onClick={() => onSelect(item.id)} type="button">
                <ChevronRight aria-hidden="true" size={18} />
              </button>
            </div>
            <div className="submission-card-statuses">
              <LinkBadge linked={Boolean(item.linkedSubmission)} />
              {showSource ? <RegistrationLanguageBadge language={item.language} /> : null}
            </div>
            <p>{item.email}{item.quarter ? ` · Quý ${item.quarter}` : ''}</p>
            {showSource ? <p>Nguồn mời: {sourceLabel(item)}</p> : null}
            {item.linkedSubmission ? <p>Khảo sát: {item.linkedSubmission.fullName} · {item.linkedSubmission.answersCount} câu</p> : <p>Chưa có lượt gửi khảo sát liên quan</p>}
            <time>{formatDateTime(item.registeredAt)}</time>
          </motion.article>
        ))}
      </div>
    </>
  )
}

function ClientMetaList({ value }: { value: Record<string, unknown> }) {
  const entries = Object.entries(value)
  if (!entries.length) return <p>Không có thông tin thiết bị.</p>

  return (
    <dl className="meta-list">
      {entries.map(([key, entryValue]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{valueToText(entryValue)}</dd>
        </div>
      ))}
    </dl>
  )
}

function RoundtableDetailDrawer({
  detail,
  eventName,
  error,
  isLoading,
  onClose,
  onRetry,
  open,
}: {
  detail: RoundtableRegistrationDetail | null
  eventName: string
  error: string
  isLoading: boolean
  onClose: () => void
  onRetry: () => void
  open: boolean
}) {
  const title = detail?.fullName || (isLoading ? 'Đang tải' : `Chi tiết ${eventName}`)
  const linkedSubmission = detail?.linkedSubmission ?? null
  const drawerRef = useRef<HTMLElement>(null)
  useDialogKeyboard(open, drawerRef, { onEscape: onClose })

  return (
    <>
      <button aria-label={`Đóng chi tiết ${eventName}`} className="drawer-backdrop" data-open={open} inert={!open} onClick={onClose} tabIndex={-1} type="button" />
      <aside aria-label={`Chi tiết đăng ký ${eventName}`} aria-modal={open || undefined} className="detail-drawer" data-open={open} inert={!open} ref={drawerRef} role="dialog" tabIndex={-1}>
        <div className="drawer-header">
          <div>
            <p>Chi tiết {eventName}</p>
            <h2>{title}</h2>
          </div>
          <button aria-label="Đóng" className="icon-button" data-tooltip="Đóng" onClick={onClose} type="button">
            <X aria-hidden="true" size={18} />
          </button>
        </div>

        {isLoading ? <DrawerSkeleton eventName={eventName} /> : null}

        {error && !isLoading ? (
          <div className="drawer-content">
            <section className="drawer-error">
              <CircleAlert aria-hidden="true" size={30} />
              <h3>Không tải được chi tiết</h3>
              <p>{error}</p>
              <button className="secondary-button" onClick={onRetry} type="button">
                <RefreshCw aria-hidden="true" size={16} />
                <span>Tải lại</span>
              </button>
            </section>
          </div>
        ) : null}

        {detail && !isLoading && !error ? (
          <div className="drawer-content">
            <section className="detail-section detail-section-hero">
              <div className="detail-summary">
                <LinkBadge linked={Boolean(linkedSubmission)} />
              </div>
              <p>Đăng ký lúc {formatDateTime(detail.registeredAt)}</p>
            </section>

            <section className="detail-grid">
              <div>
                <Mail aria-hidden="true" size={16} />
                <span>{detail.email}</span>
              </div>
              <div>
                <Briefcase aria-hidden="true" size={16} />
                <span>{displayText(detail.position, 'Chưa nhập chức vụ')}</span>
              </div>
              {detail.companyName ? <div>
                <Building2 aria-hidden="true" size={16} />
                <span>{detail.companyName}</span>
              </div> : null}
              {detail.phone ? <div>
                <Phone aria-hidden="true" size={16} />
                <span>{detail.phone}</span>
              </div> : null}
              <div>
                <CalendarDays aria-hidden="true" size={16} />
                <span>{formatDateTime(detail.registeredAt)}</span>
              </div>
              <div>
                <Link2 aria-hidden="true" size={16} />
                <span>{linkedSubmission ? 'Đã khảo sát' : 'Đăng ký độc lập'}</span>
              </div>
              {detail.quarter ? (
                <div>
                  <QrCode aria-hidden="true" size={16} />
                  <span>Nguồn mời: <strong>{sourceLabel(detail)}</strong></span>
                </div>
              ) : null}
              {detail.quarter ? (
                <div>
                  <Languages aria-hidden="true" size={16} />
                  <span>Ngôn ngữ khi đăng ký: {detail.language === 'en' ? 'Tiếng Anh' : detail.language === 'vi' ? 'Tiếng Việt' : 'Không rõ'}</span>
                </div>
              ) : null}
            </section>

            {detail.speakerQuestion ? (
              <section className="detail-section">
                <div className="detail-section-heading">
                  <MessageCircleQuestion aria-hidden="true" size={17} />
                  <h3>Câu hỏi dành cho diễn giả</h3>
                </div>
                <p>{detail.speakerQuestion}</p>
              </section>
            ) : null}

            {linkedSubmission ? (
              <section className="detail-section">
                <h3>Lượt gửi khảo sát liên quan</h3>
                <div className="roundtable-linked-summary">
                  <div className="person-cell">
                    <strong>{linkedSubmission.fullName}</strong>
                    <span>{linkedSubmission.email}</span>
                    <em>{linkedSubmission.position}</em>
                  </div>
                  <div className="detail-summary">
                    <StatusBadge status={linkedSubmission.submissionStatus} />
                    <ReportBadge report={linkedSubmission.report} />
                    <span className="answer-count-pill"><strong>{linkedSubmission.answersCount}</strong> câu trả lời</span>
                  </div>
                  <p>{linkedSubmission.statusNote}</p>
                  <div className="detail-report-actions">
                    <ReportDownloadLink icon={<FileText aria-hidden="true" size={15} />} report={linkedSubmission.report} />
                    {linkedSubmission.report.errorMessage ? <span className="report-error-note">{linkedSubmission.report.errorMessage}</span> : null}
                  </div>
                  <dl className="meta-list compact">
                    <div>
                      <dt>Thời gian gửi</dt>
                      <dd>{formatDateTime(linkedSubmission.submittedAt)}</dd>
                    </div>
                    <div>
                      <dt>Đồng ý bảo mật</dt>
                      <dd>{privacyConsentLabels[linkedSubmission.privacyConsent]}</dd>
                    </div>
                    <div>
                      <dt>ID khảo sát</dt>
                      <dd>{linkedSubmission.id}</dd>
                    </div>
                  </dl>
                </div>
              </section>
            ) : (
              <section className="detail-section">
                <h3>Trạng thái khảo sát</h3>
                <p>Người này mới đăng ký {eventName}, chưa có lượt gửi khảo sát được liên kết.</p>
              </section>
            )}

            <section className="detail-section">
              <h3>Thông tin tra cứu</h3>
              <dl className="meta-list">
                <div>
                  <dt>Mã đăng ký</dt>
                  <dd>{detail.id}</dd>
                </div>
                <div>
                  <dt>Mã liên kết khảo sát</dt>
                  <dd>{displayText(detail.surveySubmissionIdempotencyKey, 'Không có')}</dd>
                </div>
                <div>
                  <dt>Trình duyệt và thiết bị</dt>
                  <dd>{displayText(detail.userAgent, 'Không có')}</dd>
                </div>
              </dl>
            </section>

            <section className="detail-section">
              <h3>Thông tin thiết bị khi đăng ký</h3>
              <ClientMetaList value={detail.clientMeta} />
            </section>
          </div>
        ) : null}
      </aside>
    </>
  )
}

// initialFilter: opened from "Xem danh sách" under a source's Roundtable count (Roundtable only).
export function EventRegistrationPage({ initialFilter = null, kind }: { initialFilter?: { quarter: string; sourceId: string } | null; kind: EventRegistrationKind }) {
  const { user } = useAuth()
  const { eventName, eventTitle } = eventCopy[kind]
  const isRoundtable = kind === 'roundtable'
  const registrationApi = useMemo(
    () => kind === 'roundtable'
      ? {
          getDetail: getRoundtableRegistrationDetail,
          getStats: (quarter?: string) => getRoundtableRegistrationStats(quarter),
          listPage: listRoundtableRegistrationsPage,
        }
      : {
          getDetail: getWebinarRegistrationDetail,
          getStats: () => getWebinarRegistrationStats(),
          listPage: listWebinarRegistrationsPage,
        },
    [kind],
  )
  const linkOptions = useMemo(() => getLinkOptions(isRoundtable), [isRoundtable])
  const [draftSearch, setDraftSearch] = useState('')
  const [search, setSearch] = useState('')
  const [linkStatus, setLinkStatus] = useState<LinkFilter>('all')
  const [quarter, setQuarter] = useState(initialFilter?.quarter ?? 'all')
  // 'all', 'none' or a source id; Roundtable only.
  const [sourceFilter, setSourceFilter] = useState(initialFilter?.sourceId ?? 'all')
  const [sources, setSources] = useState<SurveySource[]>([])
  const [pageSize, setPageSize] = useState(defaultPageSize)
  const [page, setPage] = useState(1)
  const [pageCursors, setPageCursors] = useState<Array<PageCursor>>([null])
  const [items, setItems] = useState<RoundtableRegistrationListItem[]>([])
  const [stats, setStats] = useState<RoundtableRegistrationStats | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [hasNextPage, setHasNextPage] = useState(false)
  const [totalCount, setTotalCount] = useState<number | undefined>(undefined)
  const [error, setError] = useState('')
  const [statsError, setStatsError] = useState('')
  const pageRequestRef = useRef(0)
  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState<RoundtableRegistrationDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [detailReloadKey, setDetailReloadKey] = useState(0)

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setSearch(draftSearch.trim())
      setPage(1)
      setPageCursors([null])
    }, searchDebounceMs)
    return () => window.clearTimeout(timeoutId)
  }, [draftSearch])

  const cursor = pageCursors[page - 1] ?? null
  // The quarter filter exists for Roundtable only; Webinar registrations have no quarter.
  const selectedQuarter = isRoundtable && quarter !== 'all' ? quarter : undefined
  const selectedSource = isRoundtable ? sourceFilter : 'all'
  const filters = useMemo(() => buildFilters(search, linkStatus, selectedQuarter ?? 'all', selectedSource, pageSize, cursor), [cursor, linkStatus, pageSize, search, selectedQuarter, selectedSource])
  const quarterOptions = useMemo(() => buildQuarterOptions(stats), [stats])
  const sourceOptions = useMemo(() => buildSourceOptions(sources), [sources])
  const exportFilters = useMemo<ExportFilters>(() => ({
    linkStatus: linkStatus === 'all' ? undefined : linkStatus,
    quarter: selectedQuarter,
    search: search || undefined,
    sourceId: selectedSource === 'all' ? undefined : selectedSource,
  }), [linkStatus, search, selectedQuarter, selectedSource])

  useEffect(() => {
    if (!isRoundtable) return
    listSurveySources().then((result) => setSources(result.items)).catch(() => {
      // Without the list the filter still offers "Tất cả nguồn" and "Không có nguồn mời".
    })
  }, [isRoundtable])

  const loadStats = useCallback(async () => {
    try {
      setStats(await registrationApi.getStats(selectedQuarter))
      setStatsError('')
    } catch (caught) {
      setStatsError(caught instanceof Error ? caught.message : `Không tải được thống kê ${eventName}.`)
    }
  }, [eventName, registrationApi, selectedQuarter])

  const loadPage = useCallback(async () => {
    // A newer load (filter or page change) makes this one obsolete; its late answer is dropped.
    const requestId = ++pageRequestRef.current
    const isCurrent = () => requestId === pageRequestRef.current
    setIsLoading(true)
    setError('')

    try {
      const response = await registrationApi.listPage(filters)
      if (!isCurrent()) return
      setItems(response.items)
      setHasNextPage(response.hasNextPage)
      setTotalCount(response.totalCount)

      const nextCursor: PageCursor = response.nextCursor

      setPageCursors((current) => {
        const next = current.slice(0, page + 1)
        next[page] = response.hasNextPage ? nextCursor : null
        return next
      })
    } catch (caught) {
      if (!isCurrent()) return
      const message = caught instanceof Error ? caught.message : `Không tải được dữ liệu ${eventName}.`
      setError(message)
    } finally {
      if (isCurrent()) setIsLoading(false)
    }
  }, [eventName, filters, page, registrationApi])

  useEffect(() => {
    void loadStats()
  }, [loadStats])

  useEffect(() => {
    void loadPage()
  }, [loadPage])


  useEffect(() => {
    if (!selectedId) {
      setDetail(null)
      setDetailError('')
      setDetailLoading(false)
      return
    }

    let active = true
    setDetail(null)
    setDetailError('')
    setDetailLoading(true)

    registrationApi.getDetail(selectedId)
      .then((nextDetail) => {
        if (active) setDetail(nextDetail)
      })
      .catch((caught) => {
        if (!active) return

        const message = caught instanceof Error ? caught.message : `Không tải được chi tiết ${eventName}.`
        setDetail(null)
        setDetailError(message || `Không tải được chi tiết ${eventName}.`)
      })
      .finally(() => {
        if (active) setDetailLoading(false)
      })

    return () => {
      active = false
    }
  }, [detailReloadKey, eventName, registrationApi, selectedId])

  return (
    <main className="dashboard-main">
      {isLoading && !stats ? (
        <StatsSkeleton label={`Đang tải thống kê ${eventName}`} />
      ) : (
        <section className="stats-grid" aria-label={`Thống kê ${eventName}`}>
          <StatTile icon={<UsersRound aria-hidden="true" size={20} />} label="Tổng đăng ký" tooltip={`Tổng số lượt đăng ký ${eventTitle} đã được ghi nhận, gồm cả người đã khảo sát và chưa khảo sát.`} value={formatNumber(stats?.totalRegistrations ?? 0)} />
          <StatTile icon={<Link2 aria-hidden="true" size={20} />} label="Đã khảo sát" tooltip={`Người đăng ký ${eventName} đã gửi khảo sát (${surveyMatchText(isRoundtable)}).`} value={formatNumber(stats?.linkedSubmissions ?? 0)} />
          <StatTile icon={<UserCheck aria-hidden="true" size={20} />} label="Chưa khảo sát" tooltip={`Người đã đăng ký ${eventName} nhưng chưa gửi khảo sát (${surveyMatchText(isRoundtable)}). Khi họ gửi khảo sát, đăng ký tự chuyển sang “Đã khảo sát”.`} value={formatNumber(stats?.standaloneRegistrations ?? 0)} />
          <StatTile icon={<CalendarDays aria-hidden="true" size={20} />} label="Hôm nay" tooltip={`Số đăng ký ${eventName} được tạo từ đầu ngày hôm nay (tính theo giờ máy chủ).`} value={formatNumber(stats?.todayRegistrations ?? 0)} />
        </section>
      )}
      {statsError ? <p className="report-delivery-error" role="status">Không tải được số liệu thống kê: {statsError}</p> : null}

      {isRoundtable ? <RoundtableEventSettings canEdit={canManageContent(user?.role)} /> : null}

      <section aria-busy={isLoading} className="content-surface" data-loading={isLoading}>
        <div className="surface-head">
          <div>
            <p>Danh sách</p>
            <h2>Đăng ký {eventTitle}</h2>
          </div>
          <div className="surface-actions">
            {canManageContent(user?.role) ? <ExportDataButton dataset={kind} filters={exportFilters} /> : null}
            <button className="secondary-button" onClick={() => { setPage(1); setPageCursors([null]); void loadStats(); if (page === 1) void loadPage() }} type="button">
              <RefreshCw aria-hidden="true" size={16} />
              <span>Tải lại</span>
            </button>
          </div>
        </div>

        {isRoundtable ? (
          <>
            {SOURCE_LINK_LANGUAGES.map(({ label, language, name }) => (
              <PublicLinkBar
                badge={<span className={`language-badge is-${language}`}>{label}</span>}
                copiedMessage={`Đã sao chép link đăng ký ${name}.`}
                key={language}
                linkName={`Link đăng ký Roundtable ${name}`}
                openLabel="Mở form"
                qrFileName={roundtableRegistrationQrFileName(language)}
                title="Link đăng ký Roundtable"
                url={roundtableRegistrationUrl(language)}
              />
            ))}
            <p className="quarter-help event-registration-link-help">
              Link chung không tính cho nguồn mời nào. Link và mã QR riêng của từng bên đi mời nằm ở Khảo sát → Nguồn mời → Link và mã QR.
            </p>
          </>
        ) : (
          <PublicLinkBar
            copiedMessage="Đã sao chép link đăng ký."
            openLabel="Mở form"
            qrFileName={`ma-qr-dang-ky-${kind}.png`}
            title={`Link đăng ký ${eventName}`}
            url={getLandingUrl(`/?register=${kind}`)}
          />
        )}

        <div className={isRoundtable ? 'filter-bar roundtable-filter-bar has-quarter-filter has-source-filter' : 'filter-bar roundtable-filter-bar'}>
          <div className="search-box">
            <Search aria-hidden="true" size={18} />
            <input
              aria-label={`Tìm kiếm đăng ký ${eventName}`}
              onChange={(event) => setDraftSearch(event.target.value)}
              placeholder={isRoundtable ? 'Tìm tên, email, SĐT, công ty, chức vụ' : 'Tìm tên, email, chức vụ'}
              type="search"
              value={draftSearch}
            />
          </div>
          {isRoundtable ? <CustomSelect label="Quý" onChange={(next) => { setQuarter(next); setPage(1); setPageCursors([null]) }} options={quarterOptions} value={quarter} /> : null}
          {isRoundtable ? <CustomSelect label="Nguồn mời" onChange={(next) => { setSourceFilter(next); setPage(1); setPageCursors([null]) }} options={sourceOptions} value={sourceFilter} /> : null}
          <CustomSelect label="Trạng thái khảo sát" onChange={(next) => { setLinkStatus(next); setPage(1); setPageCursors([null]) }} options={linkOptions} value={linkStatus} />
        </div>

        {isLoading ? <TableSkeleton eventName={eventName} /> : null}
        {!isLoading && (error || items.length === 0) ? <EmptyState emptyText="Chưa có dữ liệu phù hợp với bộ lọc hiện tại." emptyTitle={`Chưa có đăng ký ${eventName}`} error={error} onRetry={() => void loadPage()} /> : null}
        {!isLoading && !error && items.length > 0 ? <RoundtableTable items={items} onSelect={setSelectedId} showSource={isRoundtable} /> : null}

        {!isLoading && !error && items.length > 0 ? (
          <TablePagination
            hasNextPage={hasNextPage}
            totalCount={totalCount}
            hasPreviousPage={page > 1}
            isLoading={isLoading}
            onPageChange={setPage}
            onPageSizeChange={(nextPageSize) => {
              setPageSize(nextPageSize)
              setPage(1)
              setPageCursors([null])
            }}
            page={page}
            pageSize={pageSize}
            rowCount={items.length}
          />
        ) : null}
      </section>

      <RoundtableDetailDrawer
        detail={detail}
        error={detailError}
        eventName={eventName}
        isLoading={detailLoading}
        onClose={() => setSelectedId('')}
        onRetry={() => setDetailReloadKey((current) => current + 1)}
        open={Boolean(selectedId)}
      />
    </main>
  )
}

export function RoundtablePage({ initialFilter = null }: { initialFilter?: { quarter: string; sourceId: string } | null }) {
  return <EventRegistrationPage initialFilter={initialFilter} kind="roundtable" />
}
