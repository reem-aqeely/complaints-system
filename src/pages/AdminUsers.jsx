import { useMemo, useState } from 'react'
import { BadgeCheck, Pencil, Search, UserPlus } from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { useLookups } from '../lib/lookups.jsx'
import { useAction, useLoad } from '../lib/hooks.js'
import { callFunction, listProfiles, rpc } from '../lib/api.js'
import { ROLES, STAFF_ROLES } from '../lib/constants.js'
import { isStrongPassword, isValidEmail } from '../lib/validation.js'
import { Badge, Button, Card, Checkbox, Field, Input, Modal, PageHeader, PageLoader, Select } from '../components/ui.jsx'

export default function AdminUsers() {
  const { t, name, fmtDate } = useI18n()
  const { teamById, providerById, departmentById, reload: reloadLookups } = useLookups()
  const { data, loading, reload } = useLoad(listProfiles, [])
  const [role, setRole] = useState('')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(null)
  const [creating, setCreating] = useState(false)

  const rows = useMemo(() => (data || []).filter((p) =>
    (!role || p.role === role) &&
    (!search || `${p.full_name} ${p.email} ${p.phone} ${p.id_number}`.toLowerCase().includes(search.toLowerCase()))), [data, role, search])

  const org = (p) => p.team_id ? name(teamById[p.team_id]) : p.provider_id ? name(providerById[p.provider_id]) : p.department_id ? name(departmentById[p.department_id]) : '—'
  const done = () => { reload(); reloadLookups() }

  return (
    <>
      <PageHeader eyebrow={t('admin.eyebrow')} title={t('admin.usersTitle')} subtitle={t('admin.usersSubtitle')}
        actions={<Button icon={UserPlus} onClick={() => setCreating(true)}>{t('admin.createStaff')}</Button>} />
      <Card>
        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-[1fr_14rem]">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-mist" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('admin.searchUsers')} className="ps-9" />
          </div>
          <Select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">{t('admin.allRoles')}</option>
            {ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}
          </Select>
        </div>
        {loading ? <PageLoader /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] text-sm">
              <thead className="bg-surface-2 text-xs text-mist">
                <tr>
                  {['name', 'role', 'org', 'contact', 'method', 'status', 'created', ''].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-start font-medium">{h && t(`admin.col_${h}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium text-ink">
                      <span className="inline-flex items-center gap-1.5">{p.full_name || '—'}{p.identity_verified && <BadgeCheck className="size-4 text-ok" />}</span>
                    </td>
                    <td className="px-4 py-3"><Badge className="bg-brand-50 text-brand ring-brand/20">{t(`role.${p.role}`)}</Badge></td>
                    <td className="px-4 py-3 text-dusk">{org(p)}</td>
                    <td className="px-4 py-3 text-xs text-mist" dir="ltr">{p.email || p.phone || '—'}</td>
                    <td className="px-4 py-3 text-dusk">{t(`authMethod.${p.auth_method}`)}</td>
                    <td className="px-4 py-3">
                      {p.is_active
                        ? <Badge className="bg-ok-50 text-ok ring-ok/25">{t('admin.active')}</Badge>
                        : <Badge className="bg-danger-50 text-danger ring-danger/25">{t('admin.disabled')}</Badge>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-mist">{fmtDate(p.created_at)}</td>
                    <td className="px-4 py-3 text-end">
                      <button onClick={() => setEditing(p)} className="rounded p-1.5 text-mist hover:bg-surface hover:text-brand" aria-label={t('common.edit')}>
                        <Pencil className="size-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editing && <EditUser user={editing} onClose={() => setEditing(null)} onDone={done} />}
      {creating && <CreateStaff onClose={() => setCreating(false)} onDone={done} />}
    </>
  )
}

function OrgFields({ form, set }) {
  const { t, name } = useI18n()
  const { teams, providers, departments } = useLookups()
  if (form.role === 'researcher') return (
    <Field label={t('screen.team')} required>
      <Select value={form.team_id || ''} onChange={(e) => set('team_id', e.target.value)}>
        <option value="">{t('common.choose')}</option>
        {teams.map((x) => <option key={x.id} value={x.id}>{name(x)}</option>)}
      </Select>
    </Field>
  )
  if (form.role === 'provider') return (
    <Field label={t('complaint.provider')} required>
      <Select value={form.provider_id || ''} onChange={(e) => set('provider_id', e.target.value)}>
        <option value="">{t('common.choose')}</option>
        {providers.map((x) => <option key={x.id} value={x.id}>{name(x)}</option>)}
      </Select>
    </Field>
  )
  if (form.role === 'department') return (
    <Field label={t('requests.department')} required>
      <Select value={form.department_id || ''} onChange={(e) => set('department_id', e.target.value)}>
        <option value="">{t('common.choose')}</option>
        {departments.map((x) => <option key={x.id} value={x.id}>{name(x)}</option>)}
      </Select>
    </Field>
  )
  return null
}

const orgMissing = (f) => (f.role === 'researcher' && !f.team_id) || (f.role === 'provider' && !f.provider_id) || (f.role === 'department' && !f.department_id)

function EditUser({ user, onClose, onDone }) {
  const { t } = useI18n()
  const { busy, run } = useAction()
  const [form, setForm] = useState({
    role: user.role, full_name: user.full_name || '', team_id: user.team_id, provider_id: user.provider_id,
    department_id: user.department_id, is_active: user.is_active,
  })
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const save = async () => {
    const res = await run(() => rpc('admin_update_user', { p_uid: user.id, p: form }), { success: t('common.saved') })
    if (res.ok) { onDone(); onClose() }
  }
  return (
    <Modal open onClose={onClose} title={t('admin.editUser')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button loading={busy} disabled={orgMissing(form)} onClick={save}>{t('common.save')}</Button></>}>
      <div className="space-y-4">
        <Field label={t('profile.fullName')}><Input value={form.full_name} onChange={(e) => set('full_name', e.target.value)} /></Field>
        <Field label={t('profile.role')}>
          <Select value={form.role} onChange={(e) => set('role', e.target.value)}>
            {ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}
          </Select>
        </Field>
        <OrgFields form={form} set={set} />
        <Checkbox checked={form.is_active} onChange={(e) => set('is_active', e.target.checked)} label={t('admin.activeAccount')} />
      </div>
    </Modal>
  )
}

function CreateStaff({ onClose, onDone }) {
  const { t } = useI18n()
  const { busy, run } = useAction()
  const [form, setForm] = useState({ full_name: '', email: '', password: '', role: 'researcher', team_id: '', provider_id: '', department_id: '' })
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const valid = form.full_name.trim().length >= 3 && isValidEmail(form.email) && isStrongPassword(form.password) && !orgMissing(form)
  const save = async () => {
    const res = await run(() => callFunction('admin-users', form), { success: t('admin.created') })
    if (res.ok) { onDone(); onClose() }
  }
  return (
    <Modal open onClose={onClose} title={t('admin.createStaff')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button loading={busy} disabled={!valid} onClick={save}>{t('common.create')}</Button></>}>
      <div className="space-y-4">
        <Field label={t('profile.fullName')} required><Input value={form.full_name} onChange={(e) => set('full_name', e.target.value)} /></Field>
        <Field label={t('login.email')} required><Input type="email" dir="ltr" value={form.email} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label={t('login.password')} required hint={t('register.passwordHint')}><Input type="password" dir="ltr" value={form.password} onChange={(e) => set('password', e.target.value)} /></Field>
        <Field label={t('profile.role')} required>
          <Select value={form.role} onChange={(e) => set('role', e.target.value)}>
            {STAFF_ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}
          </Select>
        </Field>
        <OrgFields form={form} set={set} />
      </div>
    </Modal>
  )
}
