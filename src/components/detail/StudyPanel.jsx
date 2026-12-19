import { useState } from 'react'
import { AlertTriangle, FileCheck2, FileText, Send, Sparkles, UserCheck } from 'lucide-react'
import { useI18n } from '../../lib/i18n.jsx'
import { useLookups } from '../../lib/lookups.jsx'
import { useAction } from '../../lib/hooks.js'
import { rpc } from '../../lib/api.js'
import { OUTCOMES, OUTCOME_TONE } from '../../lib/constants.js'
import { Alert, Badge, Button, EmptyState, Field, Select, Textarea } from '../ui.jsx'
import ActionsEditor from './ActionsEditor.jsx'

/** Study results & recommendation to the committee (internal only) */
export default function StudyPanel({ ctx }) {
  const { t } = useI18n()
  const { c, bundle, canRecommend, role } = ctx
  // Separation of duties: the supervisor can read the study but not write it
  const supervising = ['supervisor', 'admin'].includes(role) && c.status === 'in_study'

  return (
    <div className="space-y-5">
      {canRecommend && <RecommendationForm ctx={ctx} />}
      {supervising && (
        <Alert icon={UserCheck} title={t('study.researcherOnly')}>{t('study.researcherOnlyBody')}</Alert>
      )}
      {bundle.recommendations.length === 0 && !canRecommend && !supervising && (
        <EmptyState icon={FileText} title={t('study.empty')} body={t('study.emptyHint')} />
      )}
      {bundle.recommendations.map((r) => <RecommendationCard key={r.id} r={r} latest={r.version === bundle.recommendations[0].version} />)}
    </div>
  )
}

export function RecommendationCard({ r, latest }) {
  const { t, fmtDateTime, name } = useI18n()
  const { staffById, departmentById } = useLookups()
  return (
    <article className="rounded-lg border border-line bg-white">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <FileCheck2 className="size-4 text-grape" />
        <span className="text-sm font-semibold text-ink">{t('study.version', { version: r.version })}</span>
        {latest && <Badge className="bg-grape-50 text-grape ring-grape/25">{t('study.latest')}</Badge>}
        <Badge className={OUTCOME_TONE[r.proposed_outcome]}>{t(`outcome.${r.proposed_outcome}`)}</Badge>
        <span className="ms-auto text-xs text-mist">{staffById[r.submitted_by]?.full_name} · {fmtDateTime(r.created_at)}</span>
      </header>
      <div className="space-y-3 px-4 py-3 text-sm">
        <Section label={t('study.summary')} text={r.study_summary} />
        <Section label={t('study.findings')} text={r.findings} />
        <Section label={t('study.recommendation')} text={r.recommendation} />
        {r.proposed_actions?.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-mist">{t('study.proposedActions')}</p>
            <ul className="mt-1 list-inside list-disc space-y-0.5 text-ink">
              {r.proposed_actions.map((a, i) => (
                <li key={i}>{a.description}{a.assignee_type === 'department' && a.department_id ? ` — ${name(departmentById[a.department_id])}` : ''}</li>
              ))}
            </ul>
          </div>
        )}
        {r.committee_note && (
          <Alert tone="warn" icon={AlertTriangle} title={t('study.returnedByCommittee')}>{r.committee_note}</Alert>
        )}
      </div>
    </article>
  )
}

function Section({ label, text }) {
  return (
    <div>
      <p className="text-xs font-semibold text-mist">{label}</p>
      <p className="mt-0.5 leading-relaxed whitespace-pre-line text-ink">{text}</p>
    </div>
  )
}

function RecommendationForm({ ctx }) {
  const { t } = useI18n()
  const { busy, run } = useAction()
  const openRequests = ctx.bundle.requests.filter((r) => r.status === 'open').length
  const [form, setForm] = useState({ study_summary: '', findings: ctx.studyDraft || '', recommendation: '', proposed_outcome: 'upheld' })
  const [actions, setActions] = useState([])
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const valid = ['study_summary', 'findings', 'recommendation'].every((k) => form[k].trim().length >= 10)

  const submit = async () => {
    if (!window.confirm(t('study.confirmSubmit'))) return
    const res = await run(
      () => rpc('submit_recommendation', {
        p_cid: ctx.c.id,
        p: { ...form, proposed_actions: actions.filter((a) => a.description.trim()).map(({ due_date: _d, ...a }) => a) },
      }),
      { success: t('study.submitted') },
    )
    if (res.ok) ctx.reload()
  }

  return (
    <div className="space-y-4 rounded-lg border border-grape/30 bg-grape-50/40 p-4">
      <div>
        <p className="font-semibold text-ink">{t('study.formTitle')}</p>
        <p className="text-sm text-mist">{t('study.formHint')}</p>
      </div>
      {openRequests > 0 && <Alert tone="warn">{t('errors.OPEN_REQUESTS')}</Alert>}
      {ctx.studyDraft && <Alert icon={Sparkles}>{t('study.draftLoaded')}</Alert>}
      <Field label={t('study.summary')} required hint={t('study.summaryHint')}>
        <Textarea rows={3} value={form.study_summary} onChange={(e) => set('study_summary', e.target.value)} />
      </Field>
      <Field label={t('study.findings')} required hint={t('study.findingsHint')}>
        <Textarea rows={form.findings.length > 200 ? 8 : 3} value={form.findings} onChange={(e) => set('findings', e.target.value)} />
      </Field>
      <Field label={t('study.recommendation')} required>
        <Textarea rows={3} value={form.recommendation} onChange={(e) => set('recommendation', e.target.value)} />
      </Field>
      <Field label={t('study.proposedOutcome')} required>
        <Select value={form.proposed_outcome} onChange={(e) => set('proposed_outcome', e.target.value)} className="sm:w-72">
          {OUTCOMES.map((o) => <option key={o} value={o}>{t(`outcome.${o}`)}</option>)}
        </Select>
      </Field>
      <Field label={t('study.proposedActions')} hint={t('study.proposedActionsHint')}>
        <ActionsEditor value={actions} onChange={setActions} providerId={ctx.c.provider_id} withDueDate={false} />
      </Field>
      <Button icon={Send} loading={busy} disabled={!valid || openRequests > 0} onClick={submit} className="bg-grape hover:bg-[#4c14ad]">
        {t('study.submit')}
      </Button>
    </div>
  )
}
