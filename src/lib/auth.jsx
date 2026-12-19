import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase.js'
import { getProfile } from './api.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined) // undefined = still loading
  const [profile, setProfile] = useState(null)
  const [profileLoading, setProfileLoading] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    // Keep this callback synchronous: Supabase warns against awaiting inside it
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  const userId = session?.user?.id

  const refreshProfile = useCallback(async () => {
    if (!userId) {
      setProfile(null)
      return null
    }
    setProfileLoading(true)
    try {
      const p = await getProfile(userId)
      setProfile(p)
      return p
    } finally {
      setProfileLoading(false)
    }
  }, [userId])

  useEffect(() => {
    refreshProfile()
  }, [refreshProfile])

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      role: profile?.role ?? null,
      loading: session === undefined || (Boolean(userId) && !profile && profileLoading),
      refreshProfile,
      signOut: () => supabase.auth.signOut(),
    }),
    [session, profile, userId, profileLoading, refreshProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}

/** A beneficiary must have a name and a beneficiary type before using the system */
export function isProfileComplete(p) {
  if (!p) return false
  if (p.role !== 'beneficiary') return Boolean(p.full_name)
  return Boolean(p.full_name && p.beneficiary_type && p.id_number)
}
