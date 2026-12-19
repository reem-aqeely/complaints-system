import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle, Bot, CheckCircle2, Clock3, Equal, FilePlus2, Gavel, Lightbulb, Loader2,
  RefreshCw, ShieldCheck, Sparkles, Split, Star, X,
} from 'lucide-react'
import { toast } from 'sonner'
import { useI18n } from '../../lib/i18n.jsx'
import { useErrorText } from '../../lib/hooks.js'
import { useLookups } from '../../lib/lookups.jsx'
import { callFunction, rpc } from '../../lib/api.js'
import { builtinAnalysis, normalizeContext } from '../../../supabase/functions/_shared/ai-template.js'
import { OUTCOME_TONE } from '../../lib/constants.js'
import { Alert, Badge, Button, StatusBadge, cx } from '../ui.jsx'

/**
 * AI-assisted comparison of the complaint under study with one similar complaint.
 * Facts (score, history, statistics) come from the database; the narrative comes
 * from Gemini, or from the rule-based template when AI is not configured.
 * If the Edge Function itself cannot be reached, the same template runs in the
 * browser, so the researcher always gets an analysis.
 */
const PERMISSION_ERRORS = ['FORBIDDEN', 'NOT_FOUND', 'NOT_SIMILAR', 'UNAUTHORIZED', 'INVALID_INPUT']

function localResult(context, lang) {
  const c = normalizeContext(context)
  return {
    engine: 'builtin', model: null, fallback_reason: 'AI_SERVICE_DOWN', cached: false,
    generated_at: new Date().toISOString(),
    facts: { similarity: c.similarity, current: c.current, similar: c.similar, pattern: c.provider_pattern },
    analysis: builtinAnalysis(c, lang),
  }
}

