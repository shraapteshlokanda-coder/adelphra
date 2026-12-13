import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type MeResponse, setDemoUser } from '../lib/api'
import { supabase } from '../lib/supabase'

export function AppShell() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [orgName, setOrgName] = useState('')
  const [inviteLink, setInviteLink] = useState<string | null>(null)

  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => api<MeResponse>('/me'),
    retry: false,
  })

  const createOrg = useMutation({
    mutationFn: (name: string) =>
      api('/orgs', { method: 'POST', body: JSON.stringify({ name }) }),
    onSuccess: () => {
      setOrgName('')
      qc.invalidateQueries({ queryKey: ['me'] })
    },
  })

  const createInvite = useMutation({
    mutationFn: ({ orgId, role }: { orgId: string; role: 'member' | 'pm' }) =>
      api<{ code: string }>(`/orgs/${orgId}/invites`, {
        method: 'POST',
        body: JSON.stringify({ role }),
      }),
    onSuccess: (data) => {
      setInviteLink(`${window.location.origin}/join/${data.code}`)
    },
  })

  async function signOut() {
    setDemoUser(null)
    if (supabase) await supabase.auth.signOut()
    qc.clear()
    navigate('/')
  }

  if (me.isLoading) {
    return <div className="min-h-screen bg-zinc-950 text-zinc-400 p-8">Loading…</div>
  }
  if (me.isError || !me.data) {
    navigate('/')
    return null
  }

  const active = me.data.memberships[0]
  const isPmOrAdmin = active && (active.role === 'pm' || active.role === 'admin')

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="font-semibold tracking-tight">Adelphra</span>
          {active && (
            <span className="text-xs rounded-full bg-zinc-800 px-2.5 py-0.5 text-zinc-300">
              {active.org_name} · {isPmOrAdmin ? active.pm_label : active.member_label}
            </span>
          )}
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-zinc-400">{me.data.email}</span>
          <button onClick={signOut} className="text-zinc-400 hover:text-white cursor-pointer">
            Sign out
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-6">
        {!active ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 space-y-6">
            <div>
              <h1 className="text-xl font-semibold">Invite required</h1>
              <p className="text-sm text-zinc-400 mt-1">
                You aren't in a chapter yet. Ask a PM or Admin for an invite link—or create a new chapter below.
              </p>
            </div>
            <div className="flex gap-2">
              <input
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="New chapter name (e.g. KTP Epsilon)"
                className="flex-1 rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
              />
              <button
                onClick={() => orgName.trim() && createOrg.mutate(orgName.trim())}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 cursor-pointer"
              >
                Create Chapter
              </button>
            </div>
          </div>
        ) : isPmOrAdmin ? (
          <div className="space-y-6">
            <h1 className="text-2xl font-semibold">PM / Admin Dashboard</h1>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-4">
              <h2 className="font-medium">Invite Members</h2>
              <div className="flex gap-3">
                <button
                  onClick={() => createInvite.mutate({ orgId: active.org_id, role: 'member' })}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 cursor-pointer"
                >
                  Generate Brother Invite Link
                </button>
                <button
                  onClick={() => createInvite.mutate({ orgId: active.org_id, role: 'pm' })}
                  className="rounded-lg bg-zinc-800 px-4 py-2 text-sm font-medium hover:bg-zinc-700 cursor-pointer"
                >
                  Generate PM Invite Link
                </button>
              </div>
              {inviteLink && (
                <div className="rounded-lg bg-zinc-950 border border-zinc-800 p-3 text-xs font-mono break-all text-emerald-400">
                  {inviteLink}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <h1 className="text-2xl font-semibold">Brother Home</h1>
            <p className="text-zinc-400 text-sm">
              You're in {active.org_name}. Next we'll add your Tasks, Schedule, Study, and Daily Check-ins here.
            </p>
          </div>
        )}
      </main>
    </div>
  )
}