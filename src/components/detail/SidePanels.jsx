import { useMemo, useState } from 'react'
import { BadgeCheck, CheckCircle2, Repeat2, RotateCcw, Send, Shuffle, Sparkles, Star, TrendingUp, Upload, XCircle } from 'lucide-react'
import { useI18n } from '../../lib/i18n.jsx'
import { useLookups } from '../../lib/lookups.jsx'
import { useAction, useLoad } from '../../lib/hooks.js'
import { rpc, uploadAttachment } from '../../lib/api.js'
import { PRIORITIES } from '../../lib/constants.js'
import { Alert, Button, Card, CardHeader, Field, FilePicker, InfoRow, Input, Modal, Select, StatusBadge, Textarea, cx } from '../ui.jsx'
import AiInsightModal from './AiInsight.jsx'

// --------------------------------------------------- supervisor screening
export function ScreeningCard({ ctx }) {
  const { t, name } = useI18n()
  const { teams, staff } = useLookups()
  const { busy, run } = useAction()
  const { c } = ctx
  const [decision, setDecision] = useState('accept')
  const [teamId, setTeamId] = useState(c.team_id || '')
  const [assignee, setAssignee] = useState('')
  const [priority, setPriority] = useState(c.priority)
  const [note, setNote] = useState('')
  const researchers = staff.filter((s) => s.role === 'researcher' && s.is_active && s.team_id === teamId)

  const submit = async () => {
    const res = await run(
      () => rpc('screen_complaint', {
        p_cid: c.id, p_decision: decision, p_note: note || null,
        p_team_id: decision === 'accept' ? teamId || null : null,
        p_assignee: decision === 'accept' ? assignee || null : null,
        p_priority: decision === 'accept' ? priority : null,
      }),
      { success: t(`screen.done_${decision}`) },
    )
    if (res.ok) ctx.reload()
  }

  const options = [
    ['accept', CheckCircle2, 'border-brand bg-brand-50 text-brand'],
    ['return', RotateCcw, 'border-warn bg-warn-50 text-warn'],
    ['reject', XCircle, 'border-danger bg-danger-50 text-danger'],
  ]

  return (
    <Card accent="brand">
      <CardHeader eyebrow={t('screen.eyebrow')} title={t('screen.title')} />
      <div className="space-y-4 p-5">
        <div className="grid grid-cols-3 gap-2">
          {options.map(([k, Icon, active]) => (
            <button key={k} type="button" onClick={() => setDecision(k)}
              className={cx('flex flex-col items-center gap-1 rounded-md border px-2 py-2.5 text-xs font-medium',
                decision === k ? active : 'border-line-strong text-dusk hover:border-peri')}>
              <Icon className="size-4.5" />
              {t(`screen.${k}`)}
            </button>
          ))}
        </div>
        {decision === 'accept' ? (
          <>
            <Field label={t('screen.team')} required>
              <Select value={teamId} onChange={(e) => { setTeamId(e.target.value); setAssignee('') }}>
                <option value="">{t('common.choose')}</option>
                {teams.filter((x) => x.is_active).map((x) => <option key={x.id} value={x.id}>{name(x)}</option>)}
              </Select>
            </Field>
            <Field label={t('screen.assignee')} hint={t('screen.autoHint')}>
              <Select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                <option value="">{t('screen.auto')}</option>
                {researchers.map((r) => <option key={r.id} value={r.id}>{r.full_name}</option>)}
              </Select>
            </Field>
            <Field label={t('complaint.priority')}>
              <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
                {PRIORITIES.map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}
              </Select>
            </Field>
            <Field label={t('screen.noteInternal')}>
              <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </>
        ) : (
          <Field label={t(`screen.reason_${decision}`)} required hint={t('screen.reasonHint')}>
            <Textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        )}
        <Button className="w-full" loading={busy} onClick={submit}
          variant={decision === 'reject' ? 'danger' : 'primary'}
          disabled={decision === 'accept' ? !teamId : !note.trim()}>
          {t(`screen.submit_${decision}`)}
        </Button>
      </div>
    </Card>
  )
}

