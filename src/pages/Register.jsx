import { useState } from 'react'
import { Link } from 'react-router-dom'
import { MailCheck, UserPlus } from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { useErrorText } from '../lib/hooks.js'
import { signUpWithEmail } from '../lib/api.js'
import { idTypeFor, isStrongPassword, isValidEmail, normalizePhone } from '../lib/validation.js'
import { Alert, Button, Checkbox, Field, Input } from '../components/ui.jsx'
import { IdentityFields, validateIdentity } from '../components/IdentityFields.jsx'

export default function Register() {
  const { t, lang } = useI18n()
  const errorText = useErrorText()
  const [form, setForm] = useState({
    full_name: '', beneficiary_type: '', id_type: '', id_number: '', nationality: '', phone: '',
    email: '', password: '', confirm: '', agree: false,
  })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(false)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const submit = async (e) => {
    e.preventDefault()
    const errs = validateIdentity(form)
    if (!isValidEmail(form.email)) errs.email = 'errors.INVALID_EMAIL'
    if (!isStrongPassword(form.password)) errs.password = 'errors.WEAK_PASSWORD'
    if (form.password !== form.confirm) errs.confirm = 'errors.PASSWORD_MISMATCH'
    if (!form.agree) errs.agree = 'errors.MUST_AGREE'
    setErrors(errs)
    if (Object.keys(errs).length) return

    setBusy(true)
    setError(null)
    try {
      const data = await signUpWithEmail({
        email: form.email,
        password: form.password,
        full_name: form.full_name.trim(),
        beneficiary_type: form.beneficiary_type,
        id_type: idTypeFor(form.beneficiary_type),
        id_number: form.id_number.trim(),
        nationality: form.beneficiary_type === 'citizen' ? 'السعودية' : form.nationality.trim(),
        phone: form.phone ? normalizePhone(form.phone) : '',
        preferred_lang: lang,
      })
      // With email confirmation enabled there is no session yet
      if (!data.session) setDone(true)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <MailCheck className="mx-auto size-12 text-brand" />
        <h1 className="mt-4 text-2xl font-bold">{t('register.checkEmailTitle')}</h1>
        <p className="mt-2 text-dusk">{t('register.checkEmailBody', { email: form.email })}</p>
        <Link to="/login" className="mt-6 inline-block font-medium text-brand hover:underline">{t('register.backToLogin')}</Link>
      </div>
    )
  }

  return (
    <div className="bg-surface-2 py-10">
      <form onSubmit={submit} className="mx-auto max-w-2xl rounded-xl border border-line border-t-4 border-t-brand bg-white p-6 shadow-card sm:p-8" noValidate>
        <p className="text-sm font-semibold text-peri">{t('register.eyebrow')}</p>
        <h1 className="mt-1 text-2xl font-bold">{t('register.title')}</h1>
        <p className="mt-1 text-sm text-mist">{t('register.subtitle')}</p>

        <h2 className="mt-6 mb-3 border-b border-line pb-2 text-sm font-semibold">{t('register.identitySection')}</h2>
        <IdentityFields form={form} set={set} errors={errors} />

        <h2 className="mt-8 mb-3 border-b border-line pb-2 text-sm font-semibold">{t('register.accountSection')}</h2>
        <div className="space-y-4">
          <Field label={t('login.email')} required error={errors.email} htmlFor="email">
            <Input id="email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} dir="ltr" invalid={!!errors.email} autoComplete="email" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('login.password')} required error={errors.password} hint={t('register.passwordHint')} htmlFor="pw">
              <Input id="pw" type="password" value={form.password} onChange={(e) => set('password', e.target.value)} dir="ltr" invalid={!!errors.password} autoComplete="new-password" />
            </Field>
            <Field label={t('register.confirm')} required error={errors.confirm} htmlFor="pw2">
              <Input id="pw2" type="password" value={form.confirm} onChange={(e) => set('confirm', e.target.value)} dir="ltr" invalid={!!errors.confirm} autoComplete="new-password" />
            </Field>
          </div>
          <Field error={errors.agree}>
            <Checkbox checked={form.agree} onChange={(e) => set('agree', e.target.checked)} label={t('register.agree')} />
          </Field>
        </div>

        {error && <Alert tone="danger" className="mt-5">{error}</Alert>}
        <Button type="submit" size="lg" loading={busy} icon={UserPlus} className="mt-6 w-full">{t('register.submit')}</Button>
        <p className="mt-4 text-center text-sm text-mist">
          {t('register.haveAccount')}{' '}
          <Link to="/login" className="font-medium text-brand hover:underline">{t('nav.login')}</Link>
        </p>
      </form>
    </div>
  )
}
