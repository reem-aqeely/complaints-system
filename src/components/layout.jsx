import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell, BellRing, ClipboardList, FilePlus2, Gauge, Inbox, Languages, LayoutList, LogOut, Menu,
  Settings2, UserCircle2, Users, X,
} from 'lucide-react'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import { useI18n } from '../lib/i18n.jsx'
import { listNotifications, markNotificationsRead } from '../lib/api.js'
import { ROLE_HOME } from '../lib/constants.js'
import { cx } from './ui.jsx'

// ---------------------------------------------------------------- brand
export function Logo({ variant = 'color', className }) {
  const { t } = useI18n()
  return <img src={variant === 'white' ? '/brand/cst-logo-white.png' : '/brand/cst-logo.png'} alt={t('app.org')} className={cx('h-11 w-auto', className)} />
}

export function PrototypeTag({ dark }) {
  const { t } = useI18n()
  return (
    <span className={cx(
      'rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset',
      dark ? 'bg-white/10 text-aqua ring-white/20' : 'bg-aqua-50 text-aqua-700 ring-aqua/40',
    )}>
      {t('app.prototype')}
    </span>
  )
}

export function LangToggle({ dark }) {
  const { lang, toggleLang } = useI18n()
  return (
    <button
      onClick={toggleLang}
      className={cx(
        'inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium',
        dark ? 'text-white/85 hover:bg-white/10' : 'text-ink hover:bg-surface',
      )}
      aria-label="Switch language"
    >
      <Languages className="size-4" />
      {lang === 'ar' ? 'English' : 'العربية'}
    </button>
  )
}

