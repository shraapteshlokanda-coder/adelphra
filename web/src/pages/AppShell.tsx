import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BookOpen,
  Calendar,
  Check,
  CheckSquare,
  ClipboardCheck,
  Copy,
  Flame,
  Loader2,
  LogOut,
  Shield,
  Users,
} from 'lucide-react'
import type { ComponentType } from 'react'
import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { PageFade } from '../components/Motion'
import { ThemeToggle } from '../components/ThemeToggle'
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

interface TabDef {
  id: Tab
  label: string
  icon: ComponentType<{ className?: string }>
}

const MEMBER_TABS: TabDef[] = [
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'daily', label: 'Daily', icon: Flame },
  { id: 'schedule', label: 'Schedule', icon: Calendar },
  { id: 'study', label: 'Study', icon: BookOpen },
  { id: 'accountability', label: 'Accountability', icon: Shield },
]

const PM_TABS: TabDef[] = [
  { id: 'review', label: 'Review', icon: ClipboardCheck },
  { id: 'chapter', label: 'Chapter', icon: Users },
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
  const [copied, setCopied] = useState(false)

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
      setCopied(false)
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

  async function copyInvite() {
    if (!inviteLink) return
    await navigator.clipboard.writeText(inviteLink)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (me.isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
        <span className="text-sm">Loading workspace…</span>
      </div>
    )
  }
  if (me.isError || !me.data) {
    return <Navigate to="/" replace />
  }

  const active = me.data.memberships[0]
  const isPmOrAdmin = active && (active.role === 'pm' || active.role === 'admin')
  const tabs = isPmOrAdmin ? [...MEMBER_TABS, ...PM_TABS] : MEMBER_TABS

  function goToTab(target: string) {
    const match = tabs.find((t) => t.id === target)
    if (match) setTab(match.id)
  }

  return (
    <div className="min-h-screen">
      <header className="glass-header">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/icons/icon-192.png"
              alt="Adelphra"
              className="h-8 w-8 rounded-xl ring-1 ring-slate-200 dark:ring-white/15"
            />
            <span className="font-display font-bold tracking-tight text-base">Adelphra</span>
            {active && (
              <span className="hidden sm:inline-flex items-center rounded-full border border-slate-200 bg-slate-100/80 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                {active.org_name} · {isPmOrAdmin ? active.pm_label : active.member_label}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-sm">
            {active && <NotificationBell orgId={active.org_id} onNavigate={goToTab} />}
            <ThemeToggle />
            <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 px-1.5">
              {me.data.email}
            </span>
            <button
              onClick={signOut}
              title="Sign out"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>

        {active && (
          <div className="max-w-5xl mx-auto px-4 sm:px-6 pb-3 overflow-x-auto">
            <nav className="inline-flex items-center gap-1 rounded-2xl border border-slate-200/80 bg-slate-100/70 p-1 dark:border-white/10 dark:bg-white/[0.04]">
              {tabs.map((t) => {
                const Icon = t.icon
                const isActive = tab === t.id
                return (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`relative inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="activeTabPill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-white shadow-sm ring-1 ring-slate-200/80 dark:bg-white/10 dark:ring-white/15"
                      />
                    )}
                    <Icon className="relative z-10 h-3.5 w-3.5" />
                    <span className="relative z-10">{t.label}</span>
                  </button>
                )
              })}
            </nav>
          </div>
        )}
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-7">
        {!active ? (
          <PageFade>
            <div className="glass-card p-8 space-y-6 max-w-xl mx-auto">
              <div>
                <h1 className="text-xl font-bold tracking-tight">Invite required</h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Paste an invite link or code from a PM/Admin to join your chapter.
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                  placeholder="Paste invite link or code…"
                  className="input-field flex-1"
                />
                <button onClick={handleJoinSubmit} className="btn-primary shrink-0">
                  Join
                </button>
              </div>
              <div className="border-t border-slate-200 dark:border-white/10 pt-5 space-y-3">
                <p className="text-xs font-medium text-slate-500">
                  Starting a new chapter as Admin?
                </p>
                <div className="flex gap-2">
                  <input
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="New chapter name (e.g. KTP Epsilon)"
                    className="input-field flex-1"
                  />
                  <button
                    onClick={() => orgName.trim() && createOrg.mutate(orgName.trim())}
                    disabled={createOrg.isPending}
                    className="btn-secondary shrink-0"
                  >
                    Create Chapter
                  </button>
                </div>
              </div>
            </div>
          </PageFade>
        ) : (
          <AnimatePresence mode="wait">
            <PageFade key={tab}>
              {tab === 'tasks' ? (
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
                <div className="glass-card p-6 space-y-5">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">Invite Members</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                      Generate a single-use invite link for brothers or PMs.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      onClick={() =>
                        createInvite.mutate({ orgId: active.org_id, role: 'member' })
                      }
                      disabled={createInvite.isPending}
                      className="btn-primary"
                    >
                      Generate Brother Invite Link
                    </button>
                    <button
                      onClick={() => createInvite.mutate({ orgId: active.org_id, role: 'pm' })}
                      disabled={createInvite.isPending}
                      className="btn-secondary"
                    >
                      Generate PM Invite Link
                    </button>
                  </div>
                  {inviteLink && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5"
                    >
                      <span className="text-xs font-mono break-all text-emerald-700 dark:text-emerald-300">
                        {inviteLink}
                      </span>
                      <button
                        onClick={copyInvite}
                        className="btn-secondary shrink-0 px-3 py-1.5 text-xs"
                      >
                        {copied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </motion.div>
                  )}
                </div>
              )}
            </PageFade>
          </AnimatePresence>
        )}
      </main>
    </div>
  )
}