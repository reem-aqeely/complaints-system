import { describe, expect, it } from 'vitest'
import {
  idTypeFor, isStrongPassword, isValidEmail, isValidIdNumber, isValidSaudiId, normalizePhone, slaInfo,
  validateComplaint, validateFile,
} from '../src/lib/validation.js'

describe('identity validation', () => {
  it('accepts national IDs starting with 1 and Iqama starting with 2', () => {
    expect(isValidSaudiId('1012345678', 'national_id')).toBe(true)
    expect(isValidSaudiId('2123456789', 'iqama')).toBe(true)
    expect(isValidSaudiId('2123456789', 'national_id')).toBe(false)
    expect(isValidSaudiId('101234567', 'national_id')).toBe(false)
    expect(isValidSaudiId('10123456789')).toBe(false)
    expect(isValidSaudiId('abcdefghij')).toBe(false)
  })
  it('validates passports', () => {
    expect(isValidIdNumber('P1234567', 'passport')).toBe(true)
    expect(isValidIdNumber('P12', 'passport')).toBe(false)
    expect(isValidIdNumber('P-123456', 'passport')).toBe(false)
  })
  it('maps beneficiary type to the required document', () => {
    expect(idTypeFor('citizen')).toBe('national_id')
    expect(idTypeFor('resident')).toBe('iqama')
    expect(idTypeFor('visitor')).toBe('passport')
  })
})

describe('contact validation', () => {
  it('normalises Saudi and international mobile numbers to E.164', () => {
    expect(normalizePhone('0501234567')).toBe('+966501234567')
    expect(normalizePhone('050 123 4567')).toBe('+966501234567')
    expect(normalizePhone('966501234567')).toBe('+966501234567')
    expect(normalizePhone('+447700900123')).toBe('+447700900123')
    expect(normalizePhone('00447700900123')).toBe('+447700900123')
    expect(normalizePhone('12345')).toBeNull()
    expect(normalizePhone('')).toBeNull()
  })
  it('validates emails and password strength', () => {
    expect(isValidEmail('a@b.sa')).toBe(true)
    expect(isValidEmail('a@b')).toBe(false)
    expect(isStrongPassword('Demo@12345')).toBe(true)
    expect(isStrongPassword('password')).toBe(false)
    expect(isStrongPassword('12345678')).toBe(false)
    expect(isStrongPassword('ab1')).toBe(false)
  })
})

describe('files', () => {
  it('rejects disallowed types and files over 10 MB', () => {
    expect(validateFile({ type: 'application/pdf', size: 1024 })).toBeNull()
    expect(validateFile({ type: 'application/x-msdownload', size: 1024 })).toBe('errors.FILE_TYPE')
    expect(validateFile({ type: 'image/png', size: 11 * 1024 * 1024 })).toBe('errors.FILE_SIZE')
  })
})

describe('SLA indicator', () => {
  const now = new Date('2026-12-18T10:00:00Z')
  it('reports remaining, soon, overdue, paused and done', () => {
    expect(slaInfo('2026-12-28T10:00:00Z', 'in_study', now)).toEqual({ state: 'ok', days: 10 })
    expect(slaInfo('2026-12-19T10:00:00Z', 'in_study', now).state).toBe('soon')
    expect(slaInfo('2026-12-15T10:00:00Z', 'in_study', now)).toEqual({ state: 'overdue', days: 3 })
    expect(slaInfo('2026-12-15T10:00:00Z', 'returned', now).state).toBe('paused')
    expect(slaInfo('2026-12-15T10:00:00Z', 'closed', now).state).toBe('done')
    expect(slaInfo(null, 'in_study', now).state).toBe('none')
  })
})

describe('complaint wizard completeness rules', () => {
  const complete = {
    contacted_provider: true, provider_ticket_no: 'NJ-1', provider_id: 'p', category_id: 'c',
    incident_date: '2026-12-01', title: 'High bill', description: 'x'.repeat(40),
  }
  it('blocks complaints when the provider was not contacted first', () => {
    expect(validateComplaint({ ...complete, contacted_provider: false }, 0).contacted_provider).toBe('errors.PROVIDER_FIRST')
    expect(validateComplaint({ ...complete, provider_ticket_no: ' ' }, 0).provider_ticket_no).toBe('errors.PROVIDER_TICKET_REQUIRED')
  })
  it('requires provider, category, a past date, a title and a 30+ character description', () => {
    expect(validateComplaint(complete, 2)).toEqual({})
    expect(validateComplaint({ ...complete, provider_id: '' }, 1).provider_id).toBe('errors.REQUIRED')
    expect(validateComplaint({ ...complete, incident_date: '2999-01-01' }, 1).incident_date).toBe('errors.INCIDENT_DATE_FUTURE')
    expect(validateComplaint({ ...complete, title: 'abc' }, 2).title).toBe('errors.TITLE_REQUIRED')
    expect(validateComplaint({ ...complete, description: 'too short' }, 2).description).toBe('errors.DESCRIPTION_TOO_SHORT')
  })
  it('only validates the steps reached so far', () => {
    expect(validateComplaint({ ...complete, title: '' }, 1)).toEqual({})
  })
})
