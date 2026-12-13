import { supabase } from './supabase'

const DEMO_KEY = 'adelphra.demoUser'

export function getDemoUser(): string | null {
  return import.meta.env.DEV ? localStorage.getItem(DEMO_KEY) : null
}

export function setDemoUser(email: string | null) {
  if (!import.meta.env.DEV) return
  if (email) localStorage.setItem(DEMO_KEY, email)
  else localStorage.removeItem(DEMO_KEY)
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const demoUser = getDemoUser()
  if (demoUser) {
    headers.set('X-Demo-User', demoUser)
  } else if (supabase) {
    const { data } = await supabase.auth.getSession()
    if (data.session?.access_token) {
      headers.set('Authorization', `Bearer ${data.session.access_token}`)
    }
  }

  const res = await fetch(`/api${path}`, { ...init, headers })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    throw new Error(err.detail || 'Request failed')
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

export interface MembershipSummary {
  org_id: string
  org_name: string
  role: 'member' | 'pm' | 'admin'
  timezone: string
  member_label: string
  pm_label: string
}

export interface MeResponse {
  id: string
  email: string
  name: string
  avatar_url: string | null
  memberships: MembershipSummary[]
}