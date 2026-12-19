import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronDown, Fingerprint, KeyRound, Mail, MessageSquare, ShieldCheck, Smartphone, Timer } from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { useErrorText } from '../lib/hooks.js'
import { callFunction, exchangeToken, signInWithEmail } from '../lib/api.js'
import { isValidSaudiId, normalizePhone } from '../lib/validation.js'
import { Alert, Button, Field, Input, Tabs, cx } from '../components/ui.jsx'

const DEMO_ACCOUNTS = [
  ['beneficiary@demo.test', 'beneficiary'],
  ['visitor@demo.test', 'beneficiary'],
  ['supervisor@demo.test', 'supervisor'],
  ['researcher.billing@demo.test', 'researcher'],
  ['researcher.mobile@demo.test', 'researcher'],
  ['committee@demo.test', 'committee'],
  ['provider.stc@demo.test', 'provider'],
  ['provider.mobily@demo.test', 'provider'],
  ['qos@demo.test', 'department'],
  ['admin@demo.test', 'admin'],
]
const DEMO_PASSWORD = 'Demo@12345'
const DEMO_NAFATH = ['1012345678', '1098765432', '2123456789']

export default function Login() {
  const { t } = useI18n()
  const [params] = useSearchParams()
  const [tab, setTab] = useState('nafath')
  const [prefill, setPrefill] = useState(null)

  return (
    <div className="relative bg-surface-2">
      <div className="absolute inset-x-0 top-0 h-56 bg-ink" aria-hidden />
      <div className="relative mx-auto grid max-w-5xl gap-6 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_20rem]">
        <div className="rounded-xl border border-line bg-white shadow-pop">
          <div className="px-6 pt-6">
            <p className="text-sm font-semibold text-peri">{t('login.eyebrow')}</p>
            <h1 className="mt-1 text-2xl font-bold">{t('login.title')}</h1>
            <p className="mt-1 text-sm text-mist">{t('login.subtitle')}</p>
          </div>
          {params.get('disabled') && <Alert tone="danger" className="mx-6 mt-4">{t('errors.ACCOUNT_DISABLED')}</Alert>}
          <Tabs
            className="mt-5 px-4"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'nafath', label: t('login.tab_nafath'), icon: Fingerprint },
              { id: 'phone', label: t('login.tab_phone'), icon: Smartphone },
              { id: 'email', label: t('login.tab_email'), icon: Mail },
            ]}
          />
          <div className="p-6">
            {tab === 'nafath' && <NafathLogin />}
            {tab === 'phone' && <PhoneLogin />}
            {tab === 'email' && <EmailLogin prefill={prefill} />}
          </div>
        </div>

        <DemoPanel onPick={(email) => { setPrefill({ email, password: DEMO_PASSWORD, at: Date.now() }); setTab('email') }} />
      </div>
    </div>
  )
}

