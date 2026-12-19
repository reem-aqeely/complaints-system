import { Link } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, BadgeCheck, Building2, CheckCircle2, ClipboardCheck, FileSearch, FileText, Fingerprint, Gavel,
  Globe2, Headset, Home, Mail, MessageSquareText, Plane, Smartphone, Sparkles, Ticket, UserRound,
} from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { useAuth } from '../lib/auth.jsx'
import { useLoad } from '../lib/hooks.js'
import { rpc } from '../lib/api.js'
import { ROLE_HOME } from '../lib/constants.js'
import { cx } from '../components/ui.jsx'

const STEP_ICONS = [ClipboardCheck, FileSearch, MessageSquareText, Gavel, CheckCircle2]
const STEP_TONES = ['border-brand text-brand', 'border-aqua text-aqua-700', 'border-grape text-grape', 'border-peri text-peri', 'border-ink text-ink']

export default function Landing() {
  const { t, dir } = useI18n()
  const { user, role } = useAuth()
  const Arrow = dir === 'rtl' ? ArrowLeft : ArrowRight
  const startHref = user ? (role === 'beneficiary' ? '/my/new' : ROLE_HOME[role]) : '/login'

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden bg-ink text-white">
        <div className="cst-arcs pointer-events-none absolute inset-0 opacity-90" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:py-20">
          <div>
            <p className="text-sm font-semibold text-aqua">{t('landing.eyebrow')}</p>
            <h1 className="mt-4 text-3xl leading-tight font-bold text-white sm:text-5xl sm:leading-tight">{t('landing.title')}</h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-white/80 sm:text-lg">{t('landing.subtitle')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to={startHref} className="inline-flex items-center gap-2 rounded-md bg-brand px-6 py-3 font-medium hover:bg-brand-700">
                {t('landing.cta')}
                <Arrow className="size-4" />
              </Link>
              {!user && (
                <Link to="/register" className="inline-flex items-center gap-2 rounded-md bg-white/10 px-6 py-3 font-medium ring-1 ring-white/25 hover:bg-white/15">
                  {t('landing.register')}
                </Link>
              )}
            </div>
          </div>

          <HeroOrbit />
        </div>
      </section>

      {/* Before you submit */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <SectionTitle eyebrow={t('landing.beforeEyebrow')} title={t('landing.beforeTitle')} />
        <div className="grid gap-5 md:grid-cols-3">
          {[
            [Headset, 'border-t-brand', 'text-brand', 'before1'],
            [Ticket, 'border-t-aqua', 'text-aqua-700', 'before2'],
            [FileText, 'border-t-grape', 'text-grape', 'before3'],
          ].map(([Icon, border, text, key]) => (
            <div key={key} className={cx('rounded-lg border border-line border-t-4 bg-surface-2 p-6', border)}>
              <Icon className={cx('size-7', text)} />
              <h3 className="mt-4 text-lg font-semibold">{t(`landing.${key}Title`)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-dusk">{t(`landing.${key}Body`)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="bg-surface-2 py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionTitle eyebrow={t('landing.howEyebrow')} title={t('landing.howTitle')} />
          <ol className="relative grid gap-8 md:grid-cols-5 md:gap-4">
            <span className="absolute top-10 right-[10%] left-[10%] hidden h-0.5 bg-line-strong md:block" aria-hidden />
            {STEP_ICONS.map((Icon, i) => (
              <li key={i} className="relative flex flex-col items-center text-center">
                <span className={cx('grid size-20 place-items-center rounded-full border-[3px] bg-white', STEP_TONES[i])}>
                  <Icon className="size-8" />
                </span>
                <span className="mt-3 text-xs font-bold text-peri ltr-nums">0{i + 1}</span>
                <h3 className="mt-1 font-semibold">{t(`landing.how${i + 1}Title`)}</h3>
                <p className="mt-1 text-sm leading-relaxed text-dusk">{t(`landing.how${i + 1}Body`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Access */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-2">
          <div>
            <SectionTitle eyebrow={t('landing.whoEyebrow')} title={t('landing.whoTitle')} />
            <ul className="space-y-3">
              {[[Home, 'citizen'], [UserRound, 'resident'], [Plane, 'visitor']].map(([Icon, k]) => (
                <li key={k} className="flex items-start gap-3 rounded-lg border border-line p-4">
                  <Icon className="mt-0.5 size-5 text-brand" />
                  <div>
                    <p className="font-semibold text-ink">{t(`beneficiaryType.${k}`)}</p>
                    <p className="text-sm text-dusk">{t(`landing.who_${k}`)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <SectionTitle eyebrow={t('landing.loginEyebrow')} title={t('landing.loginTitle')} />
            <ul className="space-y-3">
              {[[Fingerprint, 'nafath'], [Smartphone, 'phone'], [Mail, 'email']].map(([Icon, k]) => (
                <li key={k} className="flex items-start gap-3 rounded-lg bg-ink p-4 text-white">
                  <Icon className="mt-0.5 size-5 text-aqua" />
                  <div>
                    <p className="font-semibold">{t(`login.tab_${k}`)}</p>
                    <p className="text-sm text-white/75">{t(`landing.login_${k}`)}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-mist">
              <BadgeCheck className="size-3.5" />
              {t('landing.simNote')}
            </p>
          </div>
        </div>
      </section>

      <section className="border-t border-line bg-surface-2">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 py-12 text-center sm:px-6">
          <Globe2 className="size-8 text-peri" />
          <h2 className="text-2xl font-bold">{t('landing.finalTitle')}</h2>
          <Link to={startHref} className="inline-flex items-center gap-2 rounded-md bg-brand px-6 py-3 font-medium text-white hover:bg-brand-700">
            {t('landing.cta')}
            <Arrow className="size-4" />
          </Link>
        </div>
      </section>
    </>
  )
}

// ---------------------------------------------------------------- hero
// The complaint journey as an orbit around the Commission: beneficiary,
// provider, researcher, committee and the AI assistant, with live figures.
const ORBIT = [
  { icon: UserRound, key: 'landing.orbitBeneficiary', angle: -90 },
  { icon: Building2, key: 'landing.orbitProvider', angle: -18 },
  { icon: FileSearch, key: 'landing.orbitResearcher', angle: 54 },
  { icon: Gavel, key: 'landing.orbitCommittee', angle: 126 },
  { icon: Sparkles, key: 'landing.orbitAi', angle: 198, ai: true },
]
const ARCS = [
  { color: '#00d2ff', dash: '150 453', offset: 0, width: 5 },
  { color: '#0800ff', dash: '110 493', offset: -190, width: 5 },
  { color: '#5e1ad4', dash: '90 513', offset: -330, width: 5 },
  { color: '#7e92ff', dash: '120 483', offset: -450, width: 5 },
]

function HeroOrbit() {
  const { t, fmtNumber } = useI18n()
  const { data: stats } = useLoad(() => rpc('public_stats'), [])
  const pos = (deg) => ({
    left: `${50 + 50 * Math.cos((deg * Math.PI) / 180)}%`,
    top: `${50 + 50 * Math.sin((deg * Math.PI) / 180)}%`,
  })
  return (
    <div className="relative mx-auto w-full max-w-[30rem]">
     <div className="relative aspect-square w-full">
      {/* glow */}
      <div className="absolute inset-[18%] rounded-full bg-brand/40 blur-3xl" aria-hidden />

      {/* outer arcs echoing the CST mark */}
      <svg viewBox="0 0 200 200" className="orbit-arcs absolute inset-[3%]" aria-hidden>
        {ARCS.map((a) => (
          <circle key={a.color} cx="100" cy="100" r="96" fill="none" stroke={a.color} strokeWidth={a.width}
            strokeLinecap="round" strokeDasharray={a.dash} strokeDashoffset={a.offset} opacity="0.9" />
        ))}
        <circle cx="100" cy="100" r="88" fill="none" stroke="#7e92ff" strokeWidth="1.2" className="orbit-flow" opacity="0.7" />
      </svg>

      {/* rotating orbit with the parties of a complaint */}
      <div className="orbit-spin absolute inset-[17%] rounded-full border border-dashed border-white/25">
        {ORBIT.map(({ icon: Icon, key, angle, ai }) => (
          <div key={key} className="absolute -translate-x-1/2 -translate-y-1/2" style={pos(angle)}>
            <div className="orbit-counter flex flex-col items-center gap-1">
              <span className={cx('relative grid size-11 place-items-center rounded-full sm:size-12',
                ai ? 'bg-aqua text-ink shadow-[0_0_24px_rgb(0_210_255/0.6)]' : 'glass text-white')}>
                {ai && <span className="ping absolute inset-0 rounded-full text-aqua" />}
                <Icon className="size-5" />
              </span>
              <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
                ai ? 'bg-aqua/15 text-aqua' : 'bg-ink/60 text-white/85')}>{t(key)}</span>
            </div>
          </div>
        ))}
      </div>

      {/* the Commission at the centre */}
      <div className="absolute inset-[36%] grid place-items-center rounded-full bg-white shadow-[0_0_0_10px_rgb(255_255_255/0.08),0_0_60px_rgb(0_210_255/0.45)]">
        <img src="/brand/cst-mark.png" alt="" className="w-[64%]" />
      </div>

     </div>

     <div className="mt-4 grid gap-3 sm:mt-0 sm:block">
      {/* live figures */}
      <div className="float-a glass z-10 rounded-xl p-3 text-white sm:absolute sm:-top-6 sm:-start-10 sm:w-52">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-aqua">
          <span className="ping relative size-2 rounded-full bg-ok text-ok" />
          {t('landing.heroLive')}
        </p>
        <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
          <HeroStat value={stats ? fmtNumber(stats.closed_total) : '—'} label={t('landing.statClosed')} />
          <HeroStat value={stats?.avg_days ?? '—'} label={t('landing.statDays')} />
          <HeroStat value={stats?.satisfaction ? `${stats.satisfaction}/5` : '—'} label={t('landing.statRating')} />
        </dl>
      </div>

      {/* AI assistant */}
      <div className="float-b glass z-10 rounded-xl p-3 text-white sm:absolute sm:-end-10 sm:-bottom-6 sm:w-56">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <span className="grid size-7 place-items-center rounded-full bg-aqua text-ink"><Sparkles className="size-4" /></span>
          {t('landing.aiChipTitle')}
        </p>
        <p className="mt-1.5 text-xs leading-relaxed text-white/75">{t('landing.aiChipBody')}</p>
        <div className="ai-typing mt-2.5 space-y-1.5" aria-hidden>
          <span className="w-full" /><span className="w-4/5" /><span className="w-3/5" />
        </div>
      </div>
     </div>
    </div>
  )
}

function HeroStat({ value, label }) {
  return (
    <div>
      <dt className="sr-only">{label}</dt>
      <dd className="text-lg leading-tight font-bold ltr-nums">{value}</dd>
      <dd className="mt-0.5 text-[10px] leading-tight text-white/70">{label}</dd>
    </div>
  )
}

function SectionTitle({ eyebrow, title }) {
  return (
    <div className="mb-8">
      <p className="text-sm font-semibold text-peri">{eyebrow}</p>
      <h2 className="mt-1 text-2xl font-bold sm:text-3xl">{title}</h2>
    </div>
  )
}