// ------------------------------------------------------- public layout
export function PublicLayout() {
  const { t } = useI18n()
  const { user, role } = useAuth()
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-3">
            <Logo className="h-10 sm:h-14" />
            <span className="hidden sm:inline"><PrototypeTag /></span>
          </Link>
          <nav className="flex items-center gap-1 sm:gap-2">
            <LangToggle />
            {user ? (
              <Link to={ROLE_HOME[role] || '/'} className="rounded-md bg-brand px-4 py-2 text-sm font-medium whitespace-nowrap text-white hover:bg-brand-700">
                {t('nav.myAccount')}
              </Link>
            ) : (
              <Link to="/login" className="rounded-md bg-brand px-4 py-2 text-sm font-medium whitespace-nowrap text-white hover:bg-brand-700">
                {t('nav.login')}
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="bg-ink text-white/75">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <Logo variant="white" className="h-14" />
          <p className="text-xs leading-relaxed sm:text-end">
            {t('app.footer')}
            <br />
            {t('app.footerNote')}
          </p>
        </div>
      </footer>
    </div>
  )
}

// ------------------------------------------------------- notifications
export function useNotificationText() {
  const { t, lang } = useI18n()
  return useCallback(
    (n) => {
      const meta = { ...n.meta }
      if (meta.target) meta.target = t(`requestTarget.${meta.target}`)
      if (meta.outcome) meta.outcome = t(`outcome.${meta.outcome}`)
      return t(`notif.${n.type}`, meta)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, lang],
  )
}

function NotificationBell() {
  const { t, fmtRelative } = useI18n()
  const { user } = useAuth()
  const text = useNotificationText()
  const navigate = useNavigate()
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)

  const load = useCallback(async () => {
    try {
      setItems(await listNotifications(30))
    } catch {
      /* ignore — the bell is not critical */
    }
  }, [])

  useEffect(() => {
    if (!user) return
    load()
    const channel = supabase
      .channel(`notif-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, load)
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [user, load])

  useEffect(() => {
    const close = (e) => !boxRef.current?.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const unread = items.filter((n) => !n.read_at)

  const openItem = async (n) => {
    setOpen(false)
    if (!n.read_at) {
      await markNotificationsRead([n.id]).catch(() => {})
      load()
    }
    if (n.complaint_id) navigate(`/complaints/${n.complaint_id}`)
  }

  return (
    <div className="relative" ref={boxRef}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative grid size-9 place-items-center rounded-md text-ink hover:bg-surface"
        aria-label={t('nav.notifications')}
      >
        {unread.length ? <BellRing className="size-5" /> : <Bell className="size-5" />}
        {unread.length > 0 && (
          <span className="absolute -top-0.5 -end-0.5 grid min-w-4.5 place-items-center rounded-full bg-danger px-1 text-[10px] leading-4.5 font-bold text-white">
            {unread.length > 9 ? '9+' : unread.length}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute end-0 z-40 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-line bg-white shadow-pop">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="font-semibold text-ink">{t('nav.notifications')}</p>
            {unread.length > 0 && (
              <button className="text-xs font-medium text-brand hover:underline"
                onClick={async () => { await markNotificationsRead(unread.map((n) => n.id)); load() }}>
                {t('notifications.markAll')}
              </button>
            )}
          </div>
          <ul className="max-h-96 divide-y divide-line overflow-y-auto">
            {items.length === 0 && <li className="px-4 py-8 text-center text-sm text-mist">{t('notifications.empty')}</li>}
            {items.slice(0, 12).map((n) => (
              <li key={n.id}>
                <button onClick={() => openItem(n)} className={cx('flex w-full gap-3 px-4 py-3 text-start hover:bg-surface-2', !n.read_at && 'bg-brand-50/50')}>
                  <span className={cx('mt-1.5 size-2 shrink-0 rounded-full', n.read_at ? 'bg-transparent' : 'bg-brand')} />
                  <span className="flex-1">
                    <span className="block text-sm text-ink">{text(n)}</span>
                    <span className="mt-0.5 block text-xs text-mist">{fmtRelative(n.created_at)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Link to="/notifications" onClick={() => setOpen(false)} className="block border-t border-line px-4 py-2.5 text-center text-sm font-medium text-brand hover:bg-surface-2">
            {t('notifications.viewAll')}
          </Link>
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------ app shell
const NAV = {
  beneficiary: [
    { to: '/my', icon: ClipboardList, key: 'nav.myComplaints', end: true },
    { to: '/my/new', icon: FilePlus2, key: 'nav.newComplaint' },
  ],
  supervisor: [
    { to: '/dashboard', icon: Gauge, key: 'nav.dashboard' },
    { to: '/queue', icon: LayoutList, key: 'nav.complaints' },
  ],
  researcher: [{ to: '/queue', icon: LayoutList, key: 'nav.myWork' }],
  committee: [
    { to: '/queue', icon: LayoutList, key: 'nav.committeeQueue' },
    { to: '/dashboard', icon: Gauge, key: 'nav.dashboard' },
  ],
  provider: [{ to: '/inbox', icon: Inbox, key: 'nav.inbox' }],
  department: [{ to: '/inbox', icon: Inbox, key: 'nav.inbox' }],
  admin: [
    { to: '/dashboard', icon: Gauge, key: 'nav.dashboard' },
    { to: '/queue', icon: LayoutList, key: 'nav.complaints' },
    { to: '/admin/users', icon: Users, key: 'nav.users' },
    { to: '/admin/settings', icon: Settings2, key: 'nav.settings' },
  ],
}

export function AppShell() {
  const { t } = useI18n()
  const { profile, role, signOut } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => setMobileOpen(false), [location.pathname])

  const items = [
    ...(NAV[role] || []),
    { to: '/notifications', icon: Bell, key: 'nav.notifications' },
    { to: '/profile', icon: UserCircle2, key: 'nav.profile' },
  ]

  const sidebar = (
    <div className="flex h-full flex-col bg-ink text-white">
      <div className="flex items-center justify-between px-5 pt-5 pb-4">
        <Link to="/"><Logo variant="white" className="h-12" /></Link>
        <button className="rounded p-1 text-white/70 hover:bg-white/10 lg:hidden" onClick={() => setMobileOpen(false)} aria-label="close">
          <X className="size-5" />
        </button>
      </div>
      <div className="mx-5 mb-4 border-t border-white/10 pt-4">
        <p className="text-[11px] font-medium tracking-wide text-peri uppercase">{t('app.system')}</p>
        <div className="mt-1.5"><PrototypeTag dark /></div>
      </div>
      <nav className="flex-1 space-y-1 px-3">
        {items.map((it) => (
          <NavLink
            key={it.to}
            to={it.to}
            end={it.end}
            className={({ isActive }) =>
              cx(
                'flex items-center gap-3 rounded-md border-s-[3px] px-3 py-2.5 text-sm font-medium transition-colors',
                isActive ? 'border-aqua bg-white/10 text-white' : 'border-transparent text-white/70 hover:bg-white/5 hover:text-white',
              )
            }
          >
            <it.icon className="size-4.5" />
            {t(it.key)}
          </NavLink>
        ))}
      </nav>
      <div className="m-3 rounded-lg bg-white/5 p-3">
        <p className="truncate text-sm font-medium">{profile?.full_name || t('common.user')}</p>
        <p className="text-xs text-white/60">{t(`role.${role}`)}</p>
        <button
          onClick={async () => { await signOut(); navigate('/login') }}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-md bg-white/10 py-2 text-sm hover:bg-white/15"
        >
          <LogOut className="size-4" />
          {t('nav.logout')}
        </button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-surface-2">
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 lg:block">{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink-950/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 start-0 w-72">{sidebar}</aside>
        </div>
      )}
      <div className="lg:ps-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-line bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-2">
            <button className="grid size-9 place-items-center rounded-md text-ink hover:bg-surface lg:hidden" onClick={() => setMobileOpen(true)} aria-label="menu">
              <Menu className="size-5" />
            </button>
            <img src="/brand/cst-mark.png" alt="" className="size-8 lg:hidden" />
            <span className="hidden text-sm font-semibold text-ink sm:inline">{t('app.title')}</span>
          </div>
          <div className="flex items-center gap-1">
            <LangToggle />
            <NotificationBell />
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