export function ReassignButton({ ctx }) {
  const { t, name } = useI18n()
  const { teams, staff } = useLookups()
  const { busy, run } = useAction()
  const { c } = ctx
  const [open, setOpen] = useState(false)
  const [teamId, setTeamId] = useState(c.team_id || '')
  const [assignee, setAssignee] = useState(c.assigned_to || '')
  const [priority, setPriority] = useState(c.priority)
  const [note, setNote] = useState('')
  const researchers = staff.filter((s) => s.role === 'researcher' && s.is_active && s.team_id === teamId)

  const submit = async () => {
    const res = await run(() => rpc('reassign_complaint', {
      p_cid: c.id, p_team_id: teamId, p_assignee: assignee, p_note: note || null, p_priority: priority,
    }), { success: t('screen.reassigned') })
    if (res.ok) {
      setOpen(false)
      ctx.reload()
    }
  }

  return (
    <>
      <Button variant="secondary" icon={Shuffle} className="w-full" onClick={() => setOpen(true)}>{t('screen.reassign')}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={t('screen.reassign')}
        footer={<>
          <Button variant="ghost" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
          <Button loading={busy} disabled={!teamId || !assignee} onClick={submit}>{t('common.save')}</Button>
        </>}>
        <div className="space-y-4">
          <Field label={t('screen.team')} required>
            <Select value={teamId} onChange={(e) => { setTeamId(e.target.value); setAssignee('') }}>
              {teams.map((x) => <option key={x.id} value={x.id}>{name(x)}</option>)}
            </Select>
          </Field>
          <Field label={t('screen.assignee')} required>
            <Select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">{t('common.choose')}</option>
              {researchers.map((r) => <option key={r.id} value={r.id}>{r.full_name}</option>)}
            </Select>
          </Field>
          <Field label={t('complaint.priority')}>
            <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}
            </Select>
          </Field>
          <Field label={t('screen.noteInternal')}>
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </>
  )
}

// ---------------------------------------------------- complainant actions
export function ResubmitCard({ ctx }) {
  const { t } = useI18n()
  const { busy, run } = useAction()
  const { c, bundle } = ctx
  const reason = [...bundle.events].reverse().find((e) => e.event_type === 'returned')?.note
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({
    description: c.description, service_number: c.service_number || '', provider_ticket_no: c.provider_ticket_no || '',
    provider_response: c.provider_response || '', expected_resolution: c.expected_resolution || '', note: '',
  })
  const [files, setFiles] = useState([])
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const submit = async () => {
    const res = await run(async () => {
      for (const f of files) await uploadAttachment(c.id, f)
      await rpc('resubmit_complaint', { p_cid: c.id, p: form })
    }, { success: t('resubmit.done') })
    if (res.ok) {
      setOpen(false)
      ctx.reload()
    }
  }

  return (
    <Card accent="warn">
      <CardHeader eyebrow={t('resubmit.eyebrow')} title={t('resubmit.title')} />
      <div className="space-y-3 p-5">
        {reason && <Alert tone="warn" title={t('resubmit.reason')}>{reason}</Alert>}
        <Button className="w-full" icon={Send} onClick={() => setOpen(true)}>{t('resubmit.open')}</Button>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={t('resubmit.title')} size="lg"
        footer={<>
          <Button variant="ghost" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
          <Button loading={busy} icon={Send} disabled={form.description.trim().length < 30} onClick={submit}>{t('resubmit.submit')}</Button>
        </>}>
        <div className="space-y-4">
          {reason && <Alert tone="warn">{reason}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('complaint.serviceNumber')}>
              <Input value={form.service_number} onChange={(e) => set('service_number', e.target.value)} dir="ltr" />
            </Field>
            <Field label={t('complaint.ticketNo')}>
              <Input value={form.provider_ticket_no} onChange={(e) => set('provider_ticket_no', e.target.value)} dir="ltr" />
            </Field>
          </div>
          <Field label={t('complaint.description')} required>
            <Textarea rows={5} value={form.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
          <Field label={t('complaint.providerResponse')}>
            <Textarea rows={2} value={form.provider_response} onChange={(e) => set('provider_response', e.target.value)} />
          </Field>
          <Field label={t('resubmit.note')}>
            <Textarea rows={2} value={form.note} onChange={(e) => set('note', e.target.value)} />
          </Field>
          <Field label={t('detail.attachments')}>
            <FilePicker files={files} onChange={setFiles} max={3} />
          </Field>
        </div>
      </Modal>
    </Card>
  )
}

export function RatingCard({ ctx }) {
  const { t } = useI18n()
  const { busy, run } = useAction()
  const { c } = ctx
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')

  if (c.satisfaction_rating) {
    return (
      <Card accent="ok" className="p-5">
        <p className="text-sm font-semibold text-ink">{t('rating.thanks')}</p>
        <Stars value={c.satisfaction_rating} />
        {c.satisfaction_comment && <p className="mt-2 text-sm text-dusk">{c.satisfaction_comment}</p>}
      </Card>
    )
  }
  return (
    <Card accent="aqua">
      <CardHeader eyebrow={t('rating.eyebrow')} title={t('rating.title')} />
      <div className="space-y-3 p-5">
        <Stars value={rating} onChange={setRating} />
        <Textarea rows={2} value={comment} placeholder={t('rating.comment')} onChange={(e) => setComment(e.target.value)} />
        <Button className="w-full" loading={busy} disabled={!rating}
          onClick={async () => {
            const res = await run(() => rpc('rate_complaint', { p_cid: c.id, p_rating: rating, p_comment: comment || null }), { success: t('rating.thanks') })
            if (res.ok) ctx.reload()
          }}>
          {t('rating.submit')}
        </Button>
      </div>
    </Card>
  )
}

function Stars({ value, onChange }) {
  const { t } = useI18n()
  return (
    <div className="mt-1 flex gap-1" dir="ltr">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" disabled={!onChange} onClick={() => onChange?.(n)} aria-label={t('rating.star', { n })}
          className={cx('rounded p-0.5', onChange && 'hover:scale-110')}>
          <Star className={cx('size-7', n <= value ? 'fill-[#f5b301] text-[#f5b301]' : 'text-line-strong')} />
        </button>
      ))}
    </div>
  )
}

