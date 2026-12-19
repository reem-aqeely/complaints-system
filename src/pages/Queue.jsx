import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Inbox, Search } from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { useAuth } from '../lib/auth.jsx'
import { useLookups } from '../lib/lookups.jsx'
import { useLoad } from '../lib/hooks.js'
import { listComplaints } from '../lib/api.js'
import { OPEN_STATUSES } from '../lib/constants.js'
import { slaInfo } from '../lib/validation.js'
import { Card, EmptyState, Input, PageHeader, PageLoader, PriorityBadge, Select, SlaBadge, StatusBadge, Tabs } from '../components/ui.jsx'

const IN_PROGRESS = ['in_study', 'pending_committee', 'in_execution']

/** Preset views per role: [id, filter(c, profile)] */
const VIEWS = {
  supervisor: [
    ['screening', (c) => c.status === 'submitted'],
    ['inProgress', (c) => IN_PROGRESS.includes(c.status)],
    ['overdue', (c) => slaInfo(c.sla_due_at, c.status).state === 'overdue'],
    ['returned', (c) => c.status === 'returned'],
    ['all', () => true],
  ],
  researcher: [
    ['mine', (c, p) => c.assigned_to === p.id && OPEN_STATUSES.includes(c.status)],
    ['team', (c, p) => c.team_id === p.team_id && OPEN_STATUSES.includes(c.status)],
    ['closedMine', (c, p) => c.assigned_to === p.id && !OPEN_STATUSES.includes(c.status)],
  ],
  committee: [
    ['pendingDecision', (c) => c.status === 'pending_committee'],
    ['decided', (c) => ['in_execution', 'closed'].includes(c.status)],
  ],
}
VIEWS.admin = VIEWS.supervisor

export default function Queue() {
  const { t, name, fmtDate } = useI18n()
  const { profile, role } = useAuth()
  const { providers, categories, teams, providerById, categoryById, staffById } = useLookups()
  const navigate = useNavigate()
  const views = VIEWS[role]
  const [view, setView] = useState(views[0][0])
  const [filters, setFilters] = useState({ search: '', provider_id: '', category_id: '', team_id: '' })
  const set = (k, v) => setFilters((f) => ({ ...f, [k]: v }))

  const { data, loading } = useLoad(() => listComplaints({ limit: 500 }), [])
  const all = useMemo(() => data || [], [data])

  const counts = Object.fromEntries(views.map(([id, fn]) => [id, all.filter((c) => fn(c, profile)).length]))
  const rows = useMemo(() => {
    const fn = views.find(([id]) => id === view)[1]
    const s = filters.search.trim().toLowerCase()
    return all.filter((c) =>
      fn(c, profile) &&
      (!filters.provider_id || c.provider_id === filters.provider_id) &&
      (!filters.category_id || c.category_id === filters.category_id) &&
      (!filters.team_id || c.team_id === filters.team_id) &&
      (!s || c.ref_no.toLowerCase().includes(s) || c.title.toLowerCase().includes(s)))
  }, [all, view, views, filters, profile])

  return (
    <>
      <PageHeader eyebrow={t(`queue.eyebrow_${role}`)} title={t(`queue.title_${role}`)} subtitle={t(`queue.subtitle_${role}`)} />
      <Card>
        <Tabs className="px-3" value={view} onChange={setView}
          tabs={views.map(([id]) => ({ id, label: t(`queue.view_${id}`), count: counts[id], alert: id === 'overdue' && counts[id] > 0 }))} />
        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-mist" />
            <Input value={filters.search} onChange={(e) => set('search', e.target.value)} placeholder={t('queue.search')} className="ps-9" />
          </div>
          <Select value={filters.provider_id} onChange={(e) => set('provider_id', e.target.value)} aria-label={t('complaint.provider')}>
            <option value="">{t('queue.allProviders')}</option>
            {providers.map((p) => <option key={p.id} value={p.id}>{name(p)}</option>)}
          </Select>
          <Select value={filters.category_id} onChange={(e) => set('category_id', e.target.value)} aria-label={t('complaint.category')}>
            <option value="">{t('queue.allCategories')}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}
          </Select>
          {role !== 'researcher' && (
            <Select value={filters.team_id} onChange={(e) => set('team_id', e.target.value)} aria-label={t('screen.team')}>
              <option value="">{t('queue.allTeams')}</option>
              {teams.map((x) => <option key={x.id} value={x.id}>{name(x)}</option>)}
            </Select>
          )}
        </div>

        {loading ? <PageLoader /> : rows.length === 0 ? (
          <EmptyState icon={Inbox} title={t('queue.empty')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="bg-surface-2 text-xs text-mist">
                <tr>
                  {['ref', 'subject', 'status', 'sla', 'assignee', 'submitted'].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-start font-medium">{t(`queue.col_${h}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((c) => (
                  <tr key={c.id} onClick={() => navigate(`/complaints/${c.id}`)} className="cursor-pointer hover:bg-surface-2">
                    <td className="px-4 py-3 font-semibold whitespace-nowrap text-peri ltr-nums">{c.ref_no}</td>
                    <td className="max-w-80 px-4 py-3">
                      <p className="truncate font-medium text-ink">{c.title}</p>
                      <p className="truncate text-xs text-mist">{name(providerById[c.provider_id])} · {name(categoryById[c.category_id])}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1"><StatusBadge status={c.status} /><PriorityBadge priority={c.priority} /></div>
                    </td>
                    <td className="px-4 py-3"><SlaBadge dueAt={c.sla_due_at} status={c.status} /></td>
                    <td className="px-4 py-3 whitespace-nowrap text-dusk">{c.assigned_to ? staffById[c.assigned_to]?.full_name : '—'}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-mist">{fmtDate(c.submitted_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}
