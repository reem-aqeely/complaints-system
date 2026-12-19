import { useEffect, useId, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, FileText, Inbox, Loader2, Paperclip, PauseCircle, Upload, X } from 'lucide-react'
import { useI18n } from '../lib/i18n.jsx'
import { MAX_FILES, MAX_FILE_MB, PRIORITY_TONE, STATUS_TONE } from '../lib/constants.js'
import { slaInfo, validateFile } from '../lib/validation.js'

export function cx(...parts) {
  return parts.filter(Boolean).join(' ')
}

// ------------------------------------------------------------- buttons
const BTN = {
  primary: 'bg-brand text-white hover:bg-brand-700 shadow-sm',
  dark: 'bg-ink text-white hover:bg-ink-800',
  secondary: 'bg-white text-ink ring-1 ring-inset ring-line-strong hover:bg-surface',
  ghost: 'text-ink hover:bg-surface',
  danger: 'bg-danger text-white hover:bg-[#a00000]',
  'danger-soft': 'bg-danger-50 text-danger hover:bg-[#fadada]',
  success: 'bg-ok text-white hover:bg-[#0b7550]',
}
const BTN_SIZE = { sm: 'h-8 px-3 text-sm gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-12 px-6 text-base gap-2' }

export function Button({ variant = 'primary', size = 'md', loading, icon: Icon, className, children, disabled, ...props }) {
  return (
    <button
      className={cx(
        'inline-flex items-center justify-center rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        BTN[variant], BTN_SIZE[size], className,
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : Icon ? <Icon className="size-4 shrink-0" /> : null}
      {children}
    </button>
  )
}

// -------------------------------------------------------------- fields
export function Field({ label, hint, error, required, children, className, htmlFor }) {
  const { t } = useI18n()
  return (
    <div className={cx('space-y-1.5', className)}>
      {label && (
        <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">
          {label}
          {required && <span className="ms-0.5 text-danger" aria-hidden>*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="flex items-center gap-1 text-xs text-danger" role="alert">
          <AlertTriangle className="size-3.5 shrink-0" />
          {t(error)}
        </p>
      ) : hint ? (
        <p className="text-xs text-mist">{hint}</p>
      ) : null}
    </div>
  )
}

const INPUT =
  'block w-full rounded-md border-0 bg-white px-3 text-sm text-ink ring-1 ring-inset ring-line-strong placeholder:text-mist/70 focus:ring-2 focus:ring-brand focus:outline-none disabled:bg-surface disabled:text-mist aria-[invalid=true]:ring-danger'

export function Input({ className, invalid, ...props }) {
  return <input className={cx(INPUT, 'h-10', className)} aria-invalid={invalid || undefined} {...props} />
}

export function Textarea({ className, invalid, rows = 4, ...props }) {
  return <textarea rows={rows} className={cx(INPUT, 'py-2 leading-relaxed', className)} aria-invalid={invalid || undefined} {...props} />
}

export function Select({ className, invalid, children, ...props }) {
  return (
    <select className={cx(INPUT, 'h-10 pe-8', className)} aria-invalid={invalid || undefined} {...props}>
      {children}
    </select>
  )
}

export function Checkbox({ label, className, ...props }) {
  const id = useId()
  return (
    <label htmlFor={id} className={cx('flex cursor-pointer items-start gap-2.5 text-sm text-dusk', className)}>
      <input id={id} type="checkbox" className="mt-0.5 size-4 rounded border-line-strong accent-brand" {...props} />
      <span>{label}</span>
    </label>
  )
}

// --------------------------------------------------------------- cards
const ACCENT = {
  brand: 'border-t-brand', aqua: 'border-t-aqua', grape: 'border-t-grape',
  peri: 'border-t-peri', ink: 'border-t-ink', warn: 'border-t-warn', ok: 'border-t-ok', danger: 'border-t-danger',
}

export function Card({ accent, className, children, ...props }) {
  return (
    <section
      className={cx('rounded-lg border border-line bg-white shadow-card', accent && cx('border-t-4', ACCENT[accent]), className)}
      {...props}
    >
      {children}
    </section>
  )
}

export function CardHeader({ title, eyebrow, actions, icon: Icon, className }) {
  return (
    <header className={cx('flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4', className)}>
      <div className="flex items-start gap-3">
        {Icon && (
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-brand">
            <Icon className="size-4.5" />
          </span>
        )}
        <div>
          {eyebrow && <p className="text-xs font-semibold text-peri">{eyebrow}</p>}
          <h2 className="text-base font-semibold text-ink">{title}</h2>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

/** Page title with the deck's eyebrow + rule motif */
export function PageHeader({ eyebrow, title, subtitle, actions }) {
  return (
    <div className="mb-6">
      {eyebrow && (
        <div className="mb-3 border-b-2 border-[#c9cdf5] pb-2 text-sm font-semibold text-peri">{eyebrow}</div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink sm:text-[1.7rem]">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-mist">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  )
}

// -------------------------------------------------------------- badges
export function Badge({ className, children }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset', className)}>
      {children}
    </span>
  )
}

export function StatusBadge({ status }) {
  const { t } = useI18n()
  return <Badge className={STATUS_TONE[status]}>{t(`status.${status}`)}</Badge>
}

export function PriorityBadge({ priority }) {
  const { t } = useI18n()
  if (!priority || priority === 'normal') return null
  return <Badge className={PRIORITY_TONE[priority]}>{t(`priority.${priority}`)}</Badge>
}

export function SlaBadge({ dueAt, status, className }) {
  const { t } = useI18n()
  const s = slaInfo(dueAt, status)
  if (s.state === 'none' || s.state === 'done') return null
  const map = {
    ok: ['bg-surface text-dusk ring-line-strong', Clock, t('sla.remaining', { days: s.days })],
    soon: ['bg-warn-50 text-warn ring-warn/30', Clock, t('sla.remaining', { days: s.days })],
    overdue: ['bg-danger-50 text-danger ring-danger/25', AlertTriangle, t('sla.overdue', { days: s.days })],
    paused: ['bg-surface text-mist ring-line-strong', PauseCircle, t('sla.paused')],
  }
  const [tone, Icon, label] = map[s.state]
  return (
    <Badge className={cx(tone, className)}>
      <Icon className="size-3" />
      {label}
    </Badge>
  )
}

// ------------------------------------------------------------- loading
export function Spinner({ className }) {
  return <Loader2 className={cx('size-5 animate-spin text-brand', className)} />
}

export function PageLoader() {
  return (
    <div className="grid min-h-[40vh] place-items-center">
      <Spinner className="size-7" />
    </div>
  )
}

export function EmptyState({ icon: Icon = Inbox, title, body, action, className }) {
  return (
    <div className={cx('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      <span className="mb-3 grid size-12 place-items-center rounded-full bg-surface text-peri">
        <Icon className="size-6" />
      </span>
      <p className="font-semibold text-ink">{title}</p>
      {body && <p className="mt-1 max-w-md text-sm text-mist">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Alert({ tone = 'info', title, children, icon: Icon, className, action }) {
  const tones = {
    info: 'bg-brand-50 text-ink border-brand/20',
    warn: 'bg-warn-50 text-[#6b4f00] border-warn/30',
    danger: 'bg-danger-50 text-danger border-danger/25',
    ok: 'bg-ok-50 text-[#0a5c40] border-ok/25',
  }
  const DefaultIcon = { info: FileText, warn: AlertTriangle, danger: AlertTriangle, ok: CheckCircle2 }[tone]
  const I = Icon || DefaultIcon
  return (
    <div className={cx('flex gap-3 rounded-md border px-4 py-3 text-sm', tones[tone], className)} role={tone === 'danger' ? 'alert' : undefined}>
      <I className="mt-0.5 size-4.5 shrink-0" />
      <div className="flex-1 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="leading-relaxed">{children}</div>}
      </div>
      {action}
    </div>
  )
}

// --------------------------------------------------------------- modal
export function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose?.()
    document.addEventListener('keydown', onKey)
    ref.current?.querySelector('input, textarea, select, button')?.focus()
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  const widths = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl' }
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-ink-950/50" onClick={onClose} />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className={cx('relative flex max-h-[92vh] w-full flex-col rounded-t-xl bg-white shadow-pop sm:rounded-xl', widths[size])}>
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <button onClick={onClose} className="rounded p-1 text-mist hover:bg-surface hover:text-ink" aria-label="close">
            <X className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-surface-2 px-5 py-3">{footer}</div>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- tabs
export function Tabs({ tabs, value, onChange, className }) {
  return (
    <div className={cx('-mb-px flex gap-1 overflow-x-auto border-b border-line', className)} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={value === tab.id}
          onClick={() => onChange(tab.id)}
          className={cx(
            'flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors',
            value === tab.id ? 'border-brand text-brand' : 'border-transparent text-mist hover:text-ink',
          )}
        >
          {tab.icon && <tab.icon className="size-4" />}
          {tab.label}
          {tab.count > 0 && (
            <span className={cx('rounded-full px-1.5 text-[11px] leading-5', tab.alert ? 'bg-danger text-white' : 'bg-surface text-dusk')}>
              {tab.count}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}

// --------------------------------------------------------------- stats
export function Stat({ label, value, hint, icon: Icon, tone = 'brand' }) {
  const tones = {
    brand: 'border-t-brand text-brand', aqua: 'border-t-aqua text-aqua-700', grape: 'border-t-grape text-grape',
    peri: 'border-t-peri text-peri', danger: 'border-t-danger text-danger', ok: 'border-t-ok text-ok', ink: 'border-t-ink text-ink',
  }
  return (
    <div className={cx('rounded-lg border border-line border-t-4 bg-white p-4 shadow-card', tones[tone].split(' ')[0])}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-mist">{label}</p>
        {Icon && <Icon className={cx('size-4.5', tones[tone].split(' ')[1])} />}
      </div>
      <p className="mt-2 text-3xl font-bold text-ink ltr-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-mist">{hint}</p>}
    </div>
  )
}

/** Definition list row used in detail pages */
export function InfoRow({ label, children }) {
  return (
    <div className="grid gap-1 py-2.5 sm:grid-cols-[11rem_1fr] sm:gap-4">
      <dt className="text-sm text-mist">{label}</dt>
      <dd className="text-sm text-ink">{children || '—'}</dd>
    </div>
  )
}

// ---------------------------------------------------------- file picker
export function FilePicker({ files, onChange, max = MAX_FILES }) {
  const { t } = useI18n()
  const inputRef = useRef(null)
  const [error, setError] = useState(null)
  const [drag, setDrag] = useState(false)

  const add = (list) => {
    setError(null)
    const next = [...files]
    for (const f of list) {
      const err = validateFile(f)
      if (err) {
        setError(t(err, { name: f.name, max: MAX_FILE_MB }))
        continue
      }
      if (next.length >= max) {
        setError(t('errors.FILE_COUNT', { max }))
        break
      }
      next.push(f)
    }
    onChange(next)
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files) }}
        className={cx(
          'flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-7 text-center transition-colors',
          drag ? 'border-brand bg-brand-50' : 'border-line-strong bg-surface-2 hover:border-peri',
        )}
      >
        <Upload className="size-6 text-peri" />
        <span className="text-sm font-medium text-ink">{t('files.drop')}</span>
        <span className="text-xs text-mist">{t('files.limits', { max, size: MAX_FILE_MB })}</span>
      </button>
      <input ref={inputRef} type="file" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = '' }}
        accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.txt" />
      {error && <p className="mt-2 text-xs text-danger" role="alert">{error}</p>}
      {files.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-md border border-line bg-white">
          {files.map((f, i) => (
            <li key={i} className="flex items-center gap-3 px-3 py-2 text-sm">
              <Paperclip className="size-4 shrink-0 text-peri" />
              <span className="flex-1 truncate text-ink">{f.name}</span>
              <span className="text-xs text-mist ltr-nums">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
              <button type="button" onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="rounded p-1 text-mist hover:bg-danger-50 hover:text-danger" aria-label={t('common.remove')}>
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
