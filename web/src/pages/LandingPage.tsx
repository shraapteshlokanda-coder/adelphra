import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckSquare,
  Flame,
  KeyRound,
  Lock,
  Shield,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { EASE_OUT, StaggerItem, StaggerList } from '../components/Motion'
import { ThemeToggle } from '../components/ThemeToggle'
import { getDemoUser } from '../lib/api'
import { supabase } from '../lib/supabase'

const FEATURES = [
  {
    icon: CheckSquare,
    title: 'Tasks & Reviews',
    description:
      'Assign chapter tasks, collect submissions, and approve or request revisions from one clean queue.',
  },
  {
    icon: Flame,
    title: 'Daily Check-Ins',
    description:
      'Morning check-ins and photo proof with chapter-configured windows that keep everyone consistent.',
  },
  {
    icon: Calendar,
    title: 'Chapter Schedule',
    description:
      'One shared calendar for meetings, chapter events, and upcoming deadlines—no hunting through group chats.',
  },
  {
    icon: BookOpen,
    title: 'Study Rooms',
    description:
      'Log study sessions, coordinate group study hours, and track academic progress across the chapter.',
  },
  {
    icon: Shield,
    title: 'Accountability',
    description:
      'Clear status tracking and leader controls designed to keep your chapter organized and on pace.',
  },
  {
    icon: Lock,
    title: 'Strict Invite-Only',
    description:
      'Private by default. Nothing is visible until a chapter admin or PM sends a single-use invite link.',
  },
]

export function LandingPage() {
  const navigate = useNavigate()
  const [showInvite, setShowInvite] = useState(false)
  const [inviteInput, setInviteInput] = useState('')

  const session = useQuery({
    queryKey: ['landing-session'],
    queryFn: async () => {
      if (getDemoUser()) return true
      if (!supabase) return false
      const { data } = await supabase.auth.getSession()
      return !!data.session
    },
  })

  const signedIn = session.data === true

  function handleJoin() {
    const raw = inviteInput.trim()
    if (!raw) return
    const code = raw.includes('/join/') ? raw.split('/join/').pop()! : raw
    navigate(`/join/${code}`)
  }

  return (
    <div className="relative min-h-screen flex flex-col overflow-hidden">
      {/* Ambient backdrop glow */}
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 h-96 w-[44rem] rounded-full bg-indigo-500/15 blur-3xl dark:bg-indigo-500/20" />

      {/* Top navbar */}
      <header className="glass-header">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <img
              src="/icons/icon-192.png"
              alt="Adelphra"
              className="h-8 w-8 rounded-xl ring-1 ring-slate-200 dark:ring-white/15"
            />
            <span className="font-display font-bold tracking-tight text-base">Adelphra</span>
          </Link>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link to={signedIn ? '/app' : '/login'} className="btn-primary px-4 py-2 text-xs sm:text-sm">
              {signedIn ? 'Open Workspace' : 'Sign in'}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 py-16 sm:py-24 space-y-20">
        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: EASE_OUT }}
          className="text-center max-w-2xl mx-auto space-y-6"
        >
          <span className="inline-flex items-center gap-2 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3.5 py-1 text-xs font-medium text-indigo-600 dark:text-indigo-300">
            <Lock className="h-3 w-3" />
            Invite-only chapter workspace
          </span>

          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.1]">
            Run your chapter{' '}
            <span className="bg-gradient-to-r from-indigo-500 via-sky-500 to-indigo-400 bg-clip-text text-transparent">
              in one place.
            </span>
          </h1>

          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-400 leading-relaxed">
            Adelphra brings tasks, daily check-ins, schedules, study rooms, and accountability
            together in a private workspace built for your chapter.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link to={signedIn ? '/app' : '/login'} className="btn-primary px-6 py-3 text-sm">
              {signedIn ? 'Go to Workspace' : 'Sign in to continue'}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={() => setShowInvite((v) => !v)}
              className="btn-secondary px-5 py-3 text-sm"
            >
              <KeyRound className="h-4 w-4" />
              Have an invite code?
            </button>
          </div>

          <AnimatePresence>
            {showInvite && (
              <motion.div
                initial={{ opacity: 0, y: -8, height: 0 }}
                animate={{ opacity: 1, y: 0, height: 'auto' }}
                exit={{ opacity: 0, y: -8, height: 0 }}
                transition={{ duration: 0.22, ease: EASE_OUT }}
                className="overflow-hidden"
              >
                <div className="glass-card max-w-md mx-auto mt-3 p-3 flex gap-2">
                  <input
                    value={inviteInput}
                    onChange={(e) => setInviteInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleJoin()}
                    placeholder="Paste invite link or code…"
                    className="input-field flex-1"
                  />
                  <button type="button" onClick={handleJoin} className="btn-primary shrink-0">
                    Join
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.section>

        {/* Feature grid */}
        <section className="space-y-6">
          <div className="text-center space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
              Everything inside
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Built for members and chapter leaders
            </h2>
          </div>

          <StaggerList className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {FEATURES.map((f) => {
              const Icon = f.icon
              return (
                <StaggerItem key={f.title}>
                  <motion.div
                    whileHover={{ y: -3 }}
                    transition={{ duration: 0.18, ease: EASE_OUT }}
                    className="glass-card h-full p-6 space-y-3 hover:border-indigo-500/30 dark:hover:border-indigo-400/30"
                  >
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400 ring-1 ring-indigo-500/20">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="font-semibold text-base tracking-tight">{f.title}</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {f.description}
                    </p>
                  </motion.div>
                </StaggerItem>
              )
            })}
          </StaggerList>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200/80 dark:border-white/10 py-6 text-center text-xs text-slate-500">
        Adelphra · Private chapter workspace · Need access? Ask your chapter admin for an invite link.
      </footer>
    </div>
  )
}