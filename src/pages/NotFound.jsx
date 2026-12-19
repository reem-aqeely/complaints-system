import { Link } from 'react-router-dom'
import { useI18n } from '../lib/i18n.jsx'

export default function NotFound() {
  const { t } = useI18n()
  return (
    <div className="grid min-h-screen place-items-center bg-ink p-6 text-center text-white">
      <div>
        <p className="text-7xl font-bold text-aqua ltr-nums">404</p>
        <h1 className="mt-4 text-2xl font-bold text-white">{t('notFound.title')}</h1>
        <p className="mt-2 text-white/70">{t('notFound.body')}</p>
        <Link to="/" className="mt-6 inline-block rounded-md bg-brand px-5 py-2.5 text-sm font-medium hover:bg-brand-700">
          {t('notFound.home')}
        </Link>
      </div>
    </div>
  )
}
