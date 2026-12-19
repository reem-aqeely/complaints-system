import { Home, Plane, UserRound } from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { BENEFICIARY_TYPES } from '../lib/constants.js'
import { idTypeFor, isValidIdNumber, normalizePhone } from '../lib/validation.js'
import { Field, Input, cx } from './ui.jsx'

const ICONS = { citizen: Home, resident: UserRound, visitor: Plane }

/** Shared identity section used by registration and profile completion */
export function IdentityFields({ form, set, errors, lockIdentity, showPhone = true }) {
  const { t } = useI18n()
  const idType = idTypeFor(form.beneficiary_type)

  return (
    <div className="space-y-4">
      <Field label={t('profile.fullName')} required error={errors.full_name} htmlFor="full_name">
        <Input id="full_name" value={form.full_name} onChange={(e) => set('full_name', e.target.value)} disabled={lockIdentity}
          invalid={!!errors.full_name} autoComplete="name" />
      </Field>

      <Field label={t('profile.beneficiaryType')} required error={errors.beneficiary_type}>
        <div className="grid grid-cols-3 gap-2">
          {BENEFICIARY_TYPES.map((bt) => {
            const Icon = ICONS[bt]
            const active = form.beneficiary_type === bt
            return (
              <button key={bt} type="button" disabled={lockIdentity}
                onClick={() => { set('beneficiary_type', bt); set('id_type', idTypeFor(bt)) }}
                className={cx(
                  'flex flex-col items-center gap-1.5 rounded-lg border px-2 py-3 text-sm font-medium transition-colors disabled:opacity-60',
                  active ? 'border-brand bg-brand-50 text-brand' : 'border-line-strong text-dusk hover:border-peri',
                )}>
                <Icon className="size-5" />
                {t(`beneficiaryType.${bt}`)}
              </button>
            )
          })}
        </div>
      </Field>

      {form.beneficiary_type && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t(`idType.${idType}`)} required error={errors.id_number} htmlFor="id_number"
            hint={t(`profile.idHint_${idType}`)}>
            <Input id="id_number" value={form.id_number} onChange={(e) => set('id_number', e.target.value.trim())}
              disabled={lockIdentity} invalid={!!errors.id_number} dir="ltr" className="ltr-nums" />
          </Field>
          {form.beneficiary_type !== 'citizen' && (
            <Field label={t('profile.nationality')} required error={errors.nationality} htmlFor="nationality">
              <Input id="nationality" value={form.nationality} onChange={(e) => set('nationality', e.target.value)}
                invalid={!!errors.nationality} />
            </Field>
          )}
        </div>
      )}

      {showPhone && (
        <Field label={t('profile.phone')} error={errors.phone} hint={t('login.phoneHint')} htmlFor="phone">
          <Input id="phone" type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} dir="ltr"
            className="ltr-nums" invalid={!!errors.phone} autoComplete="tel" placeholder="05XXXXXXXX" />
        </Field>
      )}
    </div>
  )
}

/** Returns { field: i18nKey } for the identity section */
export function validateIdentity(form, { requirePhone = false } = {}) {
  const e = {}
  if (String(form.full_name || '').trim().length < 3) e.full_name = 'errors.NAME_REQUIRED'
  if (!form.beneficiary_type) e.beneficiary_type = 'errors.REQUIRED'
  const idType = idTypeFor(form.beneficiary_type)
  if (form.beneficiary_type && !isValidIdNumber(form.id_number, idType)) e.id_number = `errors.INVALID_${idType.toUpperCase()}`
  if (form.beneficiary_type && form.beneficiary_type !== 'citizen' && !String(form.nationality || '').trim()) e.nationality = 'errors.REQUIRED'
  if ((requirePhone || form.phone) && !normalizePhone(form.phone)) e.phone = 'errors.INVALID_PHONE'
  return e
}
