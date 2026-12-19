import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useI18n } from './i18n.jsx'

/** Translate an AppError (or any error) into a user-facing message */
export function useErrorText() {
  const { t, has } = useI18n()
  return useCallback(
    (err) => {
      const code = err?.code || err?.message
      if (code && has(`errors.${code}`)) return t(`errors.${code}`, { detail: err?.detail ?? '' })
      return t('errors.UNKNOWN')
    },
    [t, has],
  )
}

/** Load data on mount / when deps change; exposes reload() */
export function useLoad(loader, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null })
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const data = await loaderRef.current()
      setState({ data, loading: false, error: null })
      return data
    } catch (error) {
      setState({ data: null, loading: false, error })
      return null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  useEffect(() => {
    reload()
  }, [reload])

  return { ...state, reload }
}

/** Wrap a mutation: shows a spinner flag, a success toast and translated errors */
export function useAction() {
  const errorText = useErrorText()
  const [busy, setBusy] = useState(false)
  const run = useCallback(
    async (fn, { success, onError } = {}) => {
      setBusy(true)
      try {
        const result = await fn()
        if (success) toast.success(success)
        return { ok: true, result }
      } catch (err) {
        const msg = errorText(err)
        if (onError) onError(msg, err)
        else toast.error(msg)
        return { ok: false, error: err }
      } finally {
        setBusy(false)
      }
    },
    [errorText],
  )
  return { busy, run }
}
