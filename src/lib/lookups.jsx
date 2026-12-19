import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { fetchLookups } from './api.js'
import { useAuth } from './auth.jsx'

const LookupsContext = createContext(null)
const empty = { teams: [], departments: [], providers: [], categories: [], staff: [] }

/** Reference data (teams, departments, providers, categories, staff names), cached per session */
export function LookupsProvider({ children }) {
  const { user } = useAuth()
  const [data, setData] = useState(empty)
  const [loaded, setLoaded] = useState(false)

  const reload = useCallback(async () => {
    try {
      setData(await fetchLookups())
    } finally {
      setLoaded(true)
    }
  }, [])

  useEffect(() => {
    reload()
  }, [reload, user?.id])

  const value = useMemo(() => {
    const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]))
    return {
      ...data,
      loaded,
      reload,
      teamById: byId(data.teams),
      departmentById: byId(data.departments),
      providerById: byId(data.providers),
      categoryById: byId(data.categories),
      staffById: byId(data.staff),
    }
  }, [data, loaded, reload])

  return <LookupsContext.Provider value={value}>{children}</LookupsContext.Provider>
}

export function useLookups() {
  return useContext(LookupsContext)
}
