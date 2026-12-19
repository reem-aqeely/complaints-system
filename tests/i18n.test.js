// Guards the bilingual interface: both languages must cover every key the
// code uses and every code/event/notification the database can produce.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import ar from '../src/i18n/ar.js'
import en from '../src/i18n/en.js'
import { interpolate, lookup } from '../src/lib/i18n.jsx'
import { ACTION_STATUSES, OUTCOMES, PRIORITIES, ROLES, STATUSES, STEPS } from './constants-proxy.js'

const root = fileURLToPath(new URL('..', import.meta.url))

function flatten(obj, prefix = '') {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`])
}

function files(dir, ext) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p, ext) : ext.some((e) => p.endsWith(e)) ? [p] : []
  })
}

const read = (p) => readFileSync(p, 'utf8')
const src = files(join(root, 'src'), ['.jsx', '.js']).filter((f) => !f.includes('i18n')).map(read).join('\n')
const sql = files(join(root, 'supabase', 'migrations'), ['.sql']).map(read).join('\n')
const functionsTs = files(join(root, 'supabase', 'functions'), ['.ts']).map(read).join('\n')

const has = (key) => typeof lookup(ar, key) === 'string' && typeof lookup(en, key) === 'string'
const missing = (keys) => keys.filter((k) => !has(k))

describe('dictionaries', () => {
  it('Arabic and English define exactly the same keys', () => {
    const a = new Set(flatten(ar))
    const e = new Set(flatten(en))
    expect([...a].filter((k) => !e.has(k))).toEqual([])
    expect([...e].filter((k) => !a.has(k))).toEqual([])
  })

  it('use the same {placeholders} in both languages', () => {
    const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',')
    const bad = flatten(ar).filter((k) => ph(lookup(ar, k)) !== ph(lookup(en, k)))
    expect(bad).toEqual([])
  })

  it('interpolates parameters', () => {
    expect(interpolate('Due {date}', { date: '1 Jan' })).toBe('Due 1 Jan')
    expect(interpolate('{a} and {b}', { a: 1 })).toBe('1 and {b}')
  })
})

describe('coverage of keys used in the code', () => {
  it('every static t("...") key exists', () => {
    const keys = [...src.matchAll(/\bt\(['`]([a-zA-Z0-9_.]+)['`]/g)].map((m) => m[1])
    const navKeys = [...src.matchAll(/key: '([a-zA-Z0-9_.]+)'/g)].map((m) => m[1])
    expect(missing([...new Set([...keys, ...navKeys])])).toEqual([])
  })

  it('every enum value has a label', () => {
    const keys = [
      ...STATUSES.map((s) => `status.${s}`), ...STEPS.map((s) => `step.${s}`),
      ...PRIORITIES.map((p) => `priority.${p}`), ...OUTCOMES.map((o) => `outcome.${o}`),
      ...ROLES.map((r) => `role.${r}`), ...ACTION_STATUSES.map((s) => `actionStatus.${s}`),
      ...['open', 'answered', 'cancelled'].map((s) => `requestStatus.${s}`),
      ...['provider', 'department', 'complainant'].map((s) => `requestTarget.${s}`),
      ...['email', 'nafath', 'phone', 'seed'].map((s) => `authMethod.${s}`),
      ...['telecom', 'technology', 'space'].map((s) => `sector.${s}`),
    ]
    expect(missing(keys)).toEqual([])
  })
})

describe('coverage of codes produced by the backend', () => {
  it('every error code raised in SQL or Edge Functions is translated', () => {
    const fromSql = [...sql.matchAll(/raise exception '([A-Z_]+)'/g)].map((m) => m[1])
    const fromFns = [...functionsTs.matchAll(/(?:AppError|error:)\s*\(?\s*"([A-Z_]+)"/g)].map((m) => m[1])
    const fromFail = [...functionsTs.matchAll(/fail\("([A-Z_]+)"/g)].map((m) => m[1])
    const codes = [...new Set([...fromSql, ...fromFns, ...fromFail])].filter((c) => !['METHOD_NOT_ALLOWED', 'UNKNOWN_ACTION'].includes(c))
    expect(codes.length).toBeGreaterThan(30)
    expect(missing(codes.map((c) => `errors.${c}`))).toEqual([])
  })

  it('every event type written by the workflow has a label', () => {
    const types = new Set([
      ...[...sql.matchAll(/_log\([^,]+,\s*'([a-z_]+)'/g)].map((m) => m[1]),
      ...[...sql.matchAll(/event_type,[^)]*\)\s*values\s*\([^,]+,[^,]+,\s*'([a-z_]+)'/g)].map((m) => m[1]),
      'sla_breached',
    ])
    expect(types.size).toBeGreaterThan(15)
    expect(missing([...types].map((t) => `event.${t}`))).toEqual([])
  })

  it('every notification type has a message', () => {
    const types = new Set([
      ...[...sql.matchAll(/_notify\([^;]*?'([a-z_]+)',\s*(?:v_meta|jsonb_build_object)/g)].map((m) => m[1]),
      ...[...sql.matchAll(/_notify_role\('[a-z]+',\s*[^,]+,\s*'([a-z_]+)'/g)].map((m) => m[1]),
      'welcome',
    ])
    expect(types.size).toBeGreaterThan(12)
    expect(missing([...types].map((t) => `notif.${t}`))).toEqual([])
  })
})
