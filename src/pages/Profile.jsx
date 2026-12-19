import { useState } from 'react'
import { BadgeCheck, Save } from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { useAuth } from '../lib/auth.jsx'
import { useLookups } from '../lib/lookups.jsx'
import { useAction } from '../lib/hooks.js'
import { updateOwnProfile } from '../lib/api.js'
import { normalizePhone } from '../lib/validation.js'
import { Badge, Button, Card, CardHeader, Field, InfoRow, Input, PageHeader, Select } from '../components/ui.jsx'

export default function Profile() {
  const { t, name, setLang, fmtDate } = useI18n()
  const { profile, refreshProfile, user } = useAuth()
  const { teamById, providerById, departmentById } = useLookups()
  const { busy, run } = useAction()
  const [phone, setPhone] = useState(profile.phone || '')
  const [lang, setLangPref] = useState(profile.preferred_lang || 'ar')
  const [error, setError] = useState(null)

  const save = async () => {
    setError(null)
    if (phone && !normalizePhone(phone)) return setError('errors.INVALID_PHONE')
    const res = await run(() => updateOwnProfile(profile.id, { phone: phone ? normalizePhone(phone) : null, preferred_lang: lang }),
      { success: t('profile.saved') })
    if (res.ok) {
      setLang(lang)
      refreshProfile()
    }
  }

  const org = profile.team_id ? name(teamById[profile.team_id])
    : profile.provider_id ? name(providerById[profile.provider_id])
      : profile.department_id ? name(departmentById[profile.department_id]) : null

  return (
    <>
      <PageHeader eyebrow={t('profile.eyebrow')} title={t('nav.profile')} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card accent="brand">
          <CardHeader title={t('profile.identity')} actions={profile.identity_verified && (
            <Badge className="bg-ok-50 text-ok ring-ok/25"><BadgeCheck className="size-3.5" />{t('profile.verified')}</Badge>
          )} />
          <dl className="divide-y divide-line px-5 py-1">
            <InfoRow label={t('profile.fullName')}>{profile.full_name}</InfoRow>
            <InfoRow label={t('profile.role')}>{t(`role.${profile.role}`)}</InfoRow>
            {org && <InfoRow label={t('profile.organisation')}>{org}</InfoRow>}
            {profile.beneficiary_type && <InfoRow label={t('profile.beneficiaryType')}>{t(`beneficiaryType.${profile.beneficiary_type}`)}</InfoRow>}
            {profile.id_type && <InfoRow label={t(`idType.${profile.id_type}`)}><span className="ltr-nums">{profile.id_number}</span></InfoRow>}
            {profile.nationality && <InfoRow label={t('profile.nationality')}>{profile.nationality}</InfoRow>}
            <InfoRow label={t('login.email')}><span dir="ltr">{profile.email || '—'}</span></InfoRow>
            <InfoRow label={t('profile.authMethod')}>{t(`authMethod.${profile.auth_method}`)}</InfoRow>
            <InfoRow label={t('profile.memberSince')}>{fmtDate(user?.created_at)}</InfoRow>
          </dl>
        </Card>
        <Card>
          <CardHeader title={t('profile.preferences')} />
          <div className="space-y-4 p-5">
            <Field label={t('profile.phone')} hint={t('login.phoneHint')} error={error}>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" className="ltr-nums" />
            </Field>
            <Field label={t('profile.language')}>
              <Select value={lang} onChange={(e) => setLangPref(e.target.value)}>
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </Select>
            </Field>
            <Button icon={Save} loading={busy} onClick={save}>{t('common.save')}</Button>
          </div>
        </Card>
      </div>
    </>
  )
}
