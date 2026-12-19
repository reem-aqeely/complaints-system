import { useState } from 'react'
import { Building2, CheckCircle2, ClipboardCheck, Gavel, Lock, RotateCcw, Users } from 'lucide-react'
import { useI18n } from '../../lib/i18n.jsx'
import { useLookups } from '../../lib/lookups.jsx'
import { useAction } from '../../lib/hooks.js'
import { rpc, uploadAttachment } from '../../lib/api.js'
import { OUTCOMES, OUTCOME_TONE } from '../../lib/constants.js'
import { AttachmentList } from '../complaint.jsx'
import { Alert, Badge, Button, EmptyState, Field, FilePicker, Select, Textarea, cx } from '../ui.jsx'
import ActionsEditor, { defaultDueDate } from './ActionsEditor.jsx'
import { RecommendationCard } from './StudyPanel.jsx'

export default function DecisionPanel({ ctx }) {
  const { t } = useI18n()
  const { c, bundle, role, canWork } = ctx
  const isCommittee = ['committee', 'admin'].includes(role)
  const allVerified = bundle.actions.length > 0 && bundle.actions.every((a) => a.status === 'verified')

  return (
    <div className="space-y-5">
      {isCommittee && c.status === 'pending_committee' && <CommitteeForm ctx={ctx} />}
      {!bundle.decision && !(isCommittee && c.status === 'pending_committee') && (
        <EmptyState icon={Gavel} title={t('decision.none')} body={t('decision.noneHint')} />
      )}
      {bundle.decision && <DecisionCard d={bundle.decision} />}
      {bundle.actions.length > 0 && (
        <div className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <ClipboardCheck className="size-4 text-brand" />
            {t('decision.actionsTitle')}
          </h3>
          {bundle.actions.map((a) => <ActionCard key={a.id} a={a} ctx={ctx} />)}
        </div>
      )}
      {canWork && c.status === 'in_execution' && <CloseComplaint ctx={ctx} ready={allVerified} />}
    </div>
  )
}

function DecisionCard({ d }) {
  const { t, fmtDateTime } = useI18n()
  return (
    <article className="overflow-hidden rounded-lg border border-line bg-white">
      <header className="flex flex-wrap items-center gap-2 bg-ink px-4 py-3 text-white">
        <Gavel className="size-4 text-aqua" />
        <span className="font-semibold">{t('decision.title')}</span>
        <Badge className={cx(OUTCOME_TONE[d.outcome], 'ms-1')}>{t(`outcome.${d.outcome}`)}</Badge>
        <span className="ms-auto text-xs text-white/70">{fmtDateTime(d.decided_at)}</span>
      </header>
      <p className="px-4 py-4 text-sm leading-relaxed whitespace-pre-line text-ink">{d.decision_text}</p>
    </article>
  )
}

function ActionCard({ a, ctx }) {
  const { t, name, fmtDate, fmtDateTime } = useI18n()
  const { providerById, departmentById } = useLookups()
  const { profile, canWork, internal, bundle } = ctx
  const isAssignee =
    (a.assignee_type === 'provider' && profile.role === 'provider' && profile.provider_id === a.provider_id) ||
    (a.assignee_type === 'department' && profile.role === 'department' && profile.department_id === a.department_id)
  const overdue = a.status === 'pending' && new Date(a.due_date) < new Date(new Date().toDateString())
  const tone = { pending: 'bg-warn-50 text-warn ring-warn/30', completed: 'bg-aqua-50 text-aqua-700 ring-aqua/40', verified: 'bg-ok-50 text-ok ring-ok/25' }
  const files = bundle.attachments.filter((f) => f.action_id === a.id)
  const Icon = a.assignee_type === 'provider' ? Building2 : Users

  return (
    <article className="rounded-lg border border-line bg-white">
      <div className="flex flex-wrap items-start gap-3 px-4 py-3">
        <Icon className="mt-0.5 size-4 shrink-0 text-brand" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">{a.description}</p>
          <p className="mt-0.5 text-xs text-mist">
            {a.assignee_type === 'provider' ? name(providerById[a.provider_id]) : name(departmentById[a.department_id])}
            {' · '}{t('decision.dueBy', { date: fmtDate(a.due_date) })}
          </p>
        </div>
        <div className="flex gap-1.5">
          {overdue && <Badge className="bg-danger-50 text-danger ring-danger/25">{t('requests.overdue')}</Badge>}
          <Badge className={tone[a.status]}>{t(`actionStatus.${a.status}`)}</Badge>
        </div>
      </div>
      {a.completion_note && (
        <div className="mx-4 mb-3 rounded-md border-s-4 border-aqua bg-aqua-50/60 px-3 py-2 text-sm">
          <p className="text-xs text-mist">{t('decision.completionNote')} · {fmtDateTime(a.completed_at)}</p>
          <p className="mt-1 whitespace-pre-line text-ink">{a.completion_note}</p>
        </div>
      )}
      {files.length > 0 && <div className="px-4"><AttachmentList items={files} internal={internal} /></div>}
      {a.status === 'pending' && isAssignee && <CompleteForm a={a} ctx={ctx} />}
      {a.status === 'completed' && canWork && <VerifyForm a={a} ctx={ctx} />}
    </article>
  )
}

function CompleteForm({ a, ctx }) {
  const { t } = useI18n()
  const { busy, run } = useAction()
  const [note, setNote] = useState('')
  const [files, setFiles] = useState([])
  const submit = async () => {
    const res = await run(async () => {
      await rpc('complete_action', { p_aid: a.id, p_note: note })
      for (const f of files) await uploadAttachment(a.complaint_id, f, { actionId: a.id })
    }, { success: t('decision.completed') })
    if (res.ok) ctx.reload()
  }
  return (
    <div className="space-y-3 border-t border-line bg-surface-2 px-4 py-3">
      <Field label={t('decision.completionNote')} required hint={t('decision.completionHint')}>
        <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <FilePicker files={files} onChange={setFiles} max={3} />
      <Button icon={CheckCircle2} loading={busy} disabled={note.trim().length < 5} onClick={submit}>{t('decision.markDone')}</Button>
    </div>
  )
}