/** Complainant or internal staff can add files while the complaint is open */
export function UploadCard({ ctx }) {
  const { t } = useI18n()
  const { busy, run } = useAction()
  const [files, setFiles] = useState([])
  const [internalOnly, setInternalOnly] = useState(false)
  return (
    <div className="space-y-3 rounded-lg border border-line bg-surface-2 p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Upload className="size-4 text-brand" />{t('detail.addFiles')}</p>
      <FilePicker files={files} onChange={setFiles} max={5} />
      {ctx.internal && (
        <label className="flex items-center gap-2 text-sm text-dusk">
          <input type="checkbox" className="accent-brand" checked={internalOnly} onChange={(e) => setInternalOnly(e.target.checked)} />
          {t('detail.internalOnly')}
        </label>
      )}
      <Button size="sm" loading={busy} disabled={!files.length}
        onClick={async () => {
          const res = await run(async () => {
            for (const f of files) await uploadAttachment(ctx.c.id, f, { visibility: internalOnly ? 'internal' : 'public' })
          }, { success: t('detail.uploaded') })
          if (res.ok) {
            setFiles([])
            ctx.reload()
          }
        }}>
        {t('detail.upload')}
      </Button>
    </div>
  )
}

// ----------------------------------------------------------- info cards
export function CaseInfoCard({ ctx }) {
  const { t, name, fmtDate, fmtDateTime } = useI18n()
  const { teamById, staffById } = useLookups()
  const { c, internal } = ctx
  return (
    <Card>
      <CardHeader title={t('detail.caseInfo')} />
      <dl className="divide-y divide-line px-5 py-1">
        <InfoRow label={t('detail.submittedAt')}>{fmtDateTime(c.submitted_at)}</InfoRow>
        <InfoRow label={t('detail.slaDue')}>{c.status === 'returned' ? t('sla.paused') : fmtDate(c.sla_due_at)}</InfoRow>
        {c.team_id && <InfoRow label={t('screen.team')}>{name(teamById[c.team_id])}</InfoRow>}
        {internal && c.assigned_to && <InfoRow label={t('screen.assignee')}>{staffById[c.assigned_to]?.full_name}</InfoRow>}
        {c.closed_at && <InfoRow label={t('detail.closedAt')}>{fmtDateTime(c.closed_at)}</InfoRow>}
        {c.resubmitted_count > 0 && <InfoRow label={t('detail.resubmissions')}><span className="ltr-nums">{c.resubmitted_count}</span></InfoRow>}
        {internal && c.satisfaction_rating && <InfoRow label={t('rating.title')}><span className="ltr-nums">{c.satisfaction_rating} / 5</span></InfoRow>}
      </dl>
    </Card>
  )
}