export default function AiInsightModal({ ctx, item, onClose }) {
  const { t, lang, fmtRelative } = useI18n()
  const { providerById, categoryById } = useLookups()
  const errorText = useErrorText()
  const [state, setState] = useState({ loading: true, data: null, error: null })
  const ref = useRef(null)

  const requestId = useRef(0)
  const load = useCallback(async (refresh = false) => {
    const id = ++requestId.current
    // only the latest request may update the panel (a stale answer is ignored)
    const show = (next) => { if (id === requestId.current) setState(next) }
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const data = await callFunction('ai-similar', { complaint_id: ctx.c.id, similar_id: item.id, lang, refresh })
      show({ loading: false, data, error: null })
      return
    } catch (error) {
      if (PERMISSION_ERRORS.includes(error?.code)) {
        show({ loading: false, data: null, error })
        return
      }
    }
    // The AI service is down: build the same report in the browser
    let context
    try {
      context = await rpc('ai_case_context', { p_cid: ctx.c.id, p_other: item.id })
    } catch {
      // last resort: what the page already knows about both complaints
      const pick = (row) => row && { ar: row.name_ar, en: row.name_en }
      context = {
        current: { ...ctx.c, provider: pick(providerById[ctx.c.provider_id]), category: pick(categoryById[ctx.c.category_id]) },
        similar: {
          ref_no: item.ref_no, title: item.title, status: item.status,
          provider: pick(providerById[item.provider_id]), category: pick(categoryById[item.category_id]),
          decision: item.outcome ? { outcome: item.outcome, decision_text: '' } : null,
        },
        similarity: {
          score: item.score, text_score: item.text_score,
          same_provider: item.same_provider ?? item.provider_id === ctx.c.provider_id,
          same_category: item.same_category ?? item.category_id === ctx.c.category_id,
          days_apart: Math.round(Math.abs(new Date(item.submitted_at) - new Date(ctx.c.submitted_at)) / 86400000),
        },
      }
    }
    show({ loading: false, data: localResult(context, lang), error: null })
  }, [ctx.c, item, lang, providerById, categoryById])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    ref.current?.focus()
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const { data, loading, error } = state

  const addToStudy = () => {
    const a = data.analysis
    const lines = [
      t('ai.draftHeader', { ref: item.ref_no }),
      `• ${a.summary}`,
      `• ${t('ai.previous')}: ${a.previous_handling}`,
      `• ${t('ai.recommendations')}:`,
      ...a.recommendations.map((r) => `   - ${r.title}: ${r.detail}`),
    ]
    ctx.addToStudy(lines.join('\n'))
    toast.success(t('ai.addedToStudy'))
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-ink-950/60 backdrop-blur-[2px]" onClick={onClose} />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('ai.title')}
        className="relative flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl bg-surface-2 shadow-pop outline-none sm:rounded-2xl">
        {/* Header */}
        <header className="ai-header relative shrink-0 overflow-hidden px-5 py-4 text-white sm:px-6">
          <div className="relative flex items-start gap-3">
            <span className="ai-orb grid size-11 shrink-0 place-items-center rounded-full">
              <Sparkles className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-aqua">{t('ai.badge')}</p>
              <h2 className="text-lg leading-snug font-bold text-white">{t('ai.title')}</h2>
              <p className="mt-0.5 text-sm text-white/75 ltr-nums">{t('ai.subtitle', { current: ctx.c.ref_no, similar: item.ref_no })}</p>
            </div>
            {data && (
              <span className="hidden items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium ring-1 ring-white/20 sm:inline-flex">
                {data.engine === 'gemini' ? <Sparkles className="size-3.5 text-aqua" /> : <Bot className="size-3.5 text-peri" />}
                {data.engine === 'gemini' ? t('ai.engineAi') : t('ai.engineBuiltin')}
              </span>
            )}
            <button onClick={onClose} className="rounded p-1 text-white/70 hover:bg-white/10 hover:text-white" aria-label="close">
              <X className="size-5" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {loading && <Analyzing />}
          {!loading && error && (
            <Alert tone="danger" icon={AlertTriangle} action={<Button size="sm" variant="secondary" onClick={() => load()}>{t('ai.regenerate')}</Button>}>
              {errorText(error)}
            </Alert>
          )}
          {!loading && data && <Result data={data} />}
        </div>

        {/* Footer */}
        {!loading && data && (
          <footer className="flex shrink-0 flex-col gap-3 border-t border-line bg-white px-5 py-3 sm:flex-row sm:items-center sm:px-6">
            <div className="flex-1 space-y-1 text-xs text-mist">
              <p className="flex items-start gap-1.5"><ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-ok" />{t('ai.disclaimer')}</p>
              {data.fallback_reason && (
                <p className="flex items-start gap-1.5 text-warn">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  {['AI_NOT_CONFIGURED', 'AI_SERVICE_DOWN'].includes(data.fallback_reason)
                    ? t(`ai.fallback_${data.fallback_reason}`) : t('ai.fallback_generic', { code: data.fallback_reason })}
                </p>
              )}
              <p className="flex items-center gap-1.5">
                <Clock3 className="size-3.5" />
                {t(data.cached ? 'ai.cached' : 'ai.generated', { time: fmtRelative(data.generated_at) })}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => load(true)}>{t('ai.regenerate')}</Button>
              {ctx.canRecommend && (
                <Button size="sm" icon={FilePlus2} onClick={addToStudy} className="bg-grape hover:bg-[#4c14ad]">{t('ai.useInStudy')}</Button>
              )}
            </div>
          </footer>
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------ loading
function Analyzing() {
  const { t } = useI18n()
  const [step, setStep] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setStep((s) => Math.min(s + 1, 3)), 1600)
    return () => clearInterval(id)
  }, [])
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-10 text-center" aria-live="polite">
      <div className="ai-scan relative grid size-24 place-items-center rounded-full">
        <Sparkles className="size-9 text-brand" />
      </div>
      <p className="mt-5 font-semibold text-ink">{t('ai.analyzing')}</p>
      <ol className="mt-5 w-full space-y-2 text-start">
        {[1, 2, 3, 4].map((n, i) => (
          <li key={n} className={cx('flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors',
            i < step ? 'text-ink' : i === step ? 'bg-white text-ink shadow-card' : 'text-mist/70')}>
            {i < step ? <CheckCircle2 className="size-4 text-ok" />
              : i === step ? <Loader2 className="size-4 animate-spin text-brand" />
              : <span className="size-4 rounded-full border border-line-strong" />}
            {t(`ai.step${n}`)}
          </li>
        ))}
      </ol>
    </div>
  )
}

// ------------------------------------------------------------- result
// Two columns: compact facts on the side, the analysis in the main column.
// Every list is capped and the text is set small so the panel stays calm.
const MAX_ITEMS = 3

