import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type MeResponse, setDemoUser } from '../lib/api'
import { supabase } from '../lib/supabase'
import { AccountabilitySection } from './AccountabilitySection'
import { NotificationBell } from './NotificationBell'
import { ReviewSection } from './ReviewSection'
import { RoutinesSection } from './RoutinesSection'
import { ScheduleSection } from './ScheduleSection'
import { StudySection } from './StudySection'
import { TasksSection } from './TasksSection'

type Tab = 'tasks' | 'daily' | 'schedule' | 'study' | 'accountability' | 'review' | 'chapter'

const MEMBER_TABS: { id: Tab; label: string }[] = [
  { id: 'tasks', label: 'Tasks' },
  { id: 'daily', label: 'Daily' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'study', label: 'Study' },
  { id: 'accountability', label: 'Accountability' },
]

const PM_TABS: { id: Tab; label: string }[] = [
  { id: 'review', label: 'Review' },
  { id: 'chapter', label: 'Chapter' },
]

export function AppShell() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('tab')
    return MEMBER_TABS.some((t) => t.id === fromUrl) ? (fromUrl as Tab) : 'tasks'
  })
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
  const tabs = isPmOrAdmin ? [...MEMBER_TABS, ...PM_TABS] : MEMBER_TABS

  function goToTab(target: string) {
    const match = tabs.find((t) => t.id === target)
    if (match) setTab(match.id)
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-semibold tracking-tight">Adelphra</span>
          {active && (
            <>
              <span className="text-xs rounded-full bg-zinc-800 px-2.5 py-0.5 text-zinc-300">
                {active.org_name} · {isPmOrAdmin ? active.pm_label : active.member_label}
              </span>
              <nav className="flex flex-wrap gap-1 text-sm">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`px-3 py-1 rounded-lg cursor-pointer ${
                      tab === t.id ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </nav>
            </>
          )}
        </div>
        <div className="flex items-center gap-4 text-sm">
          {active && <NotificationBell orgId={active.org_id} onNavigate={goToTab} />}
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
        ) : tab === 'daily' ? (
          <RoutinesSection orgId={active.org_id} isPmOrAdmin={isPmOrAdmin} />
        ) : tab === 'schedule' ? (
          <ScheduleSection orgId={active.org_id} isPmOrAdmin={isPmOrAdmin} />
        ) : tab === 'study' ? (
          <StudySection orgId={active.org_id} />
        ) : tab === 'accountability' ? (
          <AccountabilitySection orgId={active.org_id} isPmOrAdmin={isPmOrAdmin} />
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