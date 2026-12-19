import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, FileSearch, Gavel, History, Info, MessageSquareText, NotebookPen, Paperclip, ShieldOff,
} from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { useAuth } from '../lib/auth.jsx'
import { useLookups } from '../lib/lookups.jsx'
import { useAction, useLoad } from '../lib/hooks.js'
import { getComplaintBundle, getProfile, rpc } from '../lib/api.js'
import { INTERNAL_ROLES, OPEN_STATUSES, ROLE_HOME } from '../lib/constants.js'
import {
  Button, Card, EmptyState, InfoRow, PageLoader, PriorityBadge, SlaBadge, StatusBadge, Tabs, Textarea,
} from '../components/ui.jsx'
import { AttachmentList, StatusStepper, Timeline } from '../components/complaint.jsx'
import RequestsPanel from '../components/detail/RequestsPanel.jsx'
import StudyPanel from '../components/detail/StudyPanel.jsx'
import DecisionPanel from '../components/detail/DecisionPanel.jsx'
import {
  CaseInfoCard, ComplainantCard, RatingCard, ReassignButton, ResubmitCard, ScreeningCard, SimilarCard, UploadCard,
} from '../components/detail/SidePanels.jsx'

export default function ComplaintDetail() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { t, name, fmtDate, dir } = useI18n()
  const { profile, role } = useAuth()
  const { providerById, categoryById } = useLookups()
  const [tab, setTab] = useState(params.get('tab') || 'overview')
  const [studyDraft, setStudyDraft] = useState('')

  const internal = INTERNAL_ROLES.includes(role)
  const { data: bundle, loading, reload } = useLoad(() => getComplaintBundle(id), [id])
  const c = bundle?.complaint
  const { data: complainant } = useLoad(
    () => (internal && c ? getProfile(c.complainant_id) : Promise.resolve(null)),
    [internal, c?.complainant_id],
  )

  useEffect(() => {
    setTab(params.get('tab') || 'overview')
    setStudyDraft('')
  }, [id, params])

  const ctx = useMemo(() => {
    if (!c) return null
    const canWork = ['supervisor', 'admin'].includes(role) ||
      (role === 'researcher' && (c.assigned_to === profile.id || c.team_id === profile.team_id))
    // Only the case researcher prepares the study & recommendation
    const canRecommend = role === 'researcher' && canWork && c.status === 'in_study'
    const addToStudy = (text) => {
      setStudyDraft((d) => (d ? `${d}\n\n${text}` : text))
      setTab('study')
    }
    return {
      c, bundle, reload, profile, role, internal, canWork, canRecommend, studyDraft, addToStudy,
      isOwner: c.complainant_id === profile.id,
    }
  }, [c, bundle, reload, profile, role, internal, studyDraft])

  const Back = dir === 'rtl' ? ArrowRight : ArrowLeft

  if (loading && !bundle) return <PageLoader />
  if (!c) {
    return (
      <Card className="mx-auto max-w-lg">
        <EmptyState icon={ShieldOff} title={t('detail.notFound')} body={t('detail.notFoundBody')}
          action={<Link to={ROLE_HOME[role] || '/'} className="font-medium text-brand hover:underline">{t('notFound.home')}</Link>} />
      </Card>
    )
  }

  const openRequests = bundle.requests.filter((r) => r.status === 'open').length
  const pendingActions = bundle.actions.filter((a) => a.status !== 'verified').length
  const showRequests = internal || bundle.requests.length > 0
  const showDecision = internal || bundle.decision || bundle.actions.length > 0
  const tabs = [
    { id: 'overview', label: t('detail.tabOverview'), icon: Info },
    showRequests && { id: 'requests', label: t('detail.tabRequests'), icon: MessageSquareText, count: openRequests, alert: openRequests > 0 && !internal },
    internal && { id: 'study', label: t('detail.tabStudy'), icon: FileSearch, count: bundle.recommendations.length },
    showDecision && { id: 'decision', label: t('detail.tabDecision'), icon: Gavel, count: pendingActions },
    { id: 'attachments', label: t('detail.tabAttachments'), icon: Paperclip, count: bundle.attachments.length },
    (internal || ctx.isOwner) && { id: 'timeline', label: t('detail.tabTimeline'), icon: History },
  ].filter(Boolean)

  const canUpload = OPEN_STATUSES.includes(c.status) && (ctx.isOwner || internal)

  return (
    <>
      <Link to={ROLE_HOME[role] === '/my' ? '/my' : role === 'provider' || role === 'department' ? '/inbox' : '/queue'}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-mist hover:text-brand">
        <Back className="size-4" />
        {t('common.backToList')}
      </Link>

      {/* Header */}
      <div className="mb-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-peri ltr-nums">{c.ref_no}</span>
          <StatusBadge status={c.status} />
          <PriorityBadge priority={c.priority} />
          <SlaBadge dueAt={c.sla_due_at} status={c.status} />
        </div>
        <h1 className="mt-2 text-2xl font-bold text-ink">{c.title}</h1>
        <p className="mt-1 text-sm text-mist">
          {name(providerById[c.provider_id])} · {name(categoryById[c.category_id])} · {fmtDate(c.submitted_at)}
        </p>
      </div>

      <Card className="mb-6 px-3 py-5 sm:px-6">
        <StatusStepper status={c.status} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_21rem]">
        {/* Main column */}
        <Card className="min-w-0">
          <Tabs className="px-3" tabs={tabs} value={tab} onChange={setTab} />
          <div className="p-4 sm:p-5">
            {tab === 'overview' && <Overview c={c} />}
            {tab === 'requests' && <RequestsPanel ctx={ctx} />}
            {tab === 'study' && <StudyPanel ctx={ctx} />}
            {tab === 'decision' && <DecisionPanel ctx={ctx} />}
            {tab === 'attachments' && (
              <div className="space-y-4">
                {canUpload && <UploadCard ctx={ctx} />}
                <AttachmentList items={bundle.attachments} internal={internal} />
              </div>
            )}
            {tab === 'timeline' && (
              <div className="space-y-5">
                {internal && <NoteForm ctx={ctx} />}
                <Timeline events={bundle.events} internal={internal} />
              </div>
            )}
          </div>
        </Card>

        {/* Side column: what can I do next? */}
        <div className="space-y-5">
          {['supervisor', 'admin'].includes(role) && c.status === 'submitted' && <ScreeningCard ctx={ctx} />}
          {ctx.isOwner && c.status === 'returned' && <ResubmitCard ctx={ctx} />}
          {ctx.isOwner && ['closed', 'rejected'].includes(c.status) && <RatingCard ctx={ctx} />}
          <NextStepHint ctx={ctx} openRequests={openRequests} onGo={setTab} />
          {['supervisor', 'admin'].includes(role) && ['in_study', 'pending_committee', 'in_execution'].includes(c.status) && (
            <ReassignButton ctx={ctx} />
          )}
          <CaseInfoCard ctx={ctx} />
          {internal && <ComplainantCard complainant={complainant} />}
          {internal && <SimilarCard ctx={ctx} />}
        </div>
      </div>
    </>
  )
}