function Result({ data }) {
  const { t } = useI18n()
  const { analysis: a, facts: f } = data
  return (
    <div className="grid gap-4 lg:grid-cols-[15.5rem_1fr]">
      {/* Facts */}
      <aside className="space-y-3 lg:order-none">
        <SimilarityCard s={f.similarity} />
        <PrecedentCard sim={f.similar} />
        <ProviderCard p={f.pattern} provider={f.current.provider} />
      </aside>

      {/* Analysis */}
      <div className="min-w-0 space-y-3">
        <Panel icon={Sparkles} title={t('ai.summary')} accent>
          <p className="text-[13px] leading-relaxed text-ink">{a.summary}</p>
        </Panel>

        <Panel icon={Lightbulb} title={t('ai.recommendations')}>
          <ol className="space-y-2.5">
            {a.recommendations.slice(0, MAX_ITEMS).map((r, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-brand text-[11px] font-bold text-white ltr-nums">{i + 1}</span>
                <div className="text-[13px] leading-relaxed">
                  <p className="font-semibold text-ink">{r.title}</p>
                  <p className="text-dusk">{r.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </Panel>

        <div className="grid gap-3 md:grid-cols-2">
          <Panel icon={Equal} title={t('ai.similarities')}><Bullets items={a.similarities} dot="bg-brand" /></Panel>
          <Panel icon={Split} title={t('ai.differences')}><Bullets items={a.differences} dot="bg-grape" /></Panel>
        </div>

        <Panel icon={Gavel} title={t('ai.previous')}>
          <p className="text-[13px] leading-relaxed text-ink">{a.previous_handling}</p>
        </Panel>

        <RiskLine risk={a.systemic_risk} />
      </div>
    </div>
  )
}

function Panel({ icon: Icon, title, accent, children }) {
  return (
    <section className={cx('rounded-xl bg-white p-3.5 shadow-card', accent && 'ai-summary')}>
      <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-brand">
        <Icon className="size-3.5" />
        {title}
      </h3>
      {children}
    </section>
  )
}

function Bullets({ items, dot }) {
  return (
    <ul className="space-y-1.5 text-[13px] leading-relaxed text-ink">
      {items.slice(0, MAX_ITEMS).map((x, i) => (
        <li key={i} className="flex gap-2">
          <span className={cx('mt-[7px] size-1.5 shrink-0 rounded-full', dot)} />
          <span>{x}</span>
        </li>
      ))}
    </ul>
  )
}

function SideCard({ title, children }) {
  return (
    <section className="rounded-xl bg-white p-3.5 shadow-card">
      <p className="mb-2 text-xs font-semibold text-mist">{title}</p>
      {children}
    </section>
  )
}

function Row({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <dt className="text-mist">{label}</dt>
      <dd className="font-medium text-ink">{children}</dd>
    </div>
  )
}

// Similarity ring + what it is made of
function SimilarityCard({ s }) {
  const { t } = useI18n()
  const r = 42
  const circ = 2 * Math.PI * r
  return (
    <SideCard title={t('ai.similarity')}>
      <div className="flex items-center gap-3">
        <svg viewBox="0 0 100 100" className="size-16 shrink-0 -rotate-90" role="img" aria-label={`${t('ai.similarity')} ${s.score}%`}>
          <defs>
            <linearGradient id="simGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#00d2ff" />
              <stop offset="100%" stopColor="#0800ff" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r={r} fill="none" stroke="#edeef5" strokeWidth="11" />
          <circle cx="50" cy="50" r={r} fill="none" stroke="url(#simGrad)" strokeWidth="11" strokeLinecap="round"
            strokeDasharray={`${(circ * s.score) / 100} ${circ}`} />
          <text x="50" y="50" textAnchor="middle" dominantBaseline="central" transform="rotate(90 50 50)"
            className="fill-ink text-[25px] font-bold">{s.score}%</text>
        </svg>
        <dl className="flex-1 space-y-1.5">
          <Row label={t('ai.compCategory')}><SameChip same={s.same_category} /></Row>
          <Row label={t('ai.compProvider')}><SameChip same={s.same_provider} /></Row>
          <Row label={t('ai.compTime')}><span className="ltr-nums">{t('ai.days', { days: s.days_apart })}</span></Row>
        </dl>
      </div>
    </SideCard>
  )
}

function SameChip({ same }) {
  const { t } = useI18n()
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[11px] font-medium',
      same ? 'bg-brand-50 text-brand' : 'bg-surface text-dusk')}>
      {same ? <Equal className="size-3" /> : <Split className="size-3" />}
      {same ? t('ai.same') : t('ai.different')}
    </span>
  )
}

// The similar complaint and how it ended
function PrecedentCard({ sim }) {
  const { t, lang } = useI18n()
  return (
    <SideCard title={t('ai.similarLabel')}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-brand ltr-nums">{sim.ref_no}</span>
        <StatusBadge status={sim.status} />
      </div>
      <p className="mt-1 text-xs text-mist">{sim.provider?.[lang]} · {sim.category?.[lang]}</p>
      <dl className="mt-2.5 space-y-1.5 border-t border-line pt-2.5">
        <Row label={t('ai.decision')}>
          {sim.decision
            ? <Badge className={OUTCOME_TONE[sim.decision.outcome]}>{t(`outcome.${sim.decision.outcome}`)}</Badge>
            : <span className="text-mist">{t('ai.noDecision')}</span>}
        </Row>
        <Row label={t('ai.handling')}><span className="ltr-nums">{t('ai.days', { days: sim.days_open })}</span></Row>
        {sim.satisfaction_rating && (
          <Row label={t('ai.rating')}>
            <span className="flex items-center gap-0.5" aria-label={`${sim.satisfaction_rating} / 5`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} className={cx('size-3', n <= sim.satisfaction_rating ? 'fill-warn text-warn' : 'text-line-strong')} />
              ))}
            </span>
          </Row>
        )}
      </dl>
    </SideCard>
  )
}

