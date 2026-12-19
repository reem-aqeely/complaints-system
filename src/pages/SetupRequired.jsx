import { Database } from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { LangToggle } from '../components/layout.jsx'

export default function SetupRequired() {
  const { t } = useI18n()
  return (
    <div className="grid min-h-screen place-items-center bg-surface-2 p-6">
      <div className="w-full max-w-xl rounded-xl border border-line border-t-4 border-t-brand bg-white p-8 shadow-card">
        <div className="mb-4 flex items-center justify-between">
          <img src="/brand/cst-logo.png" alt="" className="h-14" />
          <LangToggle />
        </div>
        <div className="flex items-start gap-3">
          <Database className="mt-1 size-6 shrink-0 text-brand" />
          <div>
            <h1 className="text-xl font-bold text-ink">{t('setup.title')}</h1>
            <p className="mt-2 text-sm leading-relaxed text-dusk">{t('setup.body')}</p>
            <pre className="mt-4 overflow-x-auto rounded-md bg-ink p-4 text-xs leading-relaxed text-white ltr-nums" dir="ltr">
{`VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...`}
            </pre>
            <p className="mt-3 text-xs text-mist">{t('setup.hint')}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
