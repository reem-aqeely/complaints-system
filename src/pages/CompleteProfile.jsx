import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BadgeCheck, Save } from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { useAuth } from '../lib/auth.jsx'
import { useErrorText } from '../lib/hooks.js'
import { updateOwnProfile } from '../lib/api.js'
import { ROLE_HOME } from '../lib/constants.js'
import { idTypeFor, normalizePhone } from '../lib/validation.js'
import { Alert, Button } from '../components/ui.jsx'
import { IdentityFields, validateIdentity } from '../components/IdentityFields.jsx'

/** Shown after the first phone login (or for any beneficiary with missing data) */
export default function CompleteProfile() {
  const { t } = useI18n()
  const { profile, refreshProfile } = useAuth()
  const errorText = useErrorText()
  const navigate = useNavigate()
  const [form, setForm] = useState({
    full_name: profile?.full_name || '',
    beneficiary_type: profile?.beneficiary_type || '',
    id_number: profile?.id_number || '',
    nationality: profile?.nationality || '',
    phone: profile?.phone || '',
  })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const locked = Boolean(profile?.identity_verified)

  const submit = async (e) => {
    e.preventDefault()
    const errs = validateIdentity(form)
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    setError(null)
    try {
      const patch = {
        nationality: form.beneficiary_type === 'citizen' ? 'السعودية' : form.nationality.trim(),
        phone: form.phone ? normalizePhone(form.phone) : null,
      }
      if (!locked) {
        Object.assign(patch, {
          full_name: form.full_name.trim(),
          beneficiary_type: form.beneficiary_type,
          id_type: idTypeFor(form.beneficiary_type),
          id_number: form.id_number.trim(),
        })
      }
      await updateOwnProfile(profile.id, patch)
      const p = await refreshProfile()
      navigate(ROLE_HOME[p?.role] || '/', { replace: true })
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="bg-surface-2 py-10">
      <form onSubmit={submit} noValidate className="mx-auto max-w-xl rounded-xl border border-line border-t-4 border-t-aqua bg-white p-6 shadow-card sm:p-8">
        <p className="text-sm font-semibold text-peri">{t('completeProfile.eyebrow')}</p>
        <h1 className="mt-1 text-2xl font-bold">{t('completeProfile.title')}</h1>
        <p className="mt-1 mb-6 text-sm text-mist">{t('completeProfile.subtitle')}</p>
        {locked && (
          <Alert tone="ok" icon={BadgeCheck} className="mb-5">{t('completeProfile.verified')}</Alert>
        )}
        <IdentityFields form={form} set={set} errors={errors} lockIdentity={locked} />
        {error && <Alert tone="danger" className="mt-5">{error}</Alert>}
        <Button type="submit" size="lg" loading={busy} icon={Save} className="mt-6 w-full">{t('common.saveContinue')}</Button>
      </form>
    </div>
  )
}
