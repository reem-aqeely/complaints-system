import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import ar from '../i18n/ar.js'
import en from '../i18n/en.js'

const dictionaries = { ar, en }
const LangContext = createContext(null)

// Gregorian calendar + Latin digits in Arabic, matching CST documents
const LOCALES = { ar: 'ar-SA-u-ca-gregory-nu-latn', en: 'en-GB' }

export function lookup(dict, key) {
  return key.split('.').reduce((node, part) => (node == null ? undefined : node[part]), dict)
}

export function interpolate(text, params) {
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (_, k) => (params[k] ?? `{${k}}`))
}

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(() => localStorage.getItem('lang') || 'ar')

  useEffect(() => {
    const dir = lang === 'ar' ? 'rtl' : 'ltr'
    document.documentElement.lang = lang
    document.documentElement.dir = dir
    document.title = lookup(dictionaries[lang], 'app.title')
    localStorage.setItem('lang', lang)
  }, [lang])

  const t = useCallback(
    (key, params) => {
      const value = lookup(dictionaries[lang], key) ?? lookup(dictionaries.ar, key)
      return typeof value === 'string' ? interpolate(value, params) : key
    },
    [lang],
  )

  // Has a translation for this key? (used to map backend error codes)
  const has = useCallback((key) => typeof lookup(dictionaries[lang], key) === 'string', [lang])

  const value = useMemo(() => {
    const locale = LOCALES[lang]
    const dateFmt = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' })
    const dateTimeFmt = new Intl.DateTimeFormat(locale, {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    })
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
    const monthFmt = new Intl.DateTimeFormat(locale, { month: 'short' })
    const numFmt = new Intl.NumberFormat(locale)

    return {
      lang,
      dir: lang === 'ar' ? 'rtl' : 'ltr',
      setLang: setLangState,
      toggleLang: () => setLangState((l) => (l === 'ar' ? 'en' : 'ar')),
      t,
      has,
      /** pick name_ar / name_en from a lookup row */
      name: (row) => (row ? row[`name_${lang}`] || row.name_ar || row.name_en : '—'),
      fmtDate: (d) => (d ? dateFmt.format(new Date(d)) : '—'),
      fmtDateTime: (d) => (d ? dateTimeFmt.format(new Date(d)) : '—'),
      fmtMonth: (d) => (d ? monthFmt.format(new Date(d)) : '—'),
      fmtNumber: (n) => (n == null ? '—' : numFmt.format(n)),
      fmtRelative: (d) => {
        if (!d) return '—'
        const diff = (new Date(d).getTime() - Date.now()) / 1000
        const abs = Math.abs(diff)
        if (abs < 60) return rtf.format(Math.round(diff), 'second')
        if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute')
        if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour')
        if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day')
        return dateFmt.format(new Date(d))
      },
    }
  }, [lang, t, has])

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}

export function useI18n() {
  const ctx = useContext(LangContext)
  if (!ctx) throw new Error('useI18n must be used inside <LangProvider>')
  return ctx
}
