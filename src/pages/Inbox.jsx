import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardCheck, MessageSquareText } from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { useAuth } from '../lib/auth.jsx'
import { useLookups } from '../lib/lookups.jsx'
import { useLoad } from '../lib/hooks.js'
import { listComplaintsByIds, listInboxActions, listInboxRequests } from '../lib/api.js'
import { Badge, Card, EmptyState, PageHeader, PageLoader, Stat, Tabs, cx } from '../components/ui.jsx'

/** Work inbox for service-provider representatives and internal departments */
export default function Inbox() {
  const { t, name } = useI18n()
  const { profile, role } = useAuth()
  const { providerById, departmentById } = useLookups()
  const [tab, setTab] = useState('requests')

  const { data, loading } = useLoad(async () => {
    const [requests, actions] = await Promise.all([listInboxRequests(), listInboxActions()])
    const mine = {
      requests: requests.filter((r) => r.target === role && (role === 'provider' ? r.target_provider_id === profile.provider_id : r.target_department_id === profile.department_id)),
      actions: actions.filter((a) => (role === 'provider' ? a.provider_id === profile.provider_id : a.department_id === profile.department_id)),
    }
    const ids = [...new Set([...mine.requests, ...mine.actions].map((x) => x.complaint_id))]
    const complaints = await listComplaintsByIds(ids)
    return { ...mine, complaints: Object.fromEntries(complaints.map((c) => [c.id, c])) }
  }, [profile.id])

  const orgName = role === 'provider' ? name(providerById[profile.provider_id]) : name(departmentById[profile.department_id])
  const openReq = useMemo(() => (data?.requests || []).filter((r) => r.status === 'open'), [data])
  const pendingAct = useMemo(() => (data?.actions || []).filter((a) => a.status === 'pending'), [data])
  const overdueCount = openReq.filter((r) => new Date(r.due_at) < new Date()).length +
    pendingAct.filter((a) => new Date(a.due_date) < new Date(new Date().toDateString())).length

  return (
    <>
      <PageHeader eyebrow={orgName} title={t('inbox.title')} subtitle={t(`inbox.subtitle_${role}`)} />
      {loading ? <PageLoader /> : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label={t('inbox.openRequests')} value={openReq.length} icon={MessageSquareText} tone="brand" />
            <Stat label={t('inbox.pendingActions')} value={pendingAct.length} icon={ClipboardCheck} tone="grape" />
            <Stat label={t('inbox.overdue')} value={overdueCount} tone={overdueCount ? 'danger' : 'ok'} />
          </div>
          <Card>
            <Tabs className="px-3" value={tab} onChange={setTab} tabs={[
              { id: 'requests', label: t('inbox.requestsTab'), icon: MessageSquareText, count: openReq.length, alert: openReq.length > 0 },
              { id: 'actions', label: t('inbox.actionsTab'), icon: ClipboardCheck, count: pendingAct.length, alert: pendingAct.length > 0 },
            ]} />
            {tab === 'requests' && <RequestList items={data.requests} complaints={data.complaints} />}
            {tab === 'actions' && <ActionList items={data.actions} complaints={data.complaints} />}
          </Card>
        </div>
      )}
    </>
  )
}

function RequestList({ items, complaints }) {
  const { t, fmtDate } = useI18n()
  if (!items.length) return <EmptyState title={t('inbox.noRequests')} />
  const sorted = [...items].sort((a, b) => (a.status === 'open') === (b.status === 'open') ? new Date(a.due_at) - new Date(b.due_at) : a.status === 'open' ? -1 : 1)
  return (
    <ul className="divide-y divide-line">
      {sorted.map((r) => {
        const c = complaints[r.complaint_id]
        const overdue = r.status === 'open' && new Date(r.due_at) < new Date()
        return (
          <li key={r.id}>
            <Link to={`/complaints/${r.complaint_id}?tab=requests`} className="block px-5 py-4 hover:bg-surface-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-peri ltr-nums">{c?.ref_no}</span>
                <Badge className={r.status === 'open' ? 'bg-warn-50 text-warn ring-warn/30' : 'bg-ok-50 text-ok ring-ok/25'}>{t(`requestStatus.${r.status}`)}</Badge>
                {overdue && <Badge className="bg-danger-50 text-danger ring-danger/25">{t('requests.overdue')}</Badge>}
                <span className="ms-auto text-xs text-mist">{t('requests.due', { date: fmtDate(r.due_at) })}</span>
              </div>
              <p className="mt-1 text-sm font-medium text-ink">{c?.title}</p>
              <p className={cx('mt-1 line-clamp-2 text-sm', r.status === 'open' ? 'text-dusk' : 'text-mist')}>{r.question}</p>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function ActionList({ items, complaints }) {
  const { t, fmtDate } = useI18n()
  if (!items.length) return <EmptyState title={t('inbox.noActions')} />
  const tone = { pending: 'bg-warn-50 text-warn ring-warn/30', completed: 'bg-aqua-50 text-aqua-700 ring-aqua/40', verified: 'bg-ok-50 text-ok ring-ok/25' }
  return (
    <ul className="divide-y divide-line">
      {items.map((a) => {
        const c = complaints[a.complaint_id]
        return (
          <li key={a.id}>
            <Link to={`/complaints/${a.complaint_id}?tab=decision`} className="block px-5 py-4 hover:bg-surface-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-peri ltr-nums">{c?.ref_no}</span>
                <Badge className={tone[a.status]}>{t(`actionStatus.${a.status}`)}</Badge>
                <span className="ms-auto text-xs text-mist">{t('decision.dueBy', { date: fmtDate(a.due_date) })}</span>
              </div>
              <p className="mt-1 text-sm font-medium text-ink">{a.description}</p>
              <p className="mt-0.5 text-xs text-mist">{c?.title}</p>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