function VerifyForm({ a, ctx }) {
  const { t } = useI18n()
  const { busy, run } = useAction()
  const [note, setNote] = useState('')
  const act = async (accept) => {
    const res = await run(() => rpc('verify_action', { p_aid: a.id, p_accept: accept, p_note: note || null }),
      { success: accept ? t('decision.verified') : t('decision.reopened') })
    if (res.ok) ctx.reload()
  }
  return (
    <div className="flex flex-wrap items-end gap-3 border-t border-line bg-surface-2 px-4 py-3">
      <Field label={t('decision.verifyNote')} className="min-w-60 flex-1">
        <Textarea rows={1} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <Button variant="success" icon={CheckCircle2} loading={busy} onClick={() => act(true)}>{t('decision.verify')}</Button>
      <Button variant="danger-soft" icon={RotateCcw} disabled={busy || !note.trim()} onClick={() => act(false)}>{t('decision.reopen')}</Button>
    </div>
  )
}

function CloseComplaint({ ctx, ready }) {
  const { t } = useI18n()
  const { busy, run } = useAction()
  const [note, setNote] = useState('')
  return (
    <div className={cx('space-y-3 rounded-lg border p-4', ready ? 'border-ok/40 bg-ok-50/50' : 'border-line bg-surface-2')}>
      <p className="flex items-center gap-2 font-semibold text-ink">
        {ready ? <CheckCircle2 className="size-4 text-ok" /> : <Lock className="size-4 text-mist" />}
        {t('decision.closeTitle')}
      </p>
      <p className="text-sm text-dusk">{ready ? t('decision.closeReady') : t('errors.ACTIONS_PENDING')}</p>
      {ready && (
        <>
          <Textarea rows={2} value={note} placeholder={t('decision.closeNote')} onChange={(e) => setNote(e.target.value)} />
          <Button variant="success" loading={busy} icon={CheckCircle2}
            onClick={async () => {
              const res = await run(() => rpc('close_complaint', { p_cid: ctx.c.id, p_note: note || null }), { success: t('decision.closedOk') })
              if (res.ok) ctx.reload()
            }}>
            {t('decision.close')}
          </Button>
        </>
      )}
    </div>
  )
}

function CommitteeForm({ ctx }) {
  const { t } = useI18n()
  const { busy, run } = useAction()
  const latest = ctx.bundle.recommendations[0]
  const [mode, setMode] = useState('decide')
  const [outcome, setOutcome] = useState(latest?.proposed_outcome || 'upheld')
  const [text, setText] = useState(latest?.recommendation || '')
  const [note, setNote] = useState('')
  const [actions, setActions] = useState(
    (latest?.proposed_actions || []).map((a) => ({ ...a, due_date: defaultDueDate() })),
  )

  const submit = async () => {
    if (!window.confirm(mode === 'decide' ? t('decision.confirmDecide') : t('decision.confirmReturn'))) return
    const p = mode === 'decide'
      ? { action: 'decide', outcome, decision_text: text, actions: actions.filter((a) => a.description.trim()) }
      : { action: 'return', note }
    const res = await run(() => rpc('committee_decide', { p_cid: ctx.c.id, p }),
      { success: mode === 'decide' ? t('decision.issued') : t('decision.returned') })
    if (res.ok) ctx.reload()
  }

  return (
    <div className="space-y-4">
      {latest && <RecommendationCard r={latest} latest />}
      <div className="space-y-4 rounded-lg border border-ink/20 bg-white p-4">
        <p className="flex items-center gap-2 font-semibold text-ink"><Gavel className="size-4 text-grape" />{t('decision.formTitle')}</p>
        <div className="flex gap-2">
          {['decide', 'return'].map((m) => (
            <button key={m} type="button" onClick={() => setMode(m)}
              className={cx('flex-1 rounded-md border px-3 py-2 text-sm font-medium',
                mode === m ? 'border-ink bg-ink text-white' : 'border-line-strong text-dusk hover:border-peri')}>
              {t(`decision.mode_${m}`)}
            </button>
          ))}
        </div>
        {mode === 'decide' ? (
          <>
            <Field label={t('decision.outcome')} required>
              <Select value={outcome} onChange={(e) => setOutcome(e.target.value)} className="sm:w-72">
                {OUTCOMES.map((o) => <option key={o} value={o}>{t(`outcome.${o}`)}</option>)}
              </Select>
            </Field>
            <Field label={t('decision.text')} required hint={t('decision.textHint')}>
              <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
            <Field label={t('decision.actionsTitle')} hint={t('decision.actionsHint')}>
              <ActionsEditor value={actions} onChange={setActions} providerId={ctx.c.provider_id} />
            </Field>
            {actions.length === 0 && <Alert tone="info">{t('decision.noActionsCloses')}</Alert>}
          </>
        ) : (
          <Field label={t('decision.returnNote')} required>
            <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        )}
        <Button variant="dark" icon={mode === 'decide' ? Gavel : RotateCcw} loading={busy} onClick={submit}
          disabled={mode === 'decide' ? text.trim().length < 10 || actions.some((a) => !a.description.trim() || !a.due_date) : !note.trim()}>
          {mode === 'decide' ? t('decision.issue') : t('decision.sendBack')}
        </Button>
      </div>
    </div>
  )
}
