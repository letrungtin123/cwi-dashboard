import type {
  AuthSession,
  CursorPage,
  ReportGenerationSettings,
  RoundtableRegistrationDetail,
  RoundtableRegistrationFilters,
  RoundtableRegistrationListItem,
  RoundtableEvent,
  RoundtableRegistrationStats,
  WebinarRegistrationDetail,
  WebinarRegistrationFilters,
  WebinarRegistrationListItem,
  WebinarRegistrationStats,
  QuarterlyReportAdmin,
  QuarterlyReportAdminList,
  QuarterlyReportDownloadFilters,
  QuarterlyReportDownloadListItem,
  QuarterlyReportDownloadStats,
  QuarterlyReportUpdate,
  ReportLanguage,
  SubmissionDetail,
  SubmissionFilters,
  SubmissionListItem,
  SubmissionStats,
  SurveyQuarterAdmin,
  SurveyQuarterAdminList,
  SurveyQuarterPageContent,
  SurveyQuarterUpdate,
  SurveySource,
  SurveySourceList,
  ReportDeliveryCampaign,
  ReportDeliveryStatus,
} from '@/types'
import type { ExportDataset, ExportFilters, ExportJob } from '@/types'
import type { AdminAccount, AdminAccountWithPassword, AdminRole, AuditEntry, SubmissionDeletionItem } from '@/types'
import type { NewsCategory, NewsCategoryInput, NewsPostAdmin, NewsPostInput, NewsPostList, NewsPageSettings, NewsSettings, NewsStatusFilter } from '@/types'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8080').replace(/\/+$/, '')
const CSRF_COOKIE_NAME = import.meta.env.VITE_CSRF_COOKIE_NAME ?? 'cwi_admin_csrf'

let csrfTokenMemory = ''

// Largest file the server accepts in one upload (client_max_body_size in the server's nginx).
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
const FILE_TOO_LARGE_MESSAGE = 'File quá lớn. Hệ thống chỉ nhận file tối đa 20 MB.'

// Checked before uploading, so a large file fails at once instead of after a long upload.
function assertUploadSize(file: File) {
  if (file.size > MAX_UPLOAD_BYTES) throw new ApiError(413, 'file_too_large', FILE_TOO_LARGE_MESSAGE)
}

export class ApiError extends Error {
  readonly code: string
  readonly status: number

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

type ApiEnvelope<T> = {
  data: T
}

function readCookie(name: string) {
  const encodedName = `${encodeURIComponent(name)}=`
  const cookie = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(encodedName))

  return cookie ? decodeURIComponent(cookie.slice(encodedName.length)) : ''
}

