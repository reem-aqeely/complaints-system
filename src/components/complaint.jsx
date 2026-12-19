import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Ban, Check, CheckCircle2, ChevronLeft, ChevronRight, CircleDot, Download, FileText, Gavel, Image, Lock,
  MessageSquareText, Paperclip, RotateCcw, Send, ShieldAlert, Star, UserCheck,
} from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { useLookups } from '../lib/lookups.jsx'
import { STEPS } from '../lib/constants.js'
import { attachmentUrl } from '../lib/api.js'
import { useErrorText } from '../lib/hooks.js'
import { toast } from 'sonner'
import { Badge, PriorityBadge, SlaBadge, StatusBadge, cx } from './ui.jsx'

// ------------------------------------------------------------- stepper
export function StatusStepper({ status }) {
  const { t } = useI18n()
  const rejected = status === 'rejected'
  const current = status === 'returned' ? 0 : STEPS.indexOf(status)

  return (
    <ol className="flex w-full items-start" aria-label={t('detail.progress')}>
      {STEPS.map((step, i) => {
        const done = !rejected && (i < current || status === 'closed')
        const active = !rejected && i === current && status !== 'closed'
        const isLast = i === STEPS.length - 1
        return (
          <li key={step} className="relative flex flex-1 flex-col items-center text-center">
            {!isLast && (
              <span className={cx('absolute top-4 h-0.5 w-full ltr:left-1/2 rtl:right-1/2', done ? 'bg-brand' : 'bg-line-strong')} />
            )}
            <span
              className={cx(
                'relative z-10 grid size-8 place-items-center rounded-full border-2 text-xs font-bold',
                done && 'border-brand bg-brand text-white',
                active && (status === 'returned' ? 'border-warn bg-warn-50 text-warn' : 'border-brand bg-white text-brand ring-4 ring-brand-50'),
                !done && !active && 'border-line-strong bg-white text-mist',
                rejected && i === 0 && 'border-danger bg-danger text-white',
              )}
            >
              {rejected && i === 0 ? <Ban className="size-4" /> : done ? <Check className="size-4" /> : i + 1}
            </span>
            <span className={cx('mt-2 px-1 text-[11px] leading-tight sm:text-xs', active || done ? 'font-medium text-ink' : 'text-mist')}>
              {rejected && i === 0 ? t('status.rejected') : status === 'returned' && i === 0 ? t('status.returned') : t(`step.${step}`)}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

// ------------------------------------------------------------ timeline
const EVENT_ICON = {
  submitted: Send, resubmitted: RotateCcw, accepted: CheckCircle2, assigned: UserCheck, reassigned: UserCheck,
  returned: RotateCcw, rejected: Ban, info_requested: MessageSquareText, info_responded: MessageSquareText,
  info_cancelled: MessageSquareText, note: FileText, recommendation_submitted: FileText, under_committee_review: Gavel,
  committee_returned: RotateCcw, decision_issued: Gavel, action_completed: CheckCircle2, action_verified: CheckCircle2,
  action_reopened: RotateCcw, closed: CheckCircle2, rated: Star, sla_breached: ShieldAlert,
}
const EVENT_TONE = {
  rejected: 'bg-danger text-white', sla_breached: 'bg-danger text-white', returned: 'bg-warn text-white',
  decision_issued: 'bg-grape text-white', closed: 'bg-ok text-white', accepted: 'bg-brand text-white',
}

export function Timeline({ events, internal }) {
  const { t, fmtDateTime } = useI18n()
  const { staffById } = useLookups()
  if (!events.length) return <p className="py-6 text-center text-sm text-mist">{t('detail.noEvents')}</p>

  return (
    <ol className="relative space-y-5 ps-2">
      <span className="absolute inset-y-2 start-[1.05rem] w-px bg-line-strong" aria-hidden />
      {[...events].reverse().map((e) => {
        const Icon = EVENT_ICON[e.event_type] || CircleDot
        const actor = internal && e.actor_id ? staffById[e.actor_id]?.full_name : null
        return (
          <li key={e.id} className="relative flex gap-3">
            <span className={cx('relative z-10 grid size-7 shrink-0 place-items-center rounded-full ring-4 ring-white', EVENT_TONE[e.event_type] || 'bg-peri-50 text-brand')}>
              <Icon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1 pb-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="text-sm font-medium text-ink">{t(`event.${e.event_type}`, eventParams(e, t))}</p>
                {internal && e.visibility === 'internal' && (
                  <Badge className="bg-surface text-mist ring-line-strong"><Lock className="size-3" />{t('detail.internal')}</Badge>
                )}
              </div>
              <p className="mt-0.5 text-xs text-mist">
                {fmtDateTime(e.created_at)}
                {' · '}
                {actor || (e.actor_role ? t(`role.${e.actor_role}`) : t('role.system'))}
              </p>
              {e.note && <p className="mt-2 rounded-md bg-surface-2 px-3 py-2 text-sm leading-relaxed whitespace-pre-line text-dusk">{e.note}</p>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

function eventParams(e, t) {
  const m = e.meta || {}
  return {
    target: m.target ? t(`requestTarget.${m.target}`) : '',
    outcome: m.outcome ? t(`outcome.${m.outcome}`) : '',
    rating: m.rating ?? '',
    version: m.version ?? '',
    description: m.description ?? '',
  }
}

// --------------------------------------------------------- attachments
export function AttachmentList({ items, internal }) {
  const { t, fmtDateTime } = useI18n()
  const errorText = useErrorText()
  const [busy, setBusy] = useState(null)

  if (!items.length) return <p className="py-6 text-center text-sm text-mist">{t('detail.noAttachments')}</p>

  const open = async (a) => {
    setBusy(a.id)
    try {
      window.open(await attachmentUrl(a.storage_path), '_blank', 'noopener')
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <ul className="divide-y divide-line">
      {items.map((a) => {
        const Icon = a.mime_type?.startsWith('image/') ? Image : a.mime_type === 'application/pdf' ? FileText : Paperclip
        return (
          <li key={a.id} className="flex items-center gap-3 py-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-md bg-peri-50 text-brand">
              <Icon className="size-4.5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">{a.file_name}</p>
              <p className="text-xs text-mist">
                {t(`role.${a.uploader_role || 'beneficiary'}`)} · {fmtDateTime(a.created_at)}
                {a.size_bytes ? <span className="ltr-nums"> · {(a.size_bytes / 1024 / 1024).toFixed(1)} MB</span> : null}
              </p>
            </div>
            {internal && a.visibility === 'internal' && (
              <Badge className="bg-surface text-mist ring-line-strong"><Lock className="size-3" />{t('detail.internal')}</Badge>
            )}
            <button onClick={() => open(a)} disabled={busy === a.id}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-brand hover:bg-brand-50 disabled:opacity-50">
              <Download className="size-4" />
              {t('common.open')}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

// ------------------------------------------------------ list row / card
export function ComplaintRow({ c, showAssignee }) {
  const { t, name, fmtDate, dir } = useI18n()
  const { providerById, categoryById, staffById } = useLookups()
  const Chevron = dir === 'rtl' ? ChevronLeft : ChevronRight
  return (
    <Link to={`/complaints/${c.id}`} className="group flex items-center gap-4 px-4 py-3.5 hover:bg-surface-2 sm:px-5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-peri ltr-nums">{c.ref_no}</span>
          <StatusBadge status={c.status} />
          <PriorityBadge priority={c.priority} />
          <SlaBadge dueAt={c.sla_due_at} status={c.status} />
        </div>
        <p className="mt-1 truncate font-medium text-ink group-hover:text-brand">{c.title}</p>
        <p className="mt-0.5 truncate text-xs text-mist">
          {name(providerById[c.provider_id])} · {name(categoryById[c.category_id])} · {fmtDate(c.submitted_at)}
          {showAssignee && c.assigned_to && <> · {t('queue.assignee')}: {staffById[c.assigned_to]?.full_name || '—'}</>}
        </p>
      </div>
      <Chevron className="size-5 shrink-0 text-line-strong group-hover:text-brand" />
    </Link>
  )
}