function Overview({ c }) {
  const { t, fmtDate } = useI18n()
  return (
    <div className="space-y-6">
      <div>
        <h3 className="mb-2 text-sm font-semibold text-ink">{t('complaint.description')}</h3>
        <p className="rounded-md bg-surface-2 p-4 text-sm leading-relaxed whitespace-pre-line text-ink">{c.description}</p>
      </div>
      <dl className="divide-y divide-line">
        <InfoRow label={t('complaint.serviceNumber')}><span className="ltr-nums">{c.service_number}</span></InfoRow>
        <InfoRow label={t('complaint.incidentDate')}>{c.incident_date && fmtDate(c.incident_date)}</InfoRow>
        <InfoRow label={t('complaint.ticketNo')}><span className="ltr-nums">{c.provider_ticket_no}</span></InfoRow>
        <InfoRow label={t('complaint.providerResponse')}>{c.provider_response}</InfoRow>
        <InfoRow label={t('complaint.expected')}>{c.expected_resolution}</InfoRow>
      </dl>
    </div>
  )
}

function NoteForm({ ctx }) {
  const { t } = useI18n()
  const { busy, run } = useAction()
  const [note, setNote] = useState('')
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface-2 p-3 sm:flex-row sm:items-end">
      <Textarea rows={2} value={note} placeholder={t('detail.notePlaceholder')} onChange={(e) => setNote(e.target.value)} className="flex-1" />
      <Button icon={NotebookPen} loading={busy} disabled={note.trim().length < 2}
        onClick={async () => {
          const res = await run(() => rpc('add_note', { p_cid: ctx.c.id, p_note: note }), { success: t('detail.noteAdded') })
          if (res.ok) {
            setNote('')
            ctx.reload()
          }
        }}>
        {t('detail.addNote')}
      </Button>
    </div>
  )
}

/** Plain-language guidance on the next step for the current user */
function NextStepHint({ ctx, openRequests, onGo }) {
  const { t } = useI18n()
  const { c, role, canWork, canRecommend, isOwner, bundle, profile } = ctx
  let key = null
  let goTab = null

  const myOpenRequests = bundle.requests.filter((r) => r.status === 'open' && (
    (r.target === 'complainant' && isOwner) ||
    (r.target === 'provider' && role === 'provider' && profile.provider_id === r.target_provider_id) ||
    (r.target === 'department' && role === 'department' && profile.department_id === r.target_department_id)
  )).length
  const myPendingActions = bundle.actions.filter((a) => a.status === 'pending' && (
    (role === 'provider' && a.provider_id === profile.provider_id) ||
    (role === 'department' && a.department_id === profile.department_id)
  )).length

  if (myOpenRequests) { key = 'next.respond'; goTab = 'requests' }
  else if (myPendingActions) { key = 'next.doAction'; goTab = 'decision' }
  else if (canRecommend) { key = openRequests ? 'next.waitRequests' : 'next.recommend'; goTab = openRequests ? 'requests' : 'study' }
  else if (canWork && c.status === 'in_study') { key = 'next.awaitResearcher'; goTab = openRequests ? 'requests' : null }
  else if (['committee', 'admin'].includes(role) && c.status === 'pending_committee') { key = 'next.decide'; goTab = 'decision' }
  else if (canWork && c.status === 'in_execution') { key = 'next.followUp'; goTab = 'decision' }
  else if (isOwner && OPEN_STATUSES.includes(c.status) && c.status !== 'returned') key = `next.owner_${c.status}`
  if (!key) return null

  return (
    <div className="rounded-lg bg-ink p-4 text-white">
      <p className="text-xs font-semibold text-aqua">{t('next.title')}</p>
      <p className="mt-1 text-sm leading-relaxed text-white/90">{t(key, { count: myOpenRequests || myPendingActions || openRequests })}</p>
      {goTab && (
        <button onClick={() => onGo(goTab)} className="mt-3 rounded-md bg-white/10 px-3 py-1.5 text-sm font-medium hover:bg-white/20">
          {t('next.go')}
        </button>
      )}
    </div>
  )
}
