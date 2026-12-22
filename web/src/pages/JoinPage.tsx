import { useMutation, useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { CheckCircle2, Loader2, Sparkles } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { EASE_OUT } from '../components/Motion'
import { ThemeToggle } from '../components/ThemeToggle'
import { api, getDemoUser } from '../lib/api'
import { supabase } from '../lib/supabase'

export function JoinPage() {
  const { code } = useParams()
  const navigate = useNavigate()

  const session = useQuery({
    queryKey: ['session'],
    queryFn: async () => {
      if (getDemoUser()) return true
      if (!supabase) return false
      const { data } = await supabase.auth.getSession()
      return !!data.session
    },
  })

  const preview = useQuery({
    queryKey: ['invite', code],
    queryFn: () => api<{ org_name: string; role: string }>(`/invites/${code}`),
    enabled: !!code,
  })

  const accept = useMutation({
    mutationFn: () => api(`/invites/${code}/accept`, { method: 'POST' }),
    onSuccess: () => navigate('/app'),
  })

  async function signInAndReturn() {
    if (!supabase) return
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.href },
    })
  }

  const signedIn = session.data === true

  return (
    <div className="relative min-h-screen flex items-center justify-center p-6 overflow-hidden">
      <div className="fixed top-5 right-5 z-20">
        <ThemeToggle />
      </div>

      <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-72 w-[32rem] rounded-full bg-indigo-500/15 blur-3xl dark:bg-indigo-500/20" />

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: EASE_OUT }}
        className="glass-card relative w-full max-w-md p-8 space-y-6"
      >
        {preview.isLoading && (
          <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
            <p className="text-sm">Checking invite…</p>
          </div>
        )}

        {preview.isError && (
          <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-300">
            {(preview.error as Error).message}
          </div>
        )}

        {preview.data && (
          <>
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-600 dark:text-indigo-300">
                <Sparkles className="h-3.5 w-3.5" />
                Chapter Invite
              </span>
              <h1 className="text-2xl font-bold tracking-tight">Join {preview.data.org_name}</h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                You've been invited as{' '}
                <span className="font-semibold text-slate-900 dark:text-white capitalize">
                  {preview.data.role}
                </span>
                .
              </p>
            </div>

            {session.isLoading ? null : signedIn ? (
              <button
                onClick={() => accept.mutate()}
                disabled={accept.isPending}
                className="btn-primary w-full py-3"
              >
                {accept.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Joining…
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Accept Invite
                  </>
                )}
              </button>
            ) : supabase ? (
              <motion.button
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
                onClick={signInAndReturn}
                className="w-full inline-flex items-center justify-center gap-3 rounded-xl bg-slate-900 text-white font-medium py-3 px-4 shadow-md transition-colors hover:bg-slate-800 cursor-pointer dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100"
              >
                Continue with Google to join
              </motion.button>
            ) : (
              <p className="text-sm text-slate-500">Sign-in isn't configured yet.</p>
            )}

            {accept.isError && (
              <p className="text-sm text-rose-500 dark:text-rose-400">
                {(accept.error as Error).message}
              </p>
            )}
          </>
        )}
      </motion.div>
    </div>
  )
}