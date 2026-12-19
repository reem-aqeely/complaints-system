// Thin data-access layer over Supabase. Reads go through RLS-protected
// tables; every workflow change goes through a database function (RPC).
import { supabase } from './supabase.js'

/** Error carrying a stable code (e.g. PROVIDER_FIRST) that the UI translates */
export class AppError extends Error {
  constructor(code, detail) {
    super(code)
    this.code = code
    this.detail = detail
  }
}

function toAppError(error) {
  if (!error) return null
  const msg = error.message || ''
  if (/^[A-Z][A-Z0-9_]+$/.test(msg)) return new AppError(msg, error.details)
  if (/Invalid login credentials/i.test(msg)) return new AppError('INVALID_CREDENTIALS')
  if (/already registered|already been registered/i.test(msg)) return new AppError('EMAIL_EXISTS')
  if (/Email not confirmed/i.test(msg)) return new AppError('EMAIL_NOT_CONFIRMED')
  if (/rate limit/i.test(msg)) return new AppError('RATE_LIMITED')
  if (/duplicate key value.*identity/i.test(msg) || /profiles_identity_uq/.test(msg)) return new AppError('IDENTITY_EXISTS')
  if (/profiles_phone_uq/.test(msg)) return new AppError('PHONE_EXISTS')
  if (/Failed to fetch|NetworkError/i.test(msg)) return new AppError('NETWORK')
  console.error(error)
  return new AppError('UNKNOWN', msg)
}

async function unwrap(promise) {
  const { data, error } = await promise
  if (error) throw toAppError(error)
  return data
}

export function rpc(name, args) {
  return unwrap(supabase.rpc(name, args))
}

/** Call an Edge Function and surface its { error } code */
export async function callFunction(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let code = 'UNKNOWN'
    try {
      const payload = await error.context?.json?.()
      if (payload?.error) code = payload.error
    } catch {
      /* body was not JSON */
    }
    if (code === 'UNKNOWN' && /Failed to send|fetch/i.test(error.message)) code = 'FUNCTION_UNAVAILABLE'
    throw new AppError(code)
  }
  if (data?.error) throw new AppError(data.error)
  return data
}

// ---------------------------------------------------------------- auth
export async function signInWithEmail(email, password) {
  return unwrap(supabase.auth.signInWithPassword({ email: email.trim(), password }))
}

export async function signUpWithEmail({ email, password, ...meta }) {
  return unwrap(
    supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: meta, emailRedirectTo: window.location.origin + '/login' },
    }),
  )
}