// Provider figures + monthly trend (single series, direct value labels)
function ProviderCard({ p, provider }) {
  const { t, lang, fmtMonth } = useI18n()
  const months = p.monthly_same_category || []
  const max = Math.max(1, ...months.map((m) => m.count))
  return (
    <SideCard title={t('ai.patterns')}>
      <div className="grid grid-cols-2 gap-1.5">
        <Tile label={t('ai.last90')} value={p.same_category_90} emphasis={p.same_category_90 > p.same_category_prev_90} />
        <Tile label={t('ai.prev90')} value={p.same_category_prev_90} />
        <Tile label={t('ai.upheldRate')} value={p.upheld_rate != null ? `${p.upheld_rate}%` : '—'} />
        <Tile label={t('ai.avgDays')} value={p.avg_days_to_close ?? '—'} />
      </div>
      {months.length > 0 && (
        <figure className="mt-3">
          <figcaption className="text-[11px] text-mist">{t('ai.monthly', { provider: provider?.[lang] })}</figcaption>
          <div className="mt-1.5 flex h-16 items-end gap-1" dir="ltr">
            {months.map((m) => (
              <div key={m.month} className="flex flex-1 flex-col items-center gap-0.5" title={`${fmtMonth(`${m.month}-15`)}: ${m.count}`}>
                <span className="text-[10px] font-semibold text-ink">{m.count}</span>
                <div className="w-full max-w-5 rounded-t bg-brand" style={{ height: `${Math.max(3, (m.count / max) * 34)}px`, opacity: m.count ? 1 : 0.25 }} />
                <span className="text-[9px] text-mist">{fmtMonth(`${m.month}-15`)}</span>
              </div>
            ))}
          </div>
        </figure>
      )}
    </SideCard>
  )
}

function Tile({ label, value, emphasis }) {
  return (
    <div className={cx('rounded-lg px-2 py-1.5', emphasis ? 'bg-grape-50' : 'bg-surface-2')}>
      <p className="text-[10px] leading-tight text-mist">{label}</p>
      <p className={cx('text-base leading-tight font-bold ltr-nums', emphasis ? 'text-grape' : 'text-ink')}>{value}</p>
    </div>
  )
}

const RISK = {
  low: { box: 'border-ok/30 bg-ok-50 text-ok', icon: CheckCircle2 },
  medium: { box: 'border-warn/30 bg-warn-50 text-warn', icon: AlertTriangle },
  high: { box: 'border-danger/30 bg-danger-50 text-danger', icon: AlertTriangle },
}
function RiskLine({ risk }) {
  const { t } = useI18n()
  const R = RISK[risk.level] || RISK.low
  return (
    <p className={cx('flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[13px] leading-relaxed', R.box)}>
      <R.icon className="mt-0.5 size-4 shrink-0" />
      <span><b>{t('ai.risk')}: {t(`ai.risk_${risk.level}`)}.</b> <span className="text-ink">{risk.reason}</span></span>
    </p>
  )
}
