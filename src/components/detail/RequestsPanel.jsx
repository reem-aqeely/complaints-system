import { useState } from 'react'
import { Building2, MessageSquarePlus, Reply, UserRound, Users, XCircle } from 'lucide-react'
import { useI18n } from '../../lib/i18n.jsx'
import { useLookups } from '../../lib/lookups.jsx'
import { useAction } from '../../lib/hooks.js'
import { rpc, uploadAttachment } from '../../lib/api.js'
import { AttachmentList } from '../complaint.jsx'
import { Alert, Badge, Button, EmptyState, Field, FilePicker, Input, Select, Textarea, cx } from '../ui.jsx'

const TARGET_ICON = { provider: Building2, department: Users, complainant: UserRound }

export default function RequestsPanel({ ctx }) {
  const { t } = useI18n()
  const { c, bundle, canWork } = ctx
  const [showForm, setShowForm] = useState(false)
  const canRequest = canWork && c.status === 'in_study'

  return (
    <div className="space-y-4">
      {canRequest && (
        showForm
          ? <NewRequestForm ctx={ctx} onDone={() => setShowForm(false)} />
          : <Button variant="secondary" icon={MessageSquarePlus} onClick={() => setShowForm(true)}>{t('requests.new')}</Button>
      )}
      {bundle.requests.length === 0 && !showForm && (
        <EmptyState title={t('requests.empty')} body={canRequest ? t('requests.emptyHint') : null} />
      )}
      {[...bundle.requests].reverse().map((r) => <RequestCard key={r.id} r={r} ctx={ctx} />)}
    </div>
  )
}

function RequestCard({ r, ctx }) {
  const { t, name, fmtDateTime, fmtDate } = useI18n()
  const { providerById, departmentById, staffById } = useLookups()
  const { profile, canWork, internal, bundle } = ctx
  const Icon = TARGET_ICON[r.target]
  const targetName =
    r.target === 'provider' ? name(providerById[r.target_provider_id])
      : r.target === 'department' ? name(departmentById[r.target_department_id])
        : t('requestTarget.complainant')
  const isTarget =
    (r.target === 'complainant' && ctx.isOwner) ||
    (r.target === 'provider' && profile.role === 'provider' && profile.provider_id === r.target_provider_id) ||
    (r.target === 'department' && profile.role === 'department' && profile.department_id === r.target_department_id)
  const overdue = r.status === 'open' && new Date(r.due_at) < new Date()
  const files = bundle.attachments.filter((a) => a.request_id === r.id)

  return (
    <article className={cx('rounded-lg border bg-white', r.status === 'open' ? 'border-warn/40' : 'border-line')}>
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <Icon className="size-4 text-brand" />
        <span className="text-sm font-semibold text-ink">{t('requests.to', { target: targetName })}</span>
        <Badge className={r.status === 'open' ? 'bg-warn-50 text-warn ring-warn/30' : r.status === 'answered' ? 'bg-ok-50 text-ok ring-ok/25' : 'bg-surface text-mist ring-line-strong'}>
          {t(`requestStatus.${r.status}`)}
        </Badge>
        {overdue && <Badge className="bg-danger-50 text-danger ring-danger/25">{t('requests.overdue')}</Badge>}
        <span className="ms-auto text-xs text-mist">{t('requests.due', { date: fmtDate(r.due_at) })}</span>
      </header>
      <div className="space-y-3 px-4 py-3">
        <div>
          <p className="text-xs text-mist">
            {internal ? staffById[r.requested_by]?.full_name : t('role.researcher')} · {fmtDateTime(r.created_at)}
          </p>
          <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-ink">{r.question}</p>
        </div>
        {r.response && (
          <div className="rounded-md border-s-4 border-ok bg-ok-50/60 px-3 py-2">
            <p className="text-xs text-mist">{t('requests.response')} · {fmtDateTime(r.responded_at)}</p>
            <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-ink">{r.response}</p>
          </div>
        )}
        {files.length > 0 && <AttachmentList items={files} internal={internal} />}
        {r.status === 'open' && isTarget && <RespondForm r={r} ctx={ctx} />}
        {r.status === 'open' && canWork && <CancelRequest r={r} ctx={ctx} />}
      </div>
    </article>
  )
}

