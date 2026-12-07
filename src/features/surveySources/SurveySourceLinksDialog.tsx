import { useEffect, useRef, useState } from 'react'
import { CircleAlert, Copy, ExternalLink, QrCode, X } from 'lucide-react'
import { formatNumber } from '@/lib/format'
import { copyText, downloadQrCode, qrCodeDataUrl } from '@/lib/shareLink'
import { useDialogKeyboard } from '@/lib/useDialogKeyboard'
import type { SurveySource } from '@/types'
import {
  roundtableRegistrationQrFileName,
  roundtableRegistrationUrl,
  SOURCE_LINK_LANGUAGES,
  surveySourceQrFileName,
  surveySourceUrl,
  type SourceLinkLanguage,
} from './surveySourceLinks'

type LanguageCounts = { en: number; vi: number }

type LinkGroup = {
  counts: LanguageCounts
  countUnit: string
  fileName: (language: SourceLinkLanguage) => string
  help: string
  key: 'survey' | 'roundtable'
  qrName: string
  title: string
  url: (language: SourceLinkLanguage) => string
}

// Small QR code shown next to a link, so the admin can check it before downloading the print size.
function QrPreview({ label, url }: { label: string; url: string }) {
  const [dataUrl, setDataUrl] = useState('')
  useEffect(() => {
    let active = true
    qrCodeDataUrl(url, 240).then((next) => { if (active) setDataUrl(next) }).catch(() => { if (active) setDataUrl('') })
    return () => { active = false }
  }, [url])
  return (
    <span className="source-link-qr">
      {dataUrl ? <img alt={label} height={104} src={dataUrl} width={104} /> : <QrCode aria-hidden="true" size={28} />}
    </span>
  )
}

