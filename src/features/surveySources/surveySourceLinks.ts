import { getLandingUrl } from '@/lib/landing'

// Same rule as the backend and the database: lowercase letters, digits and inner
// hyphens, 1-48 characters.
export const SURVEY_SOURCE_CODE_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/

// Quarter opened by a source link without a quarter: every link shared before links had one
// (they were made for the 2026Q4 campaign). Same value as on the landing page.
export const SOURCE_LINK_DEFAULT_VERSION = '2026Q4'

// Each source has a link (and QR code) per language: the survey opens in that language, and the
// respondent can still switch on the page. The Vietnamese link has no lang: every link and QR
// code shared before there were two is the Vietnamese one, and the survey opens a source link
// without lang in Vietnamese.
export type SourceLinkLanguage = 'vi' | 'en'

export const SOURCE_LINK_LANGUAGES: ReadonlyArray<{ language: SourceLinkLanguage; label: string; name: string }> = [
  { label: 'Tiếng Việt', language: 'vi', name: 'tiếng Việt' },
  { label: 'English', language: 'en', name: 'tiếng Anh' },
]

// Survey link of a source for one quarter and language. entry=qr opens that quarter's intro
// screen directly, with a fresh session. The 2026Q4 Vietnamese link keeps the form already
// printed on ads and QR codes.
export function surveySourceUrl(code: string, surveyVersion: string, language: SourceLinkLanguage) {
  const quarter = surveyVersion === SOURCE_LINK_DEFAULT_VERSION ? '' : `&q=${encodeURIComponent(surveyVersion)}`
  const lang = language === 'en' ? '&lang=en' : ''
  return getLandingUrl(`/survey?entry=qr&src=${encodeURIComponent(code)}${quarter}${lang}`)
}

export function surveySourceQrFileName(code: string, surveyVersion: string, language: SourceLinkLanguage) {
  return `ma-qr-khao-sat-${code}-${surveyVersion}-${language}.png`
}

// CEO Roundtable registration link: the CWI home page opens with the registration form of the
// Roundtable open for registration. It has no quarter, so a link always opens the current
// Roundtable. Like the survey links, the one without lang opens in Vietnamese. With a source code,
// the registration is credited to that source.
export function roundtableRegistrationUrl(language: SourceLinkLanguage, code?: string) {
  const source = code ? `&src=${encodeURIComponent(code)}` : ''
  const lang = language === 'en' ? '&lang=en' : ''
  return getLandingUrl(`/?register=roundtable${source}${lang}`)
}

export function roundtableRegistrationQrFileName(language: SourceLinkLanguage, code?: string) {
  return code ? `ma-qr-roundtable-${code}-${language}.png` : `ma-qr-dang-ky-roundtable-${language}.png`
}

// "2026Q3" -> "Q3/2026".
export function shortQuarterLabel(surveyVersion: string) {
  const match = /^(\d{4})Q([1-4])$/.exec(surveyVersion)
  return match ? `Q${match[2]}/${match[1]}` : surveyVersion
}

// Suggests a code from the source name: "VCCI Hồ Chí Minh" -> "vcci-ho-chi-minh".
export function suggestSurveySourceCode(name: string) {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 48)
    .replace(/-+$/, '')
}