function RespondForm({ r, ctx }) {
  const { t } = useI18n()
  const { busy, run } = useAction()
  const [text, setText] = useState('')
  const [files, setFiles] = useState([])
  const submit = async () => {
    const res = await run(async () => {
      await rpc('respond_info_request', { p_rid: r.id, p_response: text })
      for (const f of files) await uploadAttachment(r.complaint_id, f, { requestId: r.id })
    }, { success: t('requests.responded') })
    if (res.ok) ctx.reload()
  }
  return (
    <div className="space-y-3 rounded-md bg-surface-2 p-3">
      <Field label={t('requests.yourResponse')} required htmlFor={`resp-${r.id}`}>
        <Textarea id={`resp-${r.id}`} rows={4} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <FilePicker files={files} onChange={setFiles} max={3} />
      <Button icon={Reply} loading={busy} disabled={text.trim().length < 2} onClick={submit}>{t('requests.send')}</Button>
    </div>
  )
}

function CancelRequest({ r, ctx }) {
  const { t } = useI18n()
  const { busy, run } = useAction()
  return (
    <button disabled={busy}
      onClick={async () => {
        if (!window.confirm(t('requests.cancelConfirm'))) return
        const res = await run(() => rpc('cancel_info_request', { p_rid: r.id, p_note: null }), { success: t('requests.cancelled') })
        if (res.ok) ctx.reload()
      }}
      className="inline-flex items-center gap-1.5 text-xs font-medium text-mist hover:text-danger">
      <XCircle className="size-3.5" />
      {t('requests.cancel')}
    </button>
  )
}

function NewRequestForm({ ctx, onDone }) {
  const { t, name } = useI18n()
  const { departments, providerById } = useLookups()
  const { busy, run } = useAction()
  const [form, setForm] = useState({ target: 'provider', department_id: '', question: '', due_days: 5 })
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const submit = async () => {
    const res = await run(
      () => rpc('request_info', {
        p_cid: ctx.c.id,
        p_target: form.target,
        p_question: form.question,
        p_department_id: form.target === 'department' ? form.department_id : null,
        p_due_days: Number(form.due_days),
      }),
      { success: t('requests.sent') },
    )
    if (res.ok) {
      onDone()
      ctx.reload()
    }
  }

  return (
    <div className="space-y-4 rounded-lg border border-brand/30 bg-brand-50/40 p-4">
      <p className="font-semibold text-ink">{t('requests.new')}</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t('requests.target')} required>
          <Select value={form.target} onChange={(e) => set('target', e.target.value)}>
            <option value="provider">{t('requestTarget.provider')} — {name(providerById[ctx.c.provider_id])}</option>
            <option value="department">{t('requestTarget.department')}</option>
            <option value="complainant">{t('requestTarget.complainant')}</option>
          </Select>
        </Field>
        {form.target === 'department' && (
          <Field label={t('requests.department')} required>
            <Select value={form.department_id} onChange={(e) => set('department_id', e.target.value)}>
              <option value="">{t('common.choose')}</option>
              {departments.filter((d) => d.is_active).map((d) => <option key={d.id} value={d.id}>{name(d)}</option>)}
            </Select>
          </Field>
        )}
        <Field label={t('requests.dueDays')} required>
          <Input type="number" min={1} max={30} value={form.due_days} onChange={(e) => set('due_days', e.target.value)} className="ltr-nums" />
        </Field>
      </div>
      <Field label={t('requests.question')} required hint={t('requests.questionHint')}>
        <Textarea rows={4} value={form.question} onChange={(e) => set('question', e.target.value)} />
      </Field>
      {form.target === 'complainant' && <Alert tone="info">{t('requests.complainantNote')}</Alert>}
      <div className="flex gap-2">
        <Button loading={busy} onClick={submit}
          disabled={form.question.trim().length < 10 || (form.target === 'department' && !form.department_id)}>
          {t('requests.send')}
        </Button>
        <Button variant="ghost" onClick={onDone}>{t('common.cancel')}</Button>
      </div>
    </div>
  )
}