// Every link and QR code of one invitation source: the survey (selected quarter) and the CEO
// Roundtable registration (the Roundtable open for registration), each in Vietnamese and English.
export function SurveySourceLinksDialog({
  onClose,
  roundtableCounts,
  roundtableQuarterLabel,
  source,
  surveyQuarterLabel,
  surveyVersion,
}: {
  onClose: () => void
  roundtableCounts: LanguageCounts
  roundtableQuarterLabel: string
  source: SurveySource
  surveyQuarterLabel: string
  surveyVersion: string
}) {
  const dialogRef = useRef<HTMLElement>(null)
  useDialogKeyboard(true, dialogRef, { onEscape: onClose })
  const [status, setStatus] = useState('')
  const [downloading, setDownloading] = useState('')

  const groups: LinkGroup[] = [
    {
      counts: source.submissionCountsByLanguage,
      countUnit: 'bài nộp',
      fileName: (language) => surveySourceQrFileName(source.code, surveyVersion, language),
      help: `Mở thẳng phần giới thiệu khảo sát ${surveyQuarterLabel}. Được tính khi người được mời nộp bài khảo sát.`,
      key: 'survey',
      qrName: `khảo sát ${surveyQuarterLabel}`,
      title: `Khảo sát · ${surveyQuarterLabel}`,
      url: (language) => surveySourceUrl(source.code, surveyVersion, language),
    },
    {
      counts: roundtableCounts,
      countUnit: 'đăng ký',
      fileName: (language) => roundtableRegistrationQrFileName(language, source.code),
      help: 'Mở trang chủ CWI và hiện ngay form đăng ký CEO Roundtable đang mở đăng ký. Được tính khi người được mời đăng ký, kể cả khi họ đăng ký ở cuối bài khảo sát.',
      key: 'roundtable',
      qrName: `CEO Roundtable ${roundtableQuarterLabel}`,
      title: `CEO Roundtable · ${roundtableQuarterLabel}`,
      url: (language) => roundtableRegistrationUrl(language, source.code),
    },
  ]

  async function copyLink(group: LinkGroup, language: SourceLinkLanguage, name: string) {
    try {
      await copyText(group.url(language))
      setStatus(`Đã sao chép link ${group.qrName} ${name}.`)
    } catch {
      setStatus('Không thể sao chép link trên trình duyệt này.')
    }
  }

  async function downloadQr(group: LinkGroup, language: SourceLinkLanguage, name: string) {
    const key = `${group.key}-${language}`
    setDownloading(key)
    try {
      await downloadQrCode(group.url(language), group.fileName(language))
      setStatus(`Đã tải mã QR ${group.qrName} ${name}.`)
    } catch {
      setStatus('Không thể tạo mã QR. Vui lòng thử lại.')
    } finally {
      setDownloading('')
    }
  }

  return (
    <div className="report-modal-backdrop" role="presentation">
      <section aria-labelledby="survey-source-links-title" aria-modal="true" className="report-modal source-links-dialog" ref={dialogRef} role="dialog" tabIndex={-1}>
        <div className="report-modal-header">
          <div>
            <p>Link và mã QR</p>
            <h2 id="survey-source-links-title">{source.name}</h2>
          </div>
          <button aria-label="Đóng" className="icon-button" onClick={onClose} type="button">
            <X aria-hidden="true" size={18} />
          </button>
        </div>

        <div className="report-modal-body source-links-body">
          {source.isActive ? null : (
            <div className="report-modal-warning">
              <CircleAlert aria-hidden="true" size={18} />
              <p>Nguồn này đang ngưng: link và mã QR vẫn mở được, nhưng bài nộp và đăng ký mới không được tính cho nguồn này.</p>
            </div>
          )}

          {groups.map((group) => (
            <section aria-labelledby={`source-links-${group.key}`} className="source-links-group" key={group.key}>
              <div className="source-links-group-head">
                <h3 id={`source-links-${group.key}`}>{group.title}</h3>
                <p>{group.help}</p>
              </div>
              <div className="source-links-grid">
                {SOURCE_LINK_LANGUAGES.map(({ label, language, name }) => {
                  const url = group.url(language)
                  const busy = downloading === `${group.key}-${language}`
                  return (
                    <article className="source-link-card" key={language}>
                      <QrPreview label={`Mã QR ${group.qrName} ${name}`} url={url} />
                      <div className="source-link-card-body">
                        <div className="source-link-card-head">
                          <span className={`language-badge is-${language}`}>{label}</span>
                          <span className="source-link-count">{formatNumber(group.counts[language])} {group.countUnit}</span>
                        </div>
                        <a className="source-link-url" href={url} rel="noreferrer" target="_blank">{url}</a>
                        <div className="survey-source-link-actions">
                          <button aria-label={`Sao chép link ${group.qrName} ${name}`} className="mini-link-button" onClick={() => void copyLink(group, language, name)} type="button">
                            <Copy aria-hidden="true" size={14} />
                            <span>Sao chép link</span>
                          </button>
                          <button aria-label={`Tải mã QR ${group.qrName} ${name}`} className="mini-link-button" disabled={busy} onClick={() => void downloadQr(group, language, name)} type="button">
                            <QrCode aria-hidden="true" size={14} />
                            <span>{busy ? 'Đang tạo...' : 'Tải mã QR'}</span>
                          </button>
                          <a aria-label={`Mở link ${group.qrName} ${name}`} className="mini-link-button" href={url} rel="noreferrer" target="_blank">
                            <ExternalLink aria-hidden="true" size={14} />
                            <span>Mở</span>
                          </a>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>
          ))}

          <p className="source-links-note">Người làm khảo sát hoặc đăng ký vẫn tự đổi được ngôn ngữ trên trang. Số theo ngôn ngữ là ngôn ngữ lúc nộp bài hoặc lúc đăng ký.</p>
          {status ? <p aria-live="polite" className="source-links-status">{status}</p> : null}
        </div>

        <div className="report-modal-footer">
          <button className="secondary-button" onClick={onClose} type="button">Đóng</button>
        </div>
      </section>
    </div>
  )
}