// --------------------------------------------------------------- Nafath
function NafathLogin() {
  const { t } = useI18n()
  const errorText = useErrorText()
  const [nid, setNid] = useState('')
  const [req, setReq] = useState(null) // { request_id, number, options, expires_in }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const remaining = useCountdown(req?.expiresAt)

  const start = async (e) => {
    e.preventDefault()
    setError(null)
    if (!isValidSaudiId(nid)) return setError(t('errors.INVALID_NATIONAL_ID'))
    setBusy(true)
    try {
      const r = await callFunction('auth-sim', { action: 'nafath_init', national_id: nid.trim() })
      setReq({ ...r, expiresAt: Date.now() + r.expires_in * 1000 })
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const pick = async (number) => {
    setError(null)
    setBusy(true)
    try {
      const r = await callFunction('auth-sim', { action: 'nafath_confirm', request_id: req.request_id, number })
      await exchangeToken(r.token_hash)
      // AuthProvider picks up the new session and the router redirects.
    } catch (err) {
      setError(errorText(err))
      if (['CHALLENGE_EXPIRED', 'TOO_MANY_ATTEMPTS'].includes(err.code)) setReq(null)
    } finally {
      setBusy(false)
    }
  }

  if (req && remaining > 0) {
    return (
      <div className="grid gap-6 md:grid-cols-[1fr_15rem] md:items-center">
        <div>
          <p className="text-sm text-dusk">{t('login.nafathOpenApp')}</p>
          <p className="my-4 text-6xl font-bold text-brand ltr-nums">{req.number}</p>
          <p className="flex items-center gap-1.5 text-sm text-mist">
            <Timer className="size-4" />
            {t('login.expiresIn', { seconds: remaining })}
          </p>
          {error && <Alert tone="danger" className="mt-4">{error}</Alert>}
          <button className="mt-4 text-sm font-medium text-brand hover:underline" onClick={() => setReq(null)}>
            {t('login.cancelRequest')}
          </button>
        </div>
        {/* Simulated Nafath mobile app */}
        <div className="mx-auto w-56 rounded-[2rem] border-[6px] border-ink bg-white p-4 shadow-pop">
          <div className="mx-auto mb-3 h-1.5 w-14 rounded-full bg-line-strong" />
          <div className="flex items-center justify-center gap-1.5 text-sm font-semibold text-[#007a5e]">
            <ShieldCheck className="size-4" />
            {t('login.nafathApp')}
          </div>
          <p className="mt-3 text-center text-xs text-dusk">{t('login.nafathPick')}</p>
          <div className="mt-4 grid gap-2">
            {req.options.map((n) => (
              <button key={n} disabled={busy} onClick={() => pick(n)}
                className="rounded-lg bg-surface py-3 text-2xl font-bold text-ink ring-1 ring-line-strong hover:bg-[#e6f6f1] hover:ring-[#007a5e] disabled:opacity-50 ltr-nums">
                {n}
              </button>
            ))}
          </div>
          <p className="mt-3 text-center text-[10px] text-mist">{t('login.simulated')}</p>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={start} className="space-y-4">
      <p className="text-sm leading-relaxed text-dusk">{t('login.nafathIntro')}</p>
      <Field label={t('login.nationalId')} htmlFor="nid" hint={t('login.nationalIdHint')}>
        <Input id="nid" inputMode="numeric" maxLength={10} value={nid} onChange={(e) => setNid(e.target.value.replace(/\D/g, ''))}
          placeholder="1XXXXXXXXX" className="ltr-nums" dir="ltr" autoComplete="off" />
      </Field>
      {error && <Alert tone="danger">{error}</Alert>}
      {req && remaining <= 0 && <Alert tone="warn">{t('errors.CHALLENGE_EXPIRED')}</Alert>}
      <Button type="submit" loading={busy} icon={Fingerprint} className="w-full" size="lg">{t('login.nafathSend')}</Button>
      <p className="text-xs text-mist">
        {t('login.demoNafath')}{' '}
        {DEMO_NAFATH.map((id) => (
          <button type="button" key={id} onClick={() => setNid(id)} className="me-2 font-medium text-brand hover:underline ltr-nums">{id}</button>
        ))}
      </p>
    </form>
  )
}

// ---------------------------------------------------------------- Phone
const RESEND_AFTER_SECONDS = 45

function PhoneLogin() {
  const { t, lang } = useI18n()
  const errorText = useErrorText()
  const [phone, setPhone] = useState('')
  const [req, setReq] = useState(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const remaining = useCountdown(req?.expiresAt)
  // A lost SMS should not lock the user out: allow a resend after a short wait
  const resendIn = useCountdown(req?.resendAt)

  const send = async (e) => {
    e?.preventDefault()
    setError(null)
    if (!normalizePhone(phone)) return setError(t('errors.INVALID_PHONE'))
    setBusy(true)
    try {
      const r = await callFunction('auth-sim', { action: 'phone_init', phone, lang })
      setReq({ ...r, expiresAt: Date.now() + r.expires_in * 1000, resendAt: Date.now() + RESEND_AFTER_SECONDS * 1000 })
      setCode('')
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const verify = async (e) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const r = await callFunction('auth-sim', { action: 'phone_confirm', request_id: req.request_id, code })
      await exchangeToken(r.token_hash)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  if (req) {
    return (
      <form onSubmit={verify} className="space-y-4">
        {req.simulated_code ? (
          // Fallback when no SMS provider is configured: the code is shown on screen
          <div className="flex gap-3 rounded-lg bg-ink p-4 text-white">
            <MessageSquare className="mt-0.5 size-5 shrink-0 text-aqua" />
            <div className="text-sm">
              <p className="font-semibold">{t('login.smsTitle')}</p>
              <p className="mt-1 text-white/80">{t('login.smsBody')} <b className="text-lg tracking-widest text-aqua ltr-nums">{req.simulated_code}</b></p>
              <p className="mt-1 text-[11px] text-white/50">{t('login.simulated')}</p>
            </div>
          </div>
        ) : (
          <div className="flex gap-3 rounded-lg border border-brand/20 bg-brand-50 p-4">
            <MessageSquare className="mt-0.5 size-5 shrink-0 text-brand" />
            <div className="text-sm">
              <p className="font-semibold text-ink">{t('login.smsSentTitle')}</p>
              <p className="mt-1 text-dusk">{t('login.smsSentBody')} <b className="ltr-nums" dir="ltr">{req.phone}</b></p>
            </div>
          </div>
        )}
        <Field label={t('login.code')} htmlFor="otp">
          <Input id="otp" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            className="text-center text-xl tracking-[0.5em] ltr-nums" dir="ltr" autoComplete="one-time-code" />
        </Field>
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" loading={busy} disabled={code.length !== 6 || remaining <= 0} icon={KeyRound} className="w-full" size="lg">
          {t('login.verify')}
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <button type="button" className="font-medium text-brand hover:underline" onClick={() => setReq(null)}>{t('login.changePhone')}</button>
          {resendIn > 0 && remaining > 0
            ? <span className="text-mist">{t('login.resendIn', { seconds: resendIn })}</span>
            : <button type="button" disabled={busy} className="font-medium text-brand hover:underline disabled:opacity-50" onClick={send}>{t('login.resend')}</button>}
        </div>
        {!req.simulated_code && resendIn <= 0 && <p className="text-xs leading-relaxed text-mist">{t('login.noSmsHint')}</p>}
      </form>
    )
  }

  return (
    <form onSubmit={send} className="space-y-4">
      <p className="text-sm leading-relaxed text-dusk">{t('login.phoneIntro')}</p>
      <Field label={t('login.phone')} htmlFor="phone" hint={t('login.phoneHint')}>
        <Input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="05XXXXXXXX"
          className="ltr-nums" dir="ltr" autoComplete="tel" />
      </Field>
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="submit" loading={busy} icon={Smartphone} className="w-full" size="lg">{t('login.sendCode')}</Button>
    </form>
  )
}

// ---------------------------------------------------------------- Email
function EmailLogin({ prefill }) {
  const { t } = useI18n()
  const errorText = useErrorText()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (prefill) {
      setEmail(prefill.email)
      setPassword(prefill.password)
    }
  }, [prefill])

  const submit = async (e) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await signInWithEmail(email, password)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label={t('login.email')} htmlFor="email">
        <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" autoComplete="email" required />
      </Field>
      <Field label={t('login.password')} htmlFor="password">
        <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} dir="ltr" autoComplete="current-password" required />
      </Field>
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="submit" loading={busy} icon={Mail} className="w-full" size="lg">{t('login.signIn')}</Button>
      <p className="text-center text-sm text-mist">
        {t('login.noAccount')}{' '}
        <Link to="/register" className="font-medium text-brand hover:underline">{t('login.createAccount')}</Link>
      </p>
    </form>
  )
}

// ------------------------------------------------------------ demo panel
function DemoPanel({ onPick }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(true)
  return (
    <aside className="h-fit rounded-xl border border-line bg-white shadow-card">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between px-5 py-4 text-start">
        <span>
          <span className="block text-xs font-semibold text-peri">{t('login.demoEyebrow')}</span>
          <span className="block font-semibold text-ink">{t('login.demoTitle')}</span>
        </span>
        <ChevronDown className={cx('size-5 text-mist transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="border-t border-line px-3 pt-2 pb-4">
          <p className="px-2 pb-2 text-xs text-mist">{t('login.demoHint', { password: DEMO_PASSWORD })}</p>
          <ul className="space-y-0.5">
            {DEMO_ACCOUNTS.map(([email, role]) => (
              <li key={email}>
                <button onClick={() => onPick(email)} className="w-full rounded-md px-2 py-1.5 text-start hover:bg-surface">
                  <span className="block text-xs font-medium text-ink">{t(`role.${role}`)}</span>
                  <span className="block truncate text-[11px] text-mist" dir="ltr">{email}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  )
}

function useCountdown(expiresAt) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!expiresAt) return
    const tick = () => setNow(Date.now())
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 1000)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [expiresAt])
  return expiresAt ? Math.max(0, Math.round((expiresAt - now) / 1000)) : 0
}
