import { Plus, Trash2 } from 'lucide-react'
import { useI18n } from '../../lib/i18n.jsx'
import { useLookups } from '../../lib/lookups.jsx'
import { Button, Input, Select } from '../ui.jsx'

export function defaultDueDate(days = 14) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Editable list of decision actions: [{assignee_type, department_id, description, due_date}] */
export default function ActionsEditor({ value, onChange, providerId, withDueDate = true }) {
  const { t, name } = useI18n()
  const { departments, providerById } = useLookups()
  const update = (i, patch) => onChange(value.map((a, j) => (j === i ? { ...a, ...patch } : a)))

  return (
    <div className="space-y-2">
      {value.map((a, i) => (
        <div key={i} className="grid gap-2 rounded-md border border-line bg-white p-3 sm:grid-cols-[11rem_1fr_9.5rem_auto] sm:items-center">
          <Select value={a.assignee_type === 'department' ? a.department_id || 'department' : 'provider'}
            onChange={(e) => e.target.value === 'provider'
              ? update(i, { assignee_type: 'provider', department_id: null })
              : update(i, { assignee_type: 'department', department_id: e.target.value === 'department' ? '' : e.target.value })}>
            <option value="provider">{name(providerById[providerId])}</option>
            {departments.filter((d) => d.is_active).map((d) => <option key={d.id} value={d.id}>{name(d)}</option>)}
          </Select>
          <Input value={a.description} placeholder={t('decision.actionDescription')} onChange={(e) => update(i, { description: e.target.value })} />
          {withDueDate ? (
            <Input type="date" value={a.due_date || ''} min={new Date().toISOString().slice(0, 10)} onChange={(e) => update(i, { due_date: e.target.value })} />
          ) : <span />}
          <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))}
            className="justify-self-end rounded p-1.5 text-mist hover:bg-danger-50 hover:text-danger" aria-label={t('common.remove')}>
            <Trash2 className="size-4" />
          </button>
        </div>
      ))}
      <Button type="button" size="sm" variant="ghost" icon={Plus}
        onClick={() => onChange([...value, { assignee_type: 'provider', department_id: null, description: '', due_date: defaultDueDate() }])}>
        {t('decision.addAction')}
      </Button>
    </div>
  )
}