export function ComplainantCard({ complainant }) {
  const { t } = useI18n()
  if (!complainant) return null
  return (
    <Card>
      <CardHeader title={t('detail.complainant')} />
      <dl className="divide-y divide-line px-5 py-1">
        <InfoRow label={t('profile.fullName')}>
          <span className="inline-flex items-center gap-1.5">
            {complainant.full_name}
            {complainant.identity_verified && <BadgeCheck className="size-4 text-ok" aria-label={t('profile.verified')} />}
          </span>
        </InfoRow>
        <InfoRow label={t('profile.beneficiaryType')}>{complainant.beneficiary_type && t(`beneficiaryType.${complainant.beneficiary_type}`)}</InfoRow>
        <InfoRow label={complainant.id_type ? t(`idType.${complainant.id_type}`) : t('profile.idNumber')}><span className="ltr-nums">{complainant.id_number}</span></InfoRow>
        <InfoRow label={t('profile.phone')}><span className="ltr-nums" dir="ltr">{complainant.phone}</span></InfoRow>
        <InfoRow label={t('login.email')}><span dir="ltr">{complainant.email}</span></InfoRow>
      </dl>
    </Card>
  )
}

/** Similar complaints, ranked by similarity; each opens the AI-assisted analysis */
export function SimilarCard({ ctx }) {
  const { t, fmtDate, name } = useI18n()
  const { providerById } = useLookups()
  const { data } = useLoad(() => rpc('similar_complaints', { p_cid: ctx.c.id }), [ctx.c.id])
  const list = useMemo(() => data || [], [data])
  const [open, setOpen] = useState(null)
  const recurring = list.filter((s) => s.same_provider && s.same_category).length
  return (
    <Card>
      <CardHeader icon={recurring >= 3 ? TrendingUp : Repeat2} title={t('similar.title')}
        actions={list.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand">
            <Sparkles className="size-3" />{t('ai.badge')}
          </span>
        )} />
      <div className="px-5 py-3">
        {recurring >= 3 && <Alert tone="warn" className="mb-3">{t('similar.pattern', { count: recurring })}</Alert>}
        {list.length === 0 ? (
          <p className="text-sm text-mist">{t('similar.none')}</p>
        ) : (
          <>
            <p className="mb-2 text-xs leading-relaxed text-mist">{t('similar.hint')}</p>
            <ul className="-mx-2 space-y-1">
              {list.map((s) => (
                <li key={s.id}>
                  <button onClick={() => setOpen(s)}
                    className="group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start transition-colors hover:bg-brand-50 focus-visible:bg-brand-50 focus-visible:outline-none">
                    <ScoreRing score={s.score} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-brand ltr-nums">{s.ref_no}</span>
                        <Sparkles className="size-3 text-aqua-700 opacity-0 transition-opacity group-hover:opacity-100" />
                      </span>
                      <span className="block truncate text-xs text-dusk">{s.title}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-mist">
                        {!s.same_provider && <span>{name(providerById[s.provider_id])}</span>}
                        <span>{fmtDate(s.submitted_at)}</span>
                      </span>
                    </span>
                    <StatusBadge status={s.status} />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {open && <AiInsightModal ctx={ctx} item={open} onClose={() => setOpen(null)} />}
    </Card>
  )
}

function ScoreRing({ score }) {
  if (typeof score !== 'number') {
    return <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand"><Sparkles className="size-4" /></span>
  }
  const r = 15
  const circ = 2 * Math.PI * r
  return (
    <svg viewBox="0 0 36 36" className="size-10 shrink-0 -rotate-90" aria-label={`${score}%`}>
      <circle cx="18" cy="18" r={r} fill="none" stroke="#edeef5" strokeWidth="3.5" />
      <circle cx="18" cy="18" r={r} fill="none" stroke="#0800ff" strokeWidth="3.5" strokeLinecap="round"
        strokeDasharray={`${(circ * score) / 100} ${circ}`} />
      <text x="18" y="18" textAnchor="middle" dominantBaseline="central" transform="rotate(90 18 18)"
        className="fill-ink text-[10px] font-bold">{score}%</text>
    </svg>
  )
}
