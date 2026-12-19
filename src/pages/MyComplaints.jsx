import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardList, FilePlus2, MessageCircleQuestion, RotateCcw } from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { useAuth } from '../lib/auth.jsx'
import { useLoad } from '../lib/hooks.js'
import { listComplaints, listMyOpenRequests } from '../lib/api.js'
import { OPEN_STATUSES } from '../lib/constants.js'
import { Alert, Card, EmptyState, PageHeader, PageLoader, Tabs } from '../components/ui.jsx'
import { ComplaintRow } from '../components/complaint.jsx'

export default function MyComplaints() {
  const { t } = useI18n()
  const { profile } = useAuth()
  const [tab, setTab] = useState('open')
  const { data, loading } = useLoad(async () => {
    const [complaints, requests] = await Promise.all([
      listComplaints({ complainant_id: profile.id }),
      listMyOpenRequests(),
    ])
    return { complaints, requests: requests.filter((r) => r.target === 'complainant') }
  }, [profile.id])

  const complaints = useMemo(() => data?.complaints ?? [], [data])
  const open = complaints.filter((c) => OPEN_STATUSES.includes(c.status))
  const closed = complaints.filter((c) => !OPEN_STATUSES.includes(c.status))
  const returned = complaints.filter((c) => c.status === 'returned')
  const shown = tab === 'open' ? open : closed
  const byId = Object.fromEntries(complaints.map((c) => [c.id, c]))

  return (
    <>
      <PageHeader
        eyebrow={t('my.eyebrow')}
        title={t('my.title', { name: profile.full_name?.split(' ')[0] || '' })}
        subtitle={t('my.subtitle')}
        actions={
          <Link to="/my/new" className="inline-flex h-10 items-center gap-2 rounded-md bg-brand px-4 text-sm font-medium text-white hover:bg-brand-700">
            <FilePlus2 className="size-4" />
            {t('nav.newComplaint')}
          </Link>
        }
      />

      {loading ? <PageLoader /> : (
        <div className="space-y-5">
          {data.requests.map((r) => (
            <Alert key={r.id} tone="warn" icon={MessageCircleQuestion} title={t('my.requestAlert', { ref: byId[r.complaint_id]?.ref_no || '' })}
              action={<Link to={`/complaints/${r.complaint_id}?tab=requests`} className="self-center text-sm font-semibold whitespace-nowrap underline">{t('my.respondNow')}</Link>}>
              {r.question}
            </Alert>
          ))}
          {returned.map((c) => (
            <Alert key={c.id} tone="warn" icon={RotateCcw} title={t('my.returnedAlert', { ref: c.ref_no })}
              action={<Link to={`/complaints/${c.id}`} className="self-center text-sm font-semibold whitespace-nowrap underline">{t('my.completeNow')}</Link>}>
              {t('my.returnedBody')}
            </Alert>
          ))}

          <Card>
            <Tabs className="px-3" value={tab} onChange={setTab}
              tabs={[
                { id: 'open', label: t('my.openTab'), count: open.length },
                { id: 'closed', label: t('my.closedTab'), count: closed.length },
              ]} />
            {shown.length === 0 ? (
              <EmptyState icon={ClipboardList}
                title={tab === 'open' ? t('my.emptyOpen') : t('my.emptyClosed')}
                body={tab === 'open' ? t('my.emptyOpenBody') : null}
                action={tab === 'open' && (
                  <Link to="/my/new" className="inline-flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
                    <FilePlus2 className="size-4" />{t('nav.newComplaint')}
                  </Link>
                )} />
            ) : (
              <div className="divide-y divide-line">
                {shown.map((c) => <ComplaintRow key={c.id} c={c} />)}
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  )
}