/** Exchange a one-time token from the auth-sim function for a session */
export async function exchangeToken(tokenHash) {
  const first = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' })
  if (!first.error) return first.data
  return unwrap(supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' }))
}

// ------------------------------------------------------------- lookups
export async function fetchLookups() {
  const [teams, departments, providers, categories, staff] = await Promise.all([
    unwrap(supabase.from('teams').select('*').order('name_ar')),
    unwrap(supabase.from('departments').select('*').order('name_ar')),
    unwrap(supabase.from('service_providers').select('*').order('name_ar')),
    unwrap(supabase.from('complaint_categories').select('*').order('name_ar')),
    unwrap(supabase.from('profiles').select('id, full_name, role, team_id, department_id, provider_id, is_active').neq('role', 'beneficiary')),
  ])
  return { teams, departments, providers, categories, staff }
}

// ---------------------------------------------------------- complaints
export async function listComplaints(filters = {}) {
  let q = supabase.from('complaints').select('*').order('submitted_at', { ascending: false })
  if (filters.status?.length) q = q.in('status', filters.status)
  if (filters.team_id) q = q.eq('team_id', filters.team_id)
  if (filters.provider_id) q = q.eq('provider_id', filters.provider_id)
  if (filters.category_id) q = q.eq('category_id', filters.category_id)
  if (filters.assigned_to) q = q.eq('assigned_to', filters.assigned_to)
  if (filters.complainant_id) q = q.eq('complainant_id', filters.complainant_id)
  if (filters.overdue) q = q.lt('sla_due_at', new Date().toISOString())
  if (filters.search) {
    const s = filters.search.replace(/[%,()]/g, ' ').trim()
    if (s) q = q.or(`ref_no.ilike.%${s}%,title.ilike.%${s}%`)
  }
  q = q.limit(filters.limit || 300)
  return unwrap(q)
}

export async function getComplaintBundle(id) {
  const [complaint, events, requests, recommendations, decision, actions, attachments] = await Promise.all([
    unwrap(supabase.from('complaints').select('*').eq('id', id).maybeSingle()),
    unwrap(supabase.from('complaint_events').select('*').eq('complaint_id', id).order('created_at')),
    unwrap(supabase.from('info_requests').select('*').eq('complaint_id', id).order('created_at')),
    unwrap(supabase.from('recommendations').select('*').eq('complaint_id', id).order('version', { ascending: false })),
    unwrap(supabase.from('decisions').select('*').eq('complaint_id', id).maybeSingle()),
    unwrap(supabase.from('decision_actions').select('*').eq('complaint_id', id).order('created_at')),
    unwrap(supabase.from('attachments').select('*').eq('complaint_id', id).order('created_at')),
  ])
  return { complaint, events, requests, recommendations, decision, actions, attachments }
}

export async function getProfile(id) {
  return unwrap(supabase.from('profiles').select('*').eq('id', id).maybeSingle())
}

/** Open requests addressed to the current provider/department/complainant */
export async function listMyOpenRequests() {
  return unwrap(supabase.from('info_requests').select('*').eq('status', 'open').order('due_at'))
}

export async function listInboxRequests() {
  return unwrap(supabase.from('info_requests').select('*').order('created_at', { ascending: false }).limit(200))
}

export async function listInboxActions() {
  return unwrap(supabase.from('decision_actions').select('*').order('due_date').limit(200))
}

export async function listComplaintsByIds(ids) {
  if (!ids.length) return []
  return unwrap(supabase.from('complaints').select('id, ref_no, title, status, provider_id, category_id').in('id', ids))
}

// ---------------------------------------------------------- attachments
export async function uploadAttachment(complaintId, file, { requestId, actionId, visibility } = {}) {
  const safe = file.name.replace(/[^\w.-]+/g, '_').slice(-80)
  const path = `${complaintId}/${crypto.randomUUID()}-${safe}`
  await unwrap(supabase.storage.from('attachments').upload(path, file, { contentType: file.type, upsert: false }))
  return unwrap(
    supabase.from('attachments').insert({
      complaint_id: complaintId,
      request_id: requestId || null,
      action_id: actionId || null,
      file_name: file.name,
      storage_path: path,
      mime_type: file.type,
      size_bytes: file.size,
      visibility: visibility || 'public',
    }).select().single(),
  )
}

export async function attachmentUrl(path) {
  const data = await unwrap(supabase.storage.from('attachments').createSignedUrl(path, 60))
  return data.signedUrl
}

// -------------------------------------------------------- notifications
export async function listNotifications(limit = 50) {
  return unwrap(supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(limit))
}

export async function markNotificationsRead(ids) {
  if (!ids.length) return
  await unwrap(supabase.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids))
}

// --------------------------------------------------------------- admin
export async function listProfiles() {
  return unwrap(supabase.from('profiles').select('*').order('created_at', { ascending: false }))
}

export async function upsertLookup(table, row) {
  const { id, ...rest } = row
  const q = id ? supabase.from(table).update(rest).eq('id', id) : supabase.from(table).insert(rest)
  return unwrap(q.select().single())
}

export async function updateOwnProfile(id, patch) {
  return unwrap(supabase.from('profiles').update(patch).eq('id', id).select().single())
}
