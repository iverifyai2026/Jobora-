import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, supabase } from './supabase'

export const AUTH_CALLBACK_PATH = '/auth/callback'

export function authCallbackUrl(): string {
  return `${window.location.origin}${AUTH_CALLBACK_PATH}`
}

export function passwordResetUrl(): string {
  return `${window.location.origin}/reset-password`
}

export type AuthResult = { ok: true; needsConfirmation: boolean } | { ok: false; message: string }

type AuthValue = {
  session: Session | null
  user: User | null
  /** False until the stored session has been read, so guards do not redirect early. */
  ready: boolean
  /** null when the provider list could not be read. */
  googleEnabled: boolean | null
  signIn: (email: string, password: string) => Promise<AuthResult>
  signUp: (input: { fullName: string; email: string; password: string }) => Promise<AuthResult>
  signInWithGoogle: () => Promise<AuthResult>
  requestPasswordReset: (email: string) => Promise<AuthResult>
  resendConfirmation: (email: string) => Promise<AuthResult>
  updatePassword: (password: string) => Promise<AuthResult>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

/** Turn a provider message into something a visitor can act on. */
export function describeAuthError(message: string | undefined): string {
  const raw = (message ?? '').trim()
  const lower = raw.toLowerCase()

  if (!raw) return 'Something went wrong. Please try again.'
  if (lower.includes('invalid login credentials')) return 'That email and password do not match an account.'
  if (lower.includes('email not confirmed'))
    return 'Confirm your email first. Open the link we sent you, then sign in.'
  if (lower.includes('already registered') || lower.includes('already been registered'))
    return 'An account with this email already exists. Sign in instead.'
  if (lower.includes('password should be at least') || lower.includes('password is too short'))
    return 'Your password is too short. Use at least 8 characters.'
  if (lower.includes('same password')) return 'Choose a password that is different from your current one.'
  if (lower.includes('unable to validate email') || lower.includes('invalid email'))
    return 'Enter a valid email address.'
  if (lower.includes('is invalid')) return 'That email address is not accepted. Use a real inbox you can open.'
  if (lower.includes('rate limit') || lower.includes('only request this after') || lower.includes('too many'))
    return 'Too many attempts. Wait a minute, then try again.'
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider'))
    return 'Google sign-in is not configured yet. Add a Google client ID and secret in Supabase.'
  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('load failed'))
    return 'Cannot reach the sign-in service. Check your connection and try again.'
  if (lower.includes('user not found')) return 'We could not find an account with this email.'

  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [googleEnabled, setGoogleEnabled] = useState<boolean | null>(null)

  useEffect(() => {
    let active = true

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return
        setSession(data.session)
        setReady(true)
      })
      .catch(() => {
        if (active) setReady(true)
      })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setReady(true)
    })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  // Ask the project which providers are on. This is a public endpoint and lets
  // the Google button explain itself instead of failing after a click.
  useEffect(() => {
    let active = true
    fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_PUBLISHABLE_KEY } })
      .then(async (response): Promise<{ external?: { google?: boolean } } | null> =>
        response.ok ? ((await response.json()) as { external?: { google?: boolean } }) : null,
      )
      .then((body) => {
        if (active && body?.external) setGoogleEnabled(Boolean(body.external.google))
      })
      .catch(() => {
        // Unknown: the button still tries the real flow.
      })
    return () => {
      active = false
    }
  }, [])

  const signIn = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) return { ok: false, message: describeAuthError(error.message) }
    return { ok: true, needsConfirmation: false }
  }, [])

  const signUp = useCallback(
    async ({ fullName, email, password }: { fullName: string; email: string; password: string }): Promise<AuthResult> => {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo: authCallbackUrl(),
        },
      })
      if (error) return { ok: false, message: describeAuthError(error.message) }
      // Supabase returns the user with no identities when the email is already
      // in use; no second account is created, and the visitor is told why.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return { ok: false, message: 'An account with this email already exists. Sign in instead.' }
      }
      // A missing session means the project asks for email confirmation first.
      return { ok: true, needsConfirmation: !data.session }
    },
    [],
  )

  const signInWithGoogle = useCallback(async (): Promise<AuthResult> => {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: authCallbackUrl(),
        queryParams: { prompt: 'select_account' },
      },
    })
    if (error) return { ok: false, message: describeAuthError(error.message) }
    if (!data?.url) return { ok: false, message: 'Google sign-in did not start. Please try again.' }
    // Hand the browser to Google; Supabase returns it to /auth/callback.
    window.location.assign(data.url)
    return { ok: true, needsConfirmation: false }
  }, [])

  const requestPasswordReset = useCallback(async (email: string): Promise<AuthResult> => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: passwordResetUrl(),
    })
    if (error) return { ok: false, message: describeAuthError(error.message) }
    return { ok: true, needsConfirmation: true }
  }, [])

  const resendConfirmation = useCallback(async (email: string): Promise<AuthResult> => {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: authCallbackUrl() },
    })
    if (error) return { ok: false, message: describeAuthError(error.message) }
    return { ok: true, needsConfirmation: true }
  }, [])

  const updatePassword = useCallback(async (password: string): Promise<AuthResult> => {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) return { ok: false, message: describeAuthError(error.message) }
    return { ok: true, needsConfirmation: false }
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut().catch(() => undefined)
  }, [])

  const value = useMemo<AuthValue>(
    () => ({
      session,
      user: session?.user ?? null,
      ready,
      googleEnabled,
      signIn,
      signUp,
      signInWithGoogle,
      requestPasswordReset,
      resendConfirmation,
      updatePassword,
      signOut,
    }),
    [
      session,
      ready,
      googleEnabled,
      signIn,
      signUp,
      signInWithGoogle,
      requestPasswordReset,
      resendConfirmation,
      updatePassword,
      signOut,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}

/** Full name from the account metadata, else the email name, else a neutral label. */
export function displayName(user: User | null): string {
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>
  const full = typeof meta.full_name === 'string' ? meta.full_name.trim() : ''
  if (full) return full
  const providerName = typeof meta.name === 'string' ? meta.name.trim() : ''
  if (providerName) return providerName
  const email = user?.email ?? ''
  return email ? email.split('@')[0] : 'Your account'
}

export function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'J'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}
