import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import {
  AlarmClock, CheckCircle2, Clock3, Gavel, Inbox, ShieldAlert, Smile, Timer, TrendingUp, Zap,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useI18n } from '../lib/i18n.jsx'
import { useAuth } from '../lib/auth.jsx'
import { useAction, useLoad } from '../lib/hooks.js'
import { rpc } from '../lib/api.js'
import { STATUSES, STATUS_DOT } from '../lib/constants.js'
import { Button, Card, CardHeader, EmptyState, PageHeader, PageLoader, Stat, cx } from '../components/ui.jsx'

// Validated categorical pair (CVD ΔE 24.8): brand blue + deep aqua
const SERIES = { submitted: '#0800FF', closed: '#00A3C7' }
const AXIS = { fontSize: 12, fill: '#6b6ba0', fontFamily: 'inherit' }

export default function Dashboard() {
  const { t, name, fmtNumber, lang } = useI18n()
  const { role } = useAuth()
  const { busy, run } = useAction()
  const { data: s, loading, reload } = useLoad(() => rpc('dashboard_stats'), [])

  if (loading && !s) return <PageLoader />
  if (!s) return <EmptyState title={t('errors.UNKNOWN')} />

  const monthFmt = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { month: 'short' })
  const monthly = s.monthly.map((m) => ({
    ...m,
    label: monthFmt.format(new Date(`${m.month}-01T00:00:00`)),
  }))
  const providers = s.by_provider.slice(0, 8).map((p) => ({ name: name(p), total: p.total, open: p.open }))
  const statusTotal = Object.values(s.by_status).reduce((a, b) => a + b, 0) || 1

  const escalate = async () => {
    const res = await run(() => rpc('escalate_overdue'))
    if (res.ok) {
      const r = res.result
      toast.success(t('dashboard.escalated', { complaints: r.complaints_escalated, requests: r.requests_reminded }))
      reload()
    }
  }

  return (
    <>
      <PageHeader
        eyebrow={t('dashboard.eyebrow')}
        title={t('dashboard.title')}
        subtitle={t('dashboard.subtitle')}
        actions={role !== 'committee' && (
          <Button variant="secondary" icon={Zap} loading={busy} onClick={escalate}>{t('dashboard.runEscalation')}</Button>
        )}
      />

      {/* KPI row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={t('dashboard.open')} value={fmtNumber(s.open)} hint={t('dashboard.ofTotal', { total: fmtNumber(s.total) })} icon={Inbox} tone="brand" />
        <Stat label={t('dashboard.awaitingScreening')} value={fmtNumber(s.awaiting_screening)} icon={Clock3} tone="peri" />
        <Stat label={t('dashboard.overdue')} value={fmtNumber(s.overdue)} icon={AlarmClock} tone={s.overdue ? 'danger' : 'ok'} hint={t('dashboard.overdueHint')} />
        <Stat label={t('dashboard.pendingCommittee')} value={fmtNumber(s.pending_committee)} icon={Gavel} tone="grape" />
        <Stat label={t('dashboard.avgResolution')} value={s.avg_resolution_days ?? '—'} hint={t('dashboard.days')} icon={Timer} tone="aqua" />
        <Stat label={t('dashboard.slaCompliance')} value={s.sla_compliance != null ? `${s.sla_compliance}%` : '—'} hint={t('dashboard.slaHint')} icon={CheckCircle2} tone="ok" />
        <Stat label={t('dashboard.closed30')} value={fmtNumber(s.closed_30d)} icon={CheckCircle2} tone="ink" />
        <Stat label={t('dashboard.satisfaction')} value={s.avg_rating != null ? `${s.avg_rating} / 5` : '—'} hint={t('dashboard.ratings', { count: s.ratings_count })} icon={Smile} tone="peri" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        {/* Monthly trend */}
        <Card>
          <CardHeader title={t('dashboard.monthlyTitle')} eyebrow={t('dashboard.monthlyEyebrow')} />
          <div className="h-72 p-4" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly} barGap={2} barCategoryGap="28%" margin={{ top: 18, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#e1e2ed" />
                <XAxis dataKey="label" tick={AXIS} axisLine={{ stroke: '#bebed7' }} tickLine={false} reversed={lang === 'ar'} />
                <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} orientation={lang === 'ar' ? 'right' : 'left'} />
                <Tooltip cursor={{ fill: '#edeef5' }} contentStyle={{ borderRadius: 8, borderColor: '#e1e2ed', fontFamily: 'inherit', fontSize: 12 }} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12, fontFamily: 'inherit' }} />
                {['submitted', 'closed'].map((k) => (
                  <Bar key={k} dataKey={k} name={t(`dashboard.series_${k}`)} fill={SERIES[k]} radius={[4, 4, 0, 0]} maxBarSize={28}>
                    <LabelList dataKey={k} position="top" style={{ fontSize: 11, fill: '#404088' }} />
                  </Bar>
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Status distribution as a labelled list (identity never by colour alone) */}
        <Card>
          <CardHeader title={t('dashboard.statusTitle')} />
          <ul className="space-y-3 p-5">
            {STATUSES.map((st) => {
              const n = s.by_status[st] || 0
              return (
                <li key={st}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-ink">
                      <span className={cx('size-2.5 rounded-full', STATUS_DOT[st])} />
                      {t(`status.${st}`)}
                    </span>
                    <span className="font-semibold text-ink ltr-nums">{n}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface">
                    <div className={cx('h-full rounded-full', STATUS_DOT[st])} style={{ width: `${(n / statusTotal) * 100}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        {/* By provider */}
        <Card>
          <CardHeader title={t('dashboard.providerTitle')} eyebrow={t('dashboard.providerEyebrow')} />
          <div className="p-4" style={{ height: 56 + providers.length * 40 }} dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={providers} layout="vertical" margin={{ top: 4, right: 36, left: 8, bottom: 4 }}>
                <XAxis type="number" hide allowDecimals={false} reversed={lang === 'ar'} />
                <YAxis type="category" dataKey="name" width={150} tick={{ ...AXIS, fill: '#000061' }} axisLine={false} tickLine={false}
                  orientation={lang === 'ar' ? 'right' : 'left'} />
                <Tooltip cursor={{ fill: '#edeef5' }} contentStyle={{ borderRadius: 8, borderColor: '#e1e2ed', fontFamily: 'inherit', fontSize: 12 }} />
                <Bar dataKey="total" name={t('dashboard.series_total')} fill={SERIES.submitted} radius={4} maxBarSize={22}>
                  <LabelList dataKey="total" position={lang === 'ar' ? 'left' : 'right'} style={{ fontSize: 12, fill: '#404088' }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Recurring problems */}
        <Card>
          <CardHeader icon={TrendingUp} title={t('dashboard.hotspotsTitle')} eyebrow={t('dashboard.hotspotsEyebrow')} />
          {s.hotspots.length === 0 ? (
            <EmptyState title={t('dashboard.noHotspots')} />
          ) : (
            <ul className="divide-y divide-line">
              {s.hotspots.map((h, i) => (
                <li key={i} className="flex items-center gap-3 px-5 py-3">
                  <ShieldAlert className={cx('size-4.5 shrink-0', h.total >= 6 ? 'text-danger' : 'text-warn')} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{lang === 'ar' ? h.provider_ar : h.provider_en}</p>
                    <p className="truncate text-xs text-mist">{lang === 'ar' ? h.category_ar : h.category_en}</p>
                  </div>
                  <span className="text-sm font-bold text-ink ltr-nums">{h.total}</span>
                  <span className="text-xs text-mist">{t('dashboard.in90')}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="border-t border-line px-5 py-3 text-xs text-mist">{t('dashboard.hotspotsNote')}</p>
        </Card>
      </div>

      {/* Workload */}
      <Card className="mt-6">
        <CardHeader title={t('dashboard.workloadTitle')} eyebrow={t('dashboard.workloadEyebrow')}
          actions={<Link to="/queue" className="text-sm font-medium text-brand hover:underline">{t('nav.complaints')}</Link>} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-sm">
            <thead className="bg-surface-2 text-xs text-mist">
              <tr>
                <th className="px-5 py-2.5 text-start font-medium">{t('dashboard.researcher')}</th>
                <th className="px-5 py-2.5 text-start font-medium">{t('screen.team')}</th>
                <th className="px-5 py-2.5 text-start font-medium">{t('dashboard.openCases')}</th>
                <th className="px-5 py-2.5 text-start font-medium">{t('dashboard.overdue')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {s.workload.map((w) => (
                <tr key={w.id}>
                  <td className="px-5 py-3 font-medium text-ink">{w.full_name}</td>
                  <td className="px-5 py-3 text-dusk">{lang === 'ar' ? w.team_ar : w.team_en}</td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-24 overflow-hidden rounded-full bg-surface">
                        <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, w.open * 10)}%` }} />
                      </div>
                      <span className="font-semibold text-ink ltr-nums">{w.open}</span>
                    </div>
                  </td>
                  <td className={cx('px-5 py-3 font-semibold ltr-nums', w.overdue ? 'text-danger' : 'text-mist')}>{w.overdue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  )
}
