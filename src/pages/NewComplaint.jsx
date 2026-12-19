import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Headset, Send } from 'lucide-react'
import { toast } from 'sonner'
import { useI18n } from '../lib/i18n.jsx'
import { useLookups } from '../lib/lookups.jsx'
import { useErrorText } from '../lib/hooks.js'
import { rpc, uploadAttachment } from '../lib/api.js'
import { validateComplaint } from '../lib/validation.js'
import {
  Alert, Button, Card, Checkbox, Field, FilePicker, InfoRow, Input, PageHeader, Select, Textarea, cx,
} from '../components/ui.jsx'

const STEPS = ['contact', 'service', 'details', 'attachments', 'review']
const SECTORS = ['telecom', 'technology', 'space']

export default function NewComplaint() {
  const { t, name, dir, fmtDate } = useI18n()
  const { providers, categories, providerById, categoryById } = useLookups()
  const errorText = useErrorText()
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [form, setForm] = useState({
    contacted_provider: null, provider_ticket_no: '', provider_response: '',
    provider_id: '', category_id: '', service_number: '', incident_date: '',
    title: '', description: '', expected_resolution: '',
  })
  const [files, setFiles] = useState([])
  const [errors, setErrors] = useState({})
  const [declared, setDeclared] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const Next = dir === 'rtl' ? ArrowLeft : ArrowRight
  const Prev = dir === 'rtl' ? ArrowRight : ArrowLeft

  const next = () => {
    const errs = validateComplaint(form, Math.min(step, 2))
    setErrors(errs)
    if (Object.keys(errs).length) return
    setStep((s) => s + 1)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const submit = async () => {
    setError(null)
    setBusy(true)
    try {
      const res = await rpc('submit_complaint', { p: form })
      let failed = 0
      for (const f of files) {
        try {
          await uploadAttachment(res.id, f)
        } catch {
          failed++
        }
      }
      if (failed) toast.warning(t('newComplaint.uploadFailed', { count: failed }))
      setResult(res)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  if (result) {
    return (
      <Card accent="ok" className="mx-auto max-w-xl p-8 text-center">
        <CheckCircle2 className="mx-auto size-14 text-ok" />
        <h1 className="mt-4 text-2xl font-bold">{t('newComplaint.successTitle')}</h1>
        <p className="mt-2 text-dusk">{t('newComplaint.successBody')}</p>
        <p className="mx-auto mt-5 w-fit rounded-lg bg-surface px-6 py-3 text-2xl font-bold tracking-wide text-brand ltr-nums">{result.ref_no}</p>
        <p className="mt-4 text-sm text-mist">{t('newComplaint.successNext')}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button onClick={() => navigate(`/complaints/${result.id}`)}>{t('newComplaint.track')}</Button>
          <Link to="/my" className="inline-flex h-10 items-center rounded-md px-4 text-sm font-medium text-ink ring-1 ring-line-strong hover:bg-surface">{t('nav.myComplaints')}</Link>
        </div>
      </Card>
    )
  }

  const category = categoryById[form.category_id]

  return (
    <>
      <PageHeader eyebrow={t('newComplaint.eyebrow')} title={t('newComplaint.title')} subtitle={t('newComplaint.subtitle')} />

      {/* Wizard progress */}
      <ol className="mb-6 flex gap-2 overflow-x-auto pb-1">
        {STEPS.map((s, i) => (
          <li key={s} className={cx(
            'flex min-w-fit flex-1 items-center gap-2 rounded-md border px-3 py-2 text-sm',
            i === step ? 'border-brand bg-brand-50 font-semibold text-brand' : i < step ? 'border-line bg-white text-ink' : 'border-line bg-white text-mist',
          )}>
            <span className={cx('grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold',
              i < step ? 'bg-brand text-white' : i === step ? 'bg-white text-brand ring-2 ring-brand' : 'bg-surface text-mist')}>
              {i < step ? <Check className="size-3.5" /> : i + 1}
            </span>
            {t(`newComplaint.step_${s}`)}
          </li>
        ))}
      </ol>

      <Card accent="brand" className="p-5 sm:p-7">
        {step === 0 && (
          <div className="space-y-5">
            <Alert tone="info" icon={Headset} title={t('newComplaint.contactTitle')}>{t('newComplaint.contactBody')}</Alert>
            <Field label={t('newComplaint.contactedQuestion')} required error={errors.contacted_provider}>
              <div className="flex gap-3">
                {[true, false].map((v) => (
                  <button key={String(v)} type="button" onClick={() => set('contacted_provider', v)}
                    className={cx('flex-1 rounded-lg border px-4 py-3 text-sm font-medium',
                      form.contacted_provider === v ? 'border-brand bg-brand-50 text-brand' : 'border-line-strong text-dusk hover:border-peri')}>
                    {v ? t('common.yes') : t('common.no')}
                  </button>
                ))}
              </div>
            </Field>
            {form.contacted_provider === false && (
              <Alert tone="warn" title={t('newComplaint.notContactedTitle')}>{t('newComplaint.notContactedBody')}</Alert>
            )}
            {form.contacted_provider && (
              <>
                <Field label={t('complaint.ticketNo')} required error={errors.provider_ticket_no} hint={t('newComplaint.ticketHint')} htmlFor="ticket">
                  <Input id="ticket" value={form.provider_ticket_no} onChange={(e) => set('provider_ticket_no', e.target.value)} dir="ltr" invalid={!!errors.provider_ticket_no} />
                </Field>
                <Field label={t('complaint.providerResponse')} hint={t('newComplaint.providerResponseHint')} htmlFor="presp">
                  <Textarea id="presp" rows={3} value={form.provider_response} onChange={(e) => set('provider_response', e.target.value)} />
                </Field>
              </>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t('complaint.provider')} required error={errors.provider_id} htmlFor="prov">
              <Select id="prov" value={form.provider_id} onChange={(e) => set('provider_id', e.target.value)} invalid={!!errors.provider_id}>
                <option value="">{t('common.choose')}</option>
                {SECTORS.map((sec) => {
                  const list = providers.filter((p) => p.is_active && p.sector === sec)
                  return list.length ? (
                    <optgroup key={sec} label={t(`sector.${sec}`)}>
                      {list.map((p) => <option key={p.id} value={p.id}>{name(p)}</option>)}
                    </optgroup>
                  ) : null
                })}
              </Select>
            </Field>
            <Field label={t('complaint.category')} required error={errors.category_id}
              hint={category ? t('newComplaint.slaHint', { days: category.sla_days }) : null} htmlFor="cat">
              <Select id="cat" value={form.category_id} onChange={(e) => set('category_id', e.target.value)} invalid={!!errors.category_id}>
                <option value="">{t('common.choose')}</option>
                {categories.filter((c) => c.is_active).map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}
              </Select>
            </Field>
            <Field label={t('complaint.serviceNumber')} hint={t('newComplaint.serviceNumberHint')} htmlFor="svc">
              <Input id="svc" value={form.service_number} onChange={(e) => set('service_number', e.target.value)} dir="ltr" className="ltr-nums" />
            </Field>
            <Field label={t('complaint.incidentDate')} error={errors.incident_date} htmlFor="date">
              <Input id="date" type="date" value={form.incident_date} max={new Date().toISOString().slice(0, 10)}
                onChange={(e) => set('incident_date', e.target.value)} invalid={!!errors.incident_date} />
            </Field>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <Field label={t('complaint.title')} required error={errors.title} htmlFor="title">
              <Input id="title" value={form.title} maxLength={150} onChange={(e) => set('title', e.target.value)} invalid={!!errors.title} />
            </Field>
            <Field label={t('complaint.description')} required error={errors.description}
              hint={t('newComplaint.descriptionHint', { count: form.description.trim().length })} htmlFor="desc">
              <Textarea id="desc" rows={7} value={form.description} maxLength={4000} onChange={(e) => set('description', e.target.value)} invalid={!!errors.description} />
            </Field>
            <Field label={t('complaint.expected')} hint={t('newComplaint.expectedHint')} htmlFor="exp">
              <Textarea id="exp" rows={3} value={form.expected_resolution} onChange={(e) => set('expected_resolution', e.target.value)} />
            </Field>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <p className="text-sm text-dusk">{t('newComplaint.attachmentsIntro')}</p>
            <FilePicker files={files} onChange={setFiles} />
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <dl className="divide-y divide-line">
              <InfoRow label={t('complaint.provider')}>{name(providerById[form.provider_id])}</InfoRow>
              <InfoRow label={t('complaint.category')}>{name(category)}</InfoRow>
              <InfoRow label={t('complaint.ticketNo')}><span className="ltr-nums">{form.provider_ticket_no}</span></InfoRow>
              <InfoRow label={t('complaint.serviceNumber')}><span className="ltr-nums">{form.service_number}</span></InfoRow>
              <InfoRow label={t('complaint.incidentDate')}>{form.incident_date && fmtDate(form.incident_date)}</InfoRow>
              <InfoRow label={t('complaint.title')}>{form.title}</InfoRow>
              <InfoRow label={t('complaint.description')}><span className="whitespace-pre-line">{form.description}</span></InfoRow>
              <InfoRow label={t('complaint.expected')}>{form.expected_resolution}</InfoRow>
              <InfoRow label={t('detail.attachments')}>{files.length ? files.map((f) => f.name).join('، ') : t('newComplaint.noFiles')}</InfoRow>
            </dl>
            <Checkbox checked={declared} onChange={(e) => setDeclared(e.target.checked)} label={t('newComplaint.declaration')} />
            {error && <Alert tone="danger">{error}</Alert>}
          </div>
        )}

        <div className="mt-8 flex justify-between gap-3 border-t border-line pt-5">
          {step > 0 ? (
            <Button variant="secondary" icon={Prev} onClick={() => setStep((s) => s - 1)} disabled={busy}>{t('common.back')}</Button>
          ) : <span />}
          {step < STEPS.length - 1 ? (
            <Button onClick={next} disabled={step === 0 && form.contacted_provider !== true}>
              {t('common.next')}
              <Next className="size-4" />
            </Button>
          ) : (
            <Button onClick={submit} loading={busy} disabled={!declared} icon={Send}>{t('newComplaint.submit')}</Button>
          )}
        </div>
      </Card>
    </>
  )
}
