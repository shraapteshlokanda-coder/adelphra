import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type MeResponse, setDemoUser } from '../lib/api'
import { supabase } from '../lib/supabase'
import { ReviewSection } from './ReviewSection'
import { ScheduleSection } from './ScheduleSection'
import { StudySection } from './StudySection'
import { TasksSection } from './TasksSection'

type Tab = 'tasks' | 'schedule' | 'study' | 'review' | 'chapter'

export function AppShell() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>('tasks')
  const [orgName, setOrgName] = useState('')
  const [joinInput, setJoinInput] = useState('')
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

  function handleJoinSubmit() {
    const raw = joinInput.trim()
    if (!raw) return
    const code = raw.includes('/join/') ? raw.split('/join/').pop()! : raw
    navigate(`/join/${code}`)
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
      <header className="border-b border-zinc-800 px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="font-semibold tracking-tight">Adelphra</span>
          {active && (
            <>
              <span className="text-xs rounded-full bg-zinc-800 px-2.5 py-0.5 text-zinc-300">
                {active.org_name} · {isPmOrAdmin ? active.pm_label : active.member_label}
              </span>
              <nav className="flex gap-1 text-sm">
                <button
                  onClick={() => setTab('tasks')}
                  className={`px-3 py-1 rounded-lg cursor-pointer ${
                    tab === 'tasks' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Tasks
                </button>
                <button
                  onClick={() => setTab('schedule')}
                  className={`px-3 py-1 rounded-lg cursor-pointer ${
                    tab === 'schedule' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Schedule
                </button>
                <button
                  onClick={() => setTab('study')}
                  className={`px-3 py-1 rounded-lg cursor-pointer ${
                    tab === 'study' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Study
                </button>
                {isPmOrAdmin && (
                  <>
                    <button
                      onClick={() => setTab('review')}
                      className={`px-3 py-1 rounded-lg cursor-pointer ${
                        tab === 'review' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Review
                    </button>
                    <button
                      onClick={() => setTab('chapter')}
                      className={`px-3 py-1 rounded-lg cursor-pointer ${
                        tab === 'chapter' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Chapter
                    </button>
                  </>
                )}
              </nav>
            </>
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
                Paste an invite link or code from a PM/Admin to join your chapter.
              </p>
            </div>
            <div className="flex gap-2">
              <input
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value)}
                placeholder="Paste invite link or code…"
                className="flex-1 rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
              />
              <button
                onClick={handleJoinSubmit}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 cursor-pointer"
              >
                Join
              </button>
            </div>
            <div className="border-t border-zinc-800 pt-5 space-y-3">
              <p className="text-xs text-zinc-500">Starting a new chapter as Admin?</p>
              <div className="flex gap-2">
                <input
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="New chapter name (e.g. KTP Epsilon)"
                  className="flex-1 rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
                />
                <button
                  onClick={() => orgName.trim() && createOrg.mutate(orgName.trim())}
                  className="rounded-lg bg-zinc-800 px-4 py-2 text-sm font-medium hover:bg-zinc-700 cursor-pointer"
                >
                  Create Chapter
                </button>
              </div>
            </div>
          </div>
        ) : tab === 'tasks' ? (
          <TasksSection orgId={active.org_id} isPmOrAdmin={isPmOrAdmin} />
        ) : tab === 'schedule' ? (
          <ScheduleSection orgId={active.org_id} isPmOrAdmin={isPmOrAdmin} />
        ) : tab === 'study' ? (
          <StudySection orgId={active.org_id} />
        ) : tab === 'review' && isPmOrAdmin ? (
          <ReviewSection orgId={active.org_id} />
        ) : (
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
        )}
      </main>
    </div>
  )
}