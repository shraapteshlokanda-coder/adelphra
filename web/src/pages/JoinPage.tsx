import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'

export function JoinPage() {
  const { code } = useParams()
  const navigate = useNavigate()

  const preview = useQuery({
    queryKey: ['invite', code],
    queryFn: () => api<{ org_name: string; role: string }>(`/invites/${code}`),
    enabled: !!code,
  })

  const accept = useMutation({
    mutationFn: () => api(`/invites/${code}/accept`, { method: 'POST' }),
    onSuccess: () => navigate('/app'),
  })

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/70 p-8 space-y-5">
        {preview.isLoading && <p className="text-zinc-400">Checking invite…</p>}
        {preview.isError && (
          <p className="text-red-400">{(preview.error as Error).message}</p>
        )}
        {preview.data && (
          <>
            <h1 className="text-xl font-semibold">Join {preview.data.org_name}</h1>
            <p className="text-sm text-zinc-400">
              You've been invited as <span className="text-white font-medium">{preview.data.role}</span>.
            </p>
            <button
              onClick={() => accept.mutate()}
              disabled={accept.isPending}
              className="w-full rounded-lg bg-indigo-600 py-2.5 font-medium hover:bg-indigo-500 cursor-pointer"
            >
              {accept.isPending ? 'Joining…' : 'Accept Invite'}
            </button>
            {accept.isError && (
              <p className="text-sm text-red-400">
                Sign in first, then re-open this link ({(accept.error as Error).message}).
              </p>
            )}
          </>
        )}
      </div>
    </div>
  )
}