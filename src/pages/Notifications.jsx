import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck } from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { useLoad } from '../lib/hooks.js'
import { listNotifications, markNotificationsRead } from '../lib/api.js'
import { useNotificationText } from '../components/layout.jsx'
import { Button, Card, EmptyState, PageHeader, PageLoader, cx } from '../components/ui.jsx'

export default function Notifications() {
  const { t, fmtDateTime } = useI18n()
  const text = useNotificationText()
  const navigate = useNavigate()
  const { data, loading, reload } = useLoad(() => listNotifications(200), [])
  const items = data || []
  const unread = items.filter((n) => !n.read_at)

  return (
    <>
      <PageHeader eyebrow={t('notifications.eyebrow')} title={t('nav.notifications')}
        actions={unread.length > 0 && (
          <Button variant="secondary" icon={CheckCheck} onClick={async () => { await markNotificationsRead(unread.map((n) => n.id)); reload() }}>
            {t('notifications.markAll')}
          </Button>
        )} />
      <Card>
        {loading ? <PageLoader /> : items.length === 0 ? (
          <EmptyState icon={Bell} title={t('notifications.empty')} />
        ) : (
          <ul className="divide-y divide-line">
            {items.map((n) => (
              <li key={n.id}>
                <button
                  onClick={async () => {
                    if (!n.read_at) await markNotificationsRead([n.id]).catch(() => {})
                    if (n.complaint_id) navigate(`/complaints/${n.complaint_id}`)
                    else reload()
                  }}
                  className={cx('flex w-full items-start gap-3 px-5 py-4 text-start hover:bg-surface-2', !n.read_at && 'bg-brand-50/40')}>
                  <span className={cx('mt-1.5 size-2.5 shrink-0 rounded-full', n.read_at ? 'bg-line-strong' : 'bg-brand')} />
                  <span className="flex-1">
                    <span className={cx('block text-sm', n.read_at ? 'text-dusk' : 'font-medium text-ink')}>{text(n)}</span>
                    <span className="mt-0.5 block text-xs text-mist">{fmtDateTime(n.created_at)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}
