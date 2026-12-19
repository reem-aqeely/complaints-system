// Pure validation helpers — shared by the forms and covered by unit tests.
import { ALLOWED_MIME, MAX_FILE_MB, ID_TYPE_FOR } from './constants.js'

/** Saudi national ID (starts with 1) or Iqama (starts with 2): 10 digits */
export function isValidSaudiId(value, idType) {
  const v = String(value || '').trim()
  if (idType === 'national_id') return /^1\d{9}$/.test(v)
  if (idType === 'iqama') return /^2\d{9}$/.test(v)
  return /^[12]\d{9}$/.test(v)
}

export function isValidPassport(value) {
  return /^[A-Za-z0-9]{6,12}$/.test(String(value || '').trim())
}

export function isValidIdNumber(value, idType) {
  return idType === 'passport' ? isValidPassport(value) : isValidSaudiId(value, idType)
}

/** Normalise a phone number to E.164. Accepts 05XXXXXXXX, 9665XXXXXXXX, +XXXXXXXX, 00XXXXXXXX. */
export function normalizePhone(raw) {
  const p = String(raw || '').replace(/[\s\-()]/g, '')
  if (/^05\d{8}$/.test(p)) return '+966' + p.slice(1)
  if (/^9665\d{8}$/.test(p)) return '+' + p
  if (/^\+\d{8,15}$/.test(p)) return p
  if (/^00\d{8,15}$/.test(p)) return '+' + p.slice(2)
  return null
}

export function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim())
}

/** At least 8 characters with letters and digits */
export function isStrongPassword(value) {
  const v = String(value || '')
  return v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v)
}

export function idTypeFor(beneficiaryType) {
  return ID_TYPE_FOR[beneficiaryType] || null
}

/** Returns an i18n error key or null */
export function validateFile(file) {
  if (!ALLOWED_MIME.includes(file.type)) return 'errors.FILE_TYPE'
  if (file.size > MAX_FILE_MB * 1024 * 1024) return 'errors.FILE_SIZE'
  return null
}

/** SLA status for a complaint: { state: 'ok'|'soon'|'overdue'|'done'|'paused', days } */
export function slaInfo(dueAt, status, now = new Date()) {
  if (!dueAt) return { state: 'none', days: null }
  if (status === 'closed' || status === 'rejected') return { state: 'done', days: null }
  if (status === 'returned') return { state: 'paused', days: null }
  const ms = new Date(dueAt).getTime() - now.getTime()
  const days = Math.ceil(ms / 86400000)
  if (ms < 0) return { state: 'overdue', days: Math.abs(Math.floor(ms / 86400000)) }
  if (days <= 2) return { state: 'soon', days }
  return { state: 'ok', days }
}

/** Validates the complaint wizard; returns { field: i18nKey } */
export function validateComplaint(form, step) {
  const e = {}
  if (step >= 0) {
    if (form.contacted_provider !== true) e.contacted_provider = 'errors.PROVIDER_FIRST'
    if (!String(form.provider_ticket_no || '').trim()) e.provider_ticket_no = 'errors.PROVIDER_TICKET_REQUIRED'
  }
  if (step >= 1) {
    if (!form.provider_id) e.provider_id = 'errors.REQUIRED'
    if (!form.category_id) e.category_id = 'errors.REQUIRED'
    if (form.incident_date && new Date(form.incident_date) > new Date()) e.incident_date = 'errors.INCIDENT_DATE_FUTURE'
  }
  if (step >= 2) {
    if (String(form.title || '').trim().length < 5) e.title = 'errors.TITLE_REQUIRED'
    if (String(form.description || '').trim().length < 30) e.description = 'errors.DESCRIPTION_TOO_SHORT'
  }
  return e
}
