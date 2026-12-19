import { useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { useLookups } from '../lib/lookups.jsx'
import { useAction } from '../lib/hooks.js'
import { upsertLookup } from '../lib/api.js'
import { Badge, Button, Card, Checkbox, Field, Input, Modal, PageHeader, Select, Tabs } from '../components/ui.jsx'

/** Field definitions per reference table */
const CONFIG = {
  complaint_categories: {
    list: 'categories',
    fields: [['name_ar', 'text'], ['name_en', 'text'], ['sla_days', 'number'], ['default_team_id', 'team'], ['is_active', 'bool']],
    blank: { name_ar: '', name_en: '', sla_days: 10, default_team_id: '', is_active: true },
  },
  service_providers: {
    list: 'providers',
    fields: [['name_ar', 'text'], ['name_en', 'text'], ['sector', 'sector'], ['contact_email', 'email'], ['is_active', 'bool']],
    blank: { name_ar: '', name_en: '', sector: 'telecom', contact_email: '', is_active: true },
  },
  teams: { list: 'teams', fields: [['name_ar', 'text'], ['name_en', 'text'], ['is_active', 'bool']], blank: { name_ar: '', name_en: '', is_active: true } },
  departments: { list: 'departments', fields: [['name_ar', 'text'], ['name_en', 'text'], ['is_active', 'bool']], blank: { name_ar: '', name_en: '', is_active: true } },
}

export default function AdminSettings() {
  const { t } = useI18n()
  const [table, setTable] = useState('complaint_categories')
  return (
    <>
      <PageHeader eyebrow={t('admin.eyebrow')} title={t('admin.settingsTitle')} subtitle={t('admin.settingsSubtitle')} />
      <Card>
        <Tabs className="px-3" value={table} onChange={setTable}
          tabs={Object.keys(CONFIG).map((k) => ({ id: k, label: t(`admin.table_${k}`) }))} />
        <LookupTable key={table} table={table} />
      </Card>
    </>
  )
}

function LookupTable({ table }) {
  const { t, name } = useI18n()
  const lookups = useLookups()
  const cfg = CONFIG[table]
  const rows = lookups[cfg.list]
  const [editing, setEditing] = useState(null)

  const cell = (row, [key, type]) => {
    if (type === 'bool') return row[key]
      ? <Badge className="bg-ok-50 text-ok ring-ok/25">{t('admin.active')}</Badge>
      : <Badge className="bg-surface text-mist ring-line-strong">{t('admin.disabled')}</Badge>
    if (type === 'team') return name(lookups.teamById[row[key]])
    if (type === 'sector') return t(`sector.${row[key]}`)
    return <span className={type === 'number' ? 'ltr-nums' : undefined}>{row[key] ?? '—'}</span>
  }

  return (
    <>
      <div className="flex justify-end border-b border-line p-3">
        <Button size="sm" icon={Plus} onClick={() => setEditing(cfg.blank)}>{t('common.add')}</Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <thead className="bg-surface-2 text-xs text-mist">
            <tr>
              {cfg.fields.map(([k]) => <th key={k} className="px-4 py-2.5 text-start font-medium">{t(`admin.field_${k}`)}</th>)}
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id}>
                {cfg.fields.map((f) => <td key={f[0]} className="px-4 py-3 text-ink">{cell(r, f)}</td>)}
                <td className="px-4 py-3 text-end">
                  <button onClick={() => setEditing(r)} className="rounded p-1.5 text-mist hover:bg-surface hover:text-brand" aria-label={t('common.edit')}>
                    <Pencil className="size-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && <LookupForm table={table} row={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function LookupForm({ table, row, onClose }) {
  const { t, name } = useI18n()
  const { teams, reload } = useLookups()
  const { busy, run } = useAction()
  const cfg = CONFIG[table]
  const [form, setForm] = useState(() => Object.fromEntries([['id', row.id], ...cfg.fields.map(([k]) => [k, row[k] ?? cfg.blank[k]])]))
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const valid = form.name_ar?.trim() && form.name_en?.trim()

  const save = async () => {
    const payload = { ...form }
    if ('sla_days' in payload) payload.sla_days = Number(payload.sla_days)
    if ('default_team_id' in payload) payload.default_team_id = payload.default_team_id || null
    if ('contact_email' in payload) payload.contact_email = payload.contact_email || null
    const res = await run(() => upsertLookup(table, payload), { success: t('common.saved') })
    if (res.ok) { reload(); onClose() }
  }

  return (
    <Modal open onClose={onClose} title={row.id ? t('common.edit') : t('common.add')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button loading={busy} disabled={!valid} onClick={save}>{t('common.save')}</Button></>}>
      <div className="space-y-4">
        {cfg.fields.map(([k, type]) => {
          const label = t(`admin.field_${k}`)
          if (type === 'bool') return <Checkbox key={k} checked={!!form[k]} onChange={(e) => set(k, e.target.checked)} label={label} />
          if (type === 'team') return (
            <Field key={k} label={label}>
              <Select value={form[k] || ''} onChange={(e) => set(k, e.target.value)}>
                <option value="">—</option>
                {teams.map((x) => <option key={x.id} value={x.id}>{name(x)}</option>)}
              </Select>
            </Field>
          )
          if (type === 'sector') return (
            <Field key={k} label={label}>
              <Select value={form[k]} onChange={(e) => set(k, e.target.value)}>
                {['telecom', 'technology', 'space'].map((s) => <option key={s} value={s}>{t(`sector.${s}`)}</option>)}
              </Select>
            </Field>
          )
          return (
            <Field key={k} label={label} required={k.startsWith('name')}>
              <Input type={type === 'number' ? 'number' : type === 'email' ? 'email' : 'text'} min={type === 'number' ? 1 : undefined}
                dir={k === 'name_en' || type !== 'text' ? 'ltr' : undefined} value={form[k] ?? ''} onChange={(e) => set(k, e.target.value)} />
            </Field>
          )
        })}
      </div>
    </Modal>
  )
}