export function apiUrl(path: string) {
  if (/^https?:\/\//i.test(path)) return path
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const baseUrl = API_BASE_URL.replace(/\/api$/i, '')
  return `${baseUrl}${normalizedPath}`
}

function setCsrfToken(token: string) {
  csrfTokenMemory = token
}

function getCsrfToken() {
  return csrfTokenMemory || readCookie(CSRF_COOKIE_NAME)
}

// Fired when the server no longer accepts the session (expired, revoked, account locked).
// AuthProvider listens for it and returns to the sign-in screen.
export const SESSION_EXPIRED_EVENT = 'cwi:session-expired'
// These answer 401 as part of their normal job, so they do not mean "session expired".
const AUTH_PROBE_PATHS = ['/api/v1/auth/login', '/api/v1/auth/me']

type RequestOptions = {
  csrf?: boolean
  // Shown when the server gives no message of its own.
  fallbackMessage?: string
}

async function request<T>(path: string, init: RequestInit = {}, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(init.headers)

  // JSON bodies are strings; file uploads (FormData) let the browser set their own content type.
  if (typeof init.body === 'string' && !headers.has('content-type')) {
    headers.set('content-type', 'application/json')
  }

  if (options.csrf) {
    headers.set('x-csrf-token', getCsrfToken())
  }

  const response = await fetch(apiUrl(path), {
    ...init,
    credentials: 'include',
    headers,
  })

  if (response.status === 401 && !AUTH_PROBE_PATHS.includes(path)) {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
  }

  if (response.status === 204) {
    return undefined as T
  }

  const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | { error?: { code?: string; message?: string } } | null

  if (!response.ok) {
    const error = payload && 'error' in payload ? payload.error : undefined
    if (response.status === 413 && !error?.message) throw new ApiError(413, 'file_too_large', FILE_TOO_LARGE_MESSAGE)
    throw new ApiError(response.status, error?.code ?? 'request_failed', error?.message ?? options.fallbackMessage ?? 'Yêu cầu không thành công.')
  }

  if (!payload || !('data' in payload)) {
    throw new ApiError(response.status, 'invalid_response', 'Phản hồi từ hệ thống không hợp lệ.')
  }

  return payload.data
}

export async function login(email: string, password: string) {
  const session = await request<AuthSession>('/api/v1/auth/login', {
    body: JSON.stringify({ email, password }),
    method: 'POST',
  })

  if (session.csrfToken) {
    setCsrfToken(session.csrfToken)
  }

  return session
}

export function getCurrentSession() {
  return request<AuthSession>('/api/v1/auth/me')
}

export async function logout() {
  await request<void>('/api/v1/auth/logout', { method: 'POST' }, { csrf: true })
  csrfTokenMemory = ''
}

function buildSubmissionQuery(filters: SubmissionFilters) {
  const params = new URLSearchParams()
  params.set('limit', String(filters.limit ?? 10))

  if (filters.cursor) params.set('cursor', filters.cursor)
  else {
    if (filters.before) params.set('before', filters.before)
    if (filters.beforeId) params.set('beforeId', filters.beforeId)
  }
  if (filters.status) params.set('status', filters.status)
  if (filters.roundtable) params.set('roundtable', filters.roundtable)
  if (filters.reportStatus) params.set('reportStatus', filters.reportStatus)
  if (filters.reportPdfUploaded !== undefined) params.set('reportPdfUploaded', String(filters.reportPdfUploaded))
  if (filters.emailStatus) params.set('emailStatus', filters.emailStatus)
  if (filters.search) params.set('search', filters.search)
  if (filters.sourceId) params.set('sourceId', filters.sourceId)
  if (filters.surveyVersion) params.set('surveyVersion', filters.surveyVersion)

  return params.toString()
}

function buildRoundtableQuery(filters: RoundtableRegistrationFilters) {
  const params = new URLSearchParams()
  params.set('limit', String(filters.limit ?? 10))

  if (filters.cursor) params.set('cursor', filters.cursor)
  else {
    if (filters.before) params.set('before', filters.before)
    if (filters.beforeId) params.set('beforeId', filters.beforeId)
  }
  if (filters.linkStatus) params.set('linkStatus', filters.linkStatus)
  if (filters.quarter) params.set('quarter', filters.quarter)
  if (filters.search) params.set('search', filters.search)
  if (filters.sourceId) params.set('sourceId', filters.sourceId)

  return params.toString()
}

export function listSubmissionsPage(filters: SubmissionFilters = {}) {
  return request<CursorPage<SubmissionListItem>>('/api/v1/admin/survey-submissions/page?' + buildSubmissionQuery(filters))
}

export function getSubmissionStats(surveyVersion?: string) {
  const query = surveyVersion ? '?' + new URLSearchParams({ surveyVersion }).toString() : ''
  return request<SubmissionStats>('/api/v1/admin/survey-submissions/stats' + query)
}

export function getSubmissionDetail(id: string) {
  return request<SubmissionDetail>(`/api/v1/admin/survey-submissions/${id}`)
}

export function listRoundtableRegistrationsPage(filters: RoundtableRegistrationFilters = {}) {
  return request<CursorPage<RoundtableRegistrationListItem>>('/api/v1/admin/roundtable-registrations/page?' + buildRoundtableQuery(filters))
}

export function getRoundtableRegistrationStats(quarter?: string) {
  const query = quarter ? '?' + new URLSearchParams({ quarter }).toString() : ''
  return request<RoundtableRegistrationStats>('/api/v1/admin/roundtable-registrations/stats' + query)
}

export function getRoundtableEvent() {
  return request<RoundtableEvent>('/api/v1/admin/roundtable-event')
}

export function saveRoundtableEvent(input: { eventLocation: string; eventTime: string }) {
  return request<RoundtableEvent>('/api/v1/admin/roundtable-event', { body: JSON.stringify(input), method: 'PUT' }, { csrf: true })
}

export function getReportGenerationSettings() {
  return request<ReportGenerationSettings>('/api/v1/admin/report-generation-settings')
}

export function listSurveyQuarters() {
  return request<SurveyQuarterAdminList>('/api/v1/admin/survey-quarters')
}

export function updateSurveyQuarterPage(input: Pick<SurveyQuarterPageContent, 'description' | 'kicker' | 'title'>) {
  return request<SurveyQuarterPageContent>('/api/v1/admin/survey-quarters/page', { body: JSON.stringify(input), method: 'PUT' }, { csrf: true })
}

export function updateSurveyQuarter(surveyVersion: string, input: SurveyQuarterUpdate) {
  return request<SurveyQuarterAdmin>(`/api/v1/admin/survey-quarters/${encodeURIComponent(surveyVersion)}`, { body: JSON.stringify(input), method: 'PUT' }, { csrf: true })
}

export const SURVEY_QUARTER_IMAGE_MAX_BYTES = 5 * 1024 * 1024
export const SURVEY_QUARTER_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export async function uploadSurveyQuarterImage(surveyVersion: string, file: File) {
  if (!SURVEY_QUARTER_IMAGE_TYPES.includes(file.type)) throw new ApiError(422, 'invalid_image', 'Chỉ nhận ảnh JPG, PNG hoặc WebP.')
  if (file.size > SURVEY_QUARTER_IMAGE_MAX_BYTES) throw new ApiError(413, 'file_too_large', 'Ảnh vượt quá 5 MB. Vui lòng chọn ảnh nhỏ hơn.')
  const formData = new FormData()
  formData.append('file', file, file.name)
  return request<SurveyQuarterAdmin>(`/api/v1/admin/survey-quarters/${encodeURIComponent(surveyVersion)}/image`, { body: formData, method: 'POST' }, { csrf: true, fallbackMessage: 'Không tải được ảnh lên.' })
}

export function deleteSurveyQuarterImage(surveyVersion: string) {
  return request<SurveyQuarterAdmin>(`/api/v1/admin/survey-quarters/${encodeURIComponent(surveyVersion)}/image`, { method: 'DELETE' }, { csrf: true })
}

export function getSurveyQuarterHistory(surveyVersion: string) {
  return request<{ items: AuditEntry[] }>(`/api/v1/admin/survey-quarters/${encodeURIComponent(surveyVersion)}/history`)
}

export function listSurveySources(surveyVersion?: string) {
  const query = surveyVersion ? '?' + new URLSearchParams({ surveyVersion }).toString() : ''
  return request<SurveySourceList>('/api/v1/admin/survey-sources' + query)
}

export function createSurveySource(input: { code: string; name: string; note: string | null }) {
  return request<SurveySource>('/api/v1/admin/survey-sources', { body: JSON.stringify(input), method: 'POST' }, { csrf: true })
}

export function updateSurveySource(id: string, input: { isActive: boolean; name: string; note: string | null }) {
  return request<SurveySource>(`/api/v1/admin/survey-sources/${encodeURIComponent(id)}`, { body: JSON.stringify(input), method: 'PUT' }, { csrf: true })
}

export function deleteSurveySource(id: string) {
  return request<void>(`/api/v1/admin/survey-sources/${encodeURIComponent(id)}`, { method: 'DELETE' }, { csrf: true })
}

export function getSurveySourceHistory(id: string) {
  return request<{ items: AuditEntry[] }>(`/api/v1/admin/survey-sources/${encodeURIComponent(id)}/history`)
}

export function listAdminAccounts() {
  return request<{ items: AdminAccount[] }>('/api/v1/admin/admin-users')
}

export function createAdminAccount(input: { displayName: string; email: string; role: AdminRole }) {
  return request<AdminAccountWithPassword>('/api/v1/admin/admin-users', { body: JSON.stringify(input), method: 'POST' }, { csrf: true })
}

export function updateAdminAccount(id: string, input: { displayName: string; role: AdminRole }) {
  return request<{ account: AdminAccount }>(`/api/v1/admin/admin-users/${encodeURIComponent(id)}`, { body: JSON.stringify(input), method: 'PUT' }, { csrf: true })
}

export function setAdminAccountLocked(id: string, locked: boolean) {
  return request<{ account: AdminAccount }>(`/api/v1/admin/admin-users/${encodeURIComponent(id)}/${locked ? 'lock' : 'unlock'}`, { method: 'POST' }, { csrf: true })
}

export function resetAdminAccountPassword(id: string) {
  return request<AdminAccountWithPassword>(`/api/v1/admin/admin-users/${encodeURIComponent(id)}/reset-password`, { method: 'POST' }, { csrf: true })
}

export function previewSubmissionDeletion(ids: string[]) {
  return request<{ items: SubmissionDeletionItem[] }>('/api/v1/admin/submission-deletions/preview', { body: JSON.stringify({ ids }), method: 'POST' }, { csrf: true })
}

export function deleteSubmissions(ids: string[]) {
  return request<{ deleted: number }>('/api/v1/admin/submission-deletions', { body: JSON.stringify({ ids }), method: 'POST' }, { csrf: true })
}

export function changeMyPassword(input: { currentPassword: string; newPassword: string }) {
  return request<void>('/api/v1/auth/change-password', { body: JSON.stringify(input), method: 'POST' }, { csrf: true })
}

export function getRoundtableRegistrationDetail(id: string) {
  return request<RoundtableRegistrationDetail>(`/api/v1/admin/roundtable-registrations/${id}`)
}

export function listWebinarRegistrationsPage(filters: WebinarRegistrationFilters = {}) {
  return request<CursorPage<WebinarRegistrationListItem>>('/api/v1/admin/webinar-registrations/page?' + buildRoundtableQuery(filters))
}

export function getWebinarRegistrationStats() {
  return request<WebinarRegistrationStats>('/api/v1/admin/webinar-registrations/stats')
}

export function getWebinarRegistrationDetail(id: string) {
  return request<WebinarRegistrationDetail>(`/api/v1/admin/webinar-registrations/${id}`)
}

const quarterlyReportPath = (slug: string) => `/api/v1/admin/quarterly-reports/reports/${encodeURIComponent(slug)}`

export function listQuarterlyReports() {
  return request<QuarterlyReportAdminList>('/api/v1/admin/quarterly-reports/reports')
}

export function createQuarterlyReport(input: { periodQuarter: number; periodYear: number }) {
  return request<QuarterlyReportAdmin>('/api/v1/admin/quarterly-reports/reports', { body: JSON.stringify(input), method: 'POST' }, { csrf: true })
}

export function updateQuarterlyReport(slug: string, input: QuarterlyReportUpdate) {
  return request<QuarterlyReportAdmin>(quarterlyReportPath(slug), { body: JSON.stringify(input), method: 'PUT' }, { csrf: true })
}

export function updateQuarterlyReportPage(input: Pick<SurveyQuarterPageContent, 'description' | 'kicker' | 'title'>) {
  return request<SurveyQuarterPageContent>('/api/v1/admin/quarterly-reports/page', { body: JSON.stringify(input), method: 'PUT' }, { csrf: true })
}

// The quarter's Vietnamese or English PDF; replaces the one uploaded before.
export async function uploadQuarterlyReportFile(slug: string, language: ReportLanguage, file: File) {
  if (!file.name.toLowerCase().endsWith('.pdf') || (file.type && file.type !== 'application/pdf')) throw new ApiError(422, 'invalid_pdf', 'Chỉ được chọn file PDF.')
  assertUploadSize(file)
  const formData = new FormData()
  formData.append('file', file, file.name)
  return request<QuarterlyReportAdmin>(`${quarterlyReportPath(slug)}/files/${language}`, { body: formData, method: 'POST' }, { csrf: true, fallbackMessage: 'Không thể tải file PDF lên.' })
}

export function deleteQuarterlyReportFile(slug: string, language: ReportLanguage) {
  return request<QuarterlyReportAdmin>(`${quarterlyReportPath(slug)}/files/${language}`, { method: 'DELETE' }, { csrf: true })
}

// Opens the uploaded PDF in a new tab (the signed-in session cookie is sent).
export function quarterlyReportFileUrl(slug: string, language: ReportLanguage) {
  return apiUrl(`${quarterlyReportPath(slug)}/files/${language}`)
}

export async function uploadQuarterlyReportImage(slug: string, file: File) {
  if (!SURVEY_QUARTER_IMAGE_TYPES.includes(file.type)) throw new ApiError(422, 'invalid_image', 'Chỉ nhận ảnh JPG, PNG hoặc WebP.')
  if (file.size > SURVEY_QUARTER_IMAGE_MAX_BYTES) throw new ApiError(413, 'file_too_large', 'Ảnh vượt quá 5 MB. Vui lòng chọn ảnh nhỏ hơn.')
  const formData = new FormData()
  formData.append('file', file, file.name)
  return request<QuarterlyReportAdmin>(`${quarterlyReportPath(slug)}/image`, { body: formData, method: 'POST' }, { csrf: true, fallbackMessage: 'Không tải được ảnh lên.' })
}

export function deleteQuarterlyReportImage(slug: string) {
  return request<QuarterlyReportAdmin>(`${quarterlyReportPath(slug)}/image`, { method: 'DELETE' }, { csrf: true })
}

export function getQuarterlyReportHistory(slug: string) {
  return request<{ items: AuditEntry[] }>(`${quarterlyReportPath(slug)}/history`)
}

function buildQuarterlyReportDownloadQuery(filters: QuarterlyReportDownloadFilters) {
  const params = new URLSearchParams()
  params.set('limit', String(filters.limit ?? 10))
  if (filters.cursor) params.set('cursor', filters.cursor)
  if (filters.search) params.set('search', filters.search)
  return params.toString()
}

export function listQuarterlyReportDownloadsPage(filters: QuarterlyReportDownloadFilters = {}) {
  return request<CursorPage<QuarterlyReportDownloadListItem>>('/api/v1/admin/quarterly-reports/downloads/page?' + buildQuarterlyReportDownloadQuery(filters))
}

export function getQuarterlyReportDownloadStats() {
  return request<QuarterlyReportDownloadStats>('/api/v1/admin/quarterly-reports/downloads/stats')
}


export function createExportJob(input: { dataset: ExportDataset; filters: ExportFilters }) {
  return request<ExportJob>('/api/v1/admin/exports', {
    body: JSON.stringify(input),
    method: 'POST',
  }, { csrf: true })
}

export function getExportJob(id: string) {
  return request<ExportJob>('/api/v1/admin/exports/' + encodeURIComponent(id))
}

export function getExportDownloadUrl(id: string) {
  return apiUrl("/api/v1/admin/exports/" + encodeURIComponent(id) + "/download")
}

export function getReportDeliveryStatuses(ids: string[]) {
  const params = new URLSearchParams({ ids: ids.join(',') })
  return request<ReportDeliveryStatus[]>('/api/v1/admin/report-delivery/submissions/status?' + params.toString())
}

export function previewReportDeliveryCampaign() {
  return request<ReportDeliveryCampaign>('/api/v1/admin/report-delivery/campaigns/preview', { method: 'POST' }, { csrf: true })
}

export function confirmReportDeliveryCampaign(id: string) {
  return request<ReportDeliveryCampaign>(`/api/v1/admin/report-delivery/campaigns/${encodeURIComponent(id)}/confirm`, { method: 'POST' }, { csrf: true })
}

export function getReportDeliveryCampaign(id: string) {
  return request<ReportDeliveryCampaign>(`/api/v1/admin/report-delivery/campaigns/${encodeURIComponent(id)}`)
}

export async function uploadReportPdf(id: string, file: File) {
  assertUploadSize(file)
  const formData = new FormData()
  formData.append('file', file, file.name)
  return request<ReportDeliveryStatus>(`/api/v1/admin/report-delivery/submissions/${encodeURIComponent(id)}/report-pdf`, { body: formData, method: 'PUT' }, { csrf: true, fallbackMessage: 'Không tải được file PDF lên.' })
}

export function retryReportEmail(id: string) {
  return request<ReportDeliveryStatus>(`/api/v1/admin/report-delivery/submissions/${encodeURIComponent(id)}/retry-email`, { method: 'POST' }, { csrf: true })
}

export function retryReportGeneration(id: string) {
  return request<{ jobId: string | null; status: string; submissionId: string }>(`/api/v1/admin/survey-submissions/${encodeURIComponent(id)}/retry-report`, { method: 'POST' }, { csrf: true })
}

// ---- News ("Tin tức") ----------------------------------------------------------------

const NEWS_BASE = '/api/v1/admin/news'

export function getNewsSettings() {
  return request<NewsSettings>(`${NEWS_BASE}/settings`)
}

export function saveNewsSettings({ copyLink, social }: NewsPageSettings) {
  return request<NewsSettings>(`${NEWS_BASE}/settings`, { body: JSON.stringify({ copyLink, social }), method: 'PUT' }, { csrf: true })
}

export function listNewsCategories() {
  return request<{ items: NewsCategory[] }>(`${NEWS_BASE}/categories`)
}

export function createNewsCategory(input: NewsCategoryInput) {
  return request<NewsCategory>(`${NEWS_BASE}/categories`, { body: JSON.stringify(input), method: 'POST' }, { csrf: true })
}

export function updateNewsCategory(id: string, input: NewsCategoryInput) {
  return request<NewsCategory>(`${NEWS_BASE}/categories/${encodeURIComponent(id)}`, { body: JSON.stringify(input), method: 'PUT' }, { csrf: true })
}

export function deleteNewsCategory(id: string) {
  return request<{ deleted: boolean }>(`${NEWS_BASE}/categories/${encodeURIComponent(id)}`, { method: 'DELETE' }, { csrf: true })
}

export function getNewsCategoryHistory(id: string) {
  return request<{ items: AuditEntry[] }>(`${NEWS_BASE}/categories/${encodeURIComponent(id)}/history`)
}

export function listNewsPosts(filters: { categoryId: string; page: number; pageSize: number; search: string; status: NewsStatusFilter }) {
  const params = new URLSearchParams({ page: String(filters.page), pageSize: String(filters.pageSize), status: filters.status })
  if (filters.categoryId !== 'all') params.set('categoryId', filters.categoryId)
  if (filters.search.trim()) params.set('search', filters.search.trim())
  return request<NewsPostList>(`${NEWS_BASE}/posts?${params.toString()}`)
}

export function getNewsPost(id: string) {
  return request<NewsPostAdmin>(`${NEWS_BASE}/posts/${encodeURIComponent(id)}`)
}

export function createNewsPost(input: NewsPostInput) {
  return request<NewsPostAdmin>(`${NEWS_BASE}/posts`, { body: JSON.stringify(input), method: 'POST' }, { csrf: true, fallbackMessage: 'Không lưu được bài viết.' })
}

export function updateNewsPost(id: string, input: NewsPostInput) {
  return request<NewsPostAdmin>(`${NEWS_BASE}/posts/${encodeURIComponent(id)}`, { body: JSON.stringify(input), method: 'PUT' }, { csrf: true, fallbackMessage: 'Không lưu được bài viết.' })
}

export function deleteNewsPost(id: string) {
  return request<{ deleted: boolean }>(`${NEWS_BASE}/posts/${encodeURIComponent(id)}`, { method: 'DELETE' }, { csrf: true })
}

export function getNewsPostHistory(id: string) {
  return request<{ items: AuditEntry[] }>(`${NEWS_BASE}/posts/${encodeURIComponent(id)}/history`)
}

export async function uploadNewsImage(file: Blob, fileName: string) {
  if (!SURVEY_QUARTER_IMAGE_TYPES.includes(file.type)) throw new ApiError(422, 'invalid_image', 'Chỉ nhận ảnh JPG, PNG hoặc WebP.')
  if (file.size > SURVEY_QUARTER_IMAGE_MAX_BYTES) throw new ApiError(413, 'file_too_large', 'Ảnh vượt quá 5 MB. Vui lòng chọn ảnh nhỏ hơn.')
  const formData = new FormData()
  formData.append('file', file, fileName)
  return request<{ id: string; url: string }>(`${NEWS_BASE}/images`, { body: formData, method: 'POST' }, { csrf: true, fallbackMessage: 'Không tải được ảnh lên.' })
}
