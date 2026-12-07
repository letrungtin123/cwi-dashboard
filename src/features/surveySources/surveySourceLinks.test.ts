import { describe, expect, it } from 'vitest'
import { getLandingUrl } from '@/lib/landing'
import { roundtableRegistrationQrFileName, roundtableRegistrationUrl, SOURCE_LINK_LANGUAGES, surveySourceQrFileName, surveySourceUrl } from './surveySourceLinks'

describe('source links per language', () => {
  it('keeps the Vietnamese 2026Q4 link identical to the QR codes already printed', () => {
    expect(surveySourceUrl('cwi', '2026Q4', 'vi')).toBe(getLandingUrl('/survey?entry=qr&src=cwi'))
    expect(surveySourceUrl('cwi', '2026Q3', 'vi')).toBe(getLandingUrl('/survey?entry=qr&src=cwi&q=2026Q3'))
  })

  it('opens the English link in English', () => {
    expect(surveySourceUrl('cwi', '2026Q4', 'en')).toBe(getLandingUrl('/survey?entry=qr&src=cwi&lang=en'))
    expect(surveySourceUrl('cwi', '2026Q3', 'en')).toBe(getLandingUrl('/survey?entry=qr&src=cwi&q=2026Q3&lang=en'))
  })

  it('names each QR file after its language', () => {
    expect(surveySourceQrFileName('cwi', '2026Q4', 'vi')).toBe('ma-qr-khao-sat-cwi-2026Q4-vi.png')
    expect(surveySourceQrFileName('cwi', '2026Q4', 'en')).toBe('ma-qr-khao-sat-cwi-2026Q4-en.png')
    expect(SOURCE_LINK_LANGUAGES.map((item) => item.language)).toEqual(['vi', 'en'])
  })
})

describe('CEO Roundtable registration links', () => {
  it('keeps the general Vietnamese link identical to the one already shared', () => {
    expect(roundtableRegistrationUrl('vi')).toBe(getLandingUrl('/?register=roundtable'))
    expect(roundtableRegistrationUrl('en')).toBe(getLandingUrl('/?register=roundtable&lang=en'))
  })

  it('carries the source code, with no quarter', () => {
    expect(roundtableRegistrationUrl('vi', 'cwi')).toBe(getLandingUrl('/?register=roundtable&src=cwi'))
    expect(roundtableRegistrationUrl('en', 'cwi')).toBe(getLandingUrl('/?register=roundtable&src=cwi&lang=en'))
  })

  it('names each QR file after its source and language', () => {
    expect(roundtableRegistrationQrFileName('vi', 'cwi')).toBe('ma-qr-roundtable-cwi-vi.png')
    expect(roundtableRegistrationQrFileName('en')).toBe('ma-qr-dang-ky-roundtable-en.png')
  })
})
