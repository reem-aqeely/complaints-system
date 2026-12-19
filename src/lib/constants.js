// Complaint lifecycle -------------------------------------------------
export const STATUSES = [
  'submitted', 'returned', 'in_study', 'pending_committee', 'in_execution', 'closed', 'rejected',
]
export const OPEN_STATUSES = ['submitted', 'returned', 'in_study', 'pending_committee', 'in_execution']
export const FINAL_STATUSES = ['closed', 'rejected']

/** Main path shown in the progress stepper */
export const STEPS = ['submitted', 'in_study', 'pending_committee', 'in_execution', 'closed']

/** Badge colours per status (Tailwind classes built from the CST palette) */
export const STATUS_TONE = {
  submitted: 'bg-peri-50 text-[#3b4bc4] ring-peri/40',
  returned: 'bg-warn-50 text-warn ring-warn/30',
  in_study: 'bg-brand-50 text-brand ring-brand/25',
  pending_committee: 'bg-grape-50 text-grape ring-grape/25',
  in_execution: 'bg-aqua-50 text-aqua-700 ring-aqua/40',
  closed: 'bg-ok-50 text-ok ring-ok/25',
  rejected: 'bg-danger-50 text-danger ring-danger/25',
}

export const STATUS_DOT = {
  submitted: 'bg-peri',
  returned: 'bg-warn',
  in_study: 'bg-brand',
  pending_committee: 'bg-grape',
  in_execution: 'bg-aqua',
  closed: 'bg-ok',
  rejected: 'bg-danger',
}

export const PRIORITIES = ['low', 'normal', 'high', 'urgent']
export const PRIORITY_TONE = {
  low: 'bg-surface text-mist ring-line-strong',
  normal: 'bg-surface text-dusk ring-line-strong',
  high: 'bg-warn-50 text-warn ring-warn/30',
  urgent: 'bg-danger-50 text-danger ring-danger/25',
}

export const OUTCOMES = ['upheld', 'partially_upheld', 'not_upheld']
export const OUTCOME_TONE = {
  upheld: 'bg-ok-50 text-ok ring-ok/25',
  partially_upheld: 'bg-warn-50 text-warn ring-warn/30',
  not_upheld: 'bg-surface text-dusk ring-line-strong',
}

// Users ----------------------------------------------------------------
export const ROLES = ['beneficiary', 'supervisor', 'researcher', 'department', 'provider', 'committee', 'admin']
export const STAFF_ROLES = ['supervisor', 'researcher', 'committee', 'department', 'provider', 'admin']
export const INTERNAL_ROLES = ['supervisor', 'researcher', 'committee', 'admin']
export const BENEFICIARY_TYPES = ['citizen', 'resident', 'visitor']

/** Identity document required for each beneficiary type */
export const ID_TYPE_FOR = { citizen: 'national_id', resident: 'iqama', visitor: 'passport' }

/** Landing page after login, per role */
export const ROLE_HOME = {
  beneficiary: '/my',
  supervisor: '/dashboard',
  admin: '/dashboard',
  committee: '/queue',
  researcher: '/queue',
  provider: '/inbox',
  department: '/inbox',
}

// Files ----------------------------------------------------------------
export const MAX_FILE_MB = 10
export const MAX_FILES = 5
export const ALLOWED_MIME = [
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]
