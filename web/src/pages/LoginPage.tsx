import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { EASE_OUT } from '../components/Motion'
import { ThemeToggle } from '../components/ThemeToggle'
import { setDemoUser } from '../lib/api'
import { supabase } from '../lib/supabase'

export function LoginPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('admin@adelphra.dev')

  async function signInWithGoogle() {
    if (!supabase) return
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/app` },
    })
  }

  function devSignIn(targetEmail: string) {
    setDemoUser(targetEmail.trim())
    navigate('/app')
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center p-6 overflow-hidden">
      <div className="fixed top-5 left-5 z-20">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Home
        </Link>
      </div>

      <div className="fixed top-5 right-5 z-20">
        <ThemeToggle />
      </div>

      <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-72 w-[32rem] rounded-full bg-indigo-500/15 blur-3xl dark:bg-indigo-500/20" />

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: EASE_OUT }}
        className="glass-card relative w-full max-w-md p-8 space-y-7"
      >
        <div className="space-y-3">
          <div className="inline-flex items-center gap-3">
            <img
              src="/icons/icon-192.png"
              alt="Adelphra"
              className="h-11 w-11 rounded-2xl ring-1 ring-slate-200 dark:ring-white/15 shadow-sm"
            />
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Sign in to Adelphra</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                Invite-only chapter workspace
              </p>
            </div>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Use the Google account connected to your chapter invite.
          </p>
        </div>

        {supabase ? (
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            onClick={signInWithGoogle}
            className="w-full inline-flex items-center justify-center gap-3 rounded-xl bg-slate-900 text-white font-medium py-3 px-4 shadow-md shadow-slate-900/15 transition-colors hover:bg-slate-800 cursor-pointer dark:bg-white dark:text-slate-950 dark:shadow-white/5 dark:hover:bg-slate-100"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.88 8.88 4.77 12 4.77Z"
              />
            </svg>
            Continue with Google
          </motion.button>
        ) : (
          <p className="text-xs text-slate-500">
            Add <code>VITE_SUPABASE_URL</code> &amp; <code>VITE_SUPABASE_ANON_KEY</code> to{' '}
            <code>web/.env.local</code> to enable Google sign-in.
          </p>
        )}

        {import.meta.env.DEV && (
          <div className="border-t border-slate-200 dark:border-white/10 pt-5 space-y-3">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Local Dev Sign-In
            </p>
            <div className="flex gap-2">
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field flex-1"
                placeholder="email@adelphra.dev"
              />
              <button onClick={() => devSignIn(email)} className="btn-primary shrink-0">
                Enter
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
            <div className="flex gap-3 text-xs">
              <button
                onClick={() => devSignIn('admin@adelphra.dev')}
                className="text-slate-500 hover:text-indigo-500 dark:text-slate-400 dark:hover:text-indigo-300 underline cursor-pointer transition-colors"
              >
                Admin
              </button>
              <button
                onClick={() => devSignIn('brother@adelphra.dev')}
                className="text-slate-500 hover:text-indigo-500 dark:text-slate-400 dark:hover:text-indigo-300 underline cursor-pointer transition-colors"
              >
                Uninvited Brother
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  )
}