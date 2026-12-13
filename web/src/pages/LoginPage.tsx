import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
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
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/70 p-8 space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Adelphra</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Invite-only accountability &amp; chapter workspace.
          </p>
        </div>

        {supabase ? (
          <button
            onClick={signInWithGoogle}
            className="w-full rounded-lg bg-white text-zinc-950 font-medium py-2.5 hover:bg-zinc-200 transition cursor-pointer"
          >
            Continue with Google
          </button>
        ) : (
          <p className="text-xs text-zinc-500">
            Add <code>VITE_SUPABASE_URL</code> &amp; <code>VITE_SUPABASE_ANON_KEY</code> to <code>web/.env.local</code> to enable Google sign-in.
          </p>
        )}

        {import.meta.env.DEV && (
          <div className="border-t border-zinc-800 pt-5 space-y-3">
            <p className="text-xs uppercase tracking-wider text-zinc-500">Local Dev Sign-In</p>
            <div className="flex gap-2">
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="flex-1 rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
                placeholder="email@adelphra.dev"
              />
              <button
                onClick={() => devSignIn(email)}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 cursor-pointer"
              >
                Enter
              </button>
            </div>
            <div className="flex gap-2 text-xs">
              <button onClick={() => devSignIn('admin@adelphra.dev')} className="text-zinc-400 hover:text-white underline cursor-pointer">
                Admin
              </button>
              <button onClick={() => devSignIn('brother@adelphra.dev')} className="text-zinc-400 hover:text-white underline cursor-pointer">
                Uninvited Brother
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}