import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, getDemoUser, type ReviewItem } from '../lib/api'
import { supabase } from '../lib/supabase'

export function ReviewSection({ orgId }: { orgId: string }) {
  const qc = useQueryClient()
  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({})

  const queue = useQuery({
    queryKey: ['review', orgId],
    queryFn: () => api<ReviewItem[]>(`/orgs/${orgId}/review`),
  })

  const review = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'needs_revision' }) =>
      api(`/submissions/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, feedback: feedbackMap[id] || '' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['review', orgId] })
      qc.invalidateQueries({ queryKey: ['tasks', orgId] })
    },
  })

  async function openProofFile(submissionId: string) {
    const headers = new Headers()
    const demoUser = getDemoUser()
    if (demoUser) headers.set('X-Demo-User', demoUser)
    else if (supabase) {
      const { data } = await supabase.auth.getSession()
      if (data.session?.access_token) headers.set('Authorization', `Bearer ${data.session.access_token}`)
    }
    const res = await fetch(`/api/submissions/${submissionId}/file`, { headers })
    if (!res.ok) return
    const blob = await res.blob()
    window.open(URL.createObjectURL(blob), '_blank')
  }

  return (
    <div className="space-y-4">
      <h2 className="font-medium text-lg">Review Queue</h2>
      {queue.isLoading && <p className="text-sm text-zinc-400">Loading submissions…</p>}
      {queue.data && queue.data.length === 0 && (
        <p className="text-sm text-zinc-500">All caught up—no pending submissions.</p>
      )}

      {queue.data?.map((item) => (
        <div key={item.id} className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-3">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="font-medium">{item.task_title}</h3>
              <p className="text-xs text-zinc-400">
                Submitted by {item.member_name} ({item.member_email}) · method: {item.capture_method}
              </p>
            </div>
            {item.has_file && (
              <button
                onClick={() => openProofFile(item.id)}
                className="text-xs text-indigo-400 hover:underline cursor-pointer"
              >
                View Attachment
              </button>
            )}
          </div>

          {item.note && (
            <p className="text-sm text-zinc-200 bg-zinc-950 border border-zinc-800 rounded-lg p-3">
              {item.note}
            </p>
          )}

          <input
            value={feedbackMap[item.id] || ''}
            onChange={(e) => setFeedbackMap((prev) => ({ ...prev, [item.id]: e.target.value }))}
            placeholder="Optional feedback (recommended if requesting revision)"
            className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
          />

          <div className="flex gap-2">
            <button
              onClick={() => review.mutate({ id: item.id, decision: 'approved' })}
              className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-medium hover:bg-emerald-500 cursor-pointer"
            >
              Approve
            </button>
            <button
              onClick={() => review.mutate({ id: item.id, decision: 'needs_revision' })}
              className="rounded-lg bg-amber-600 px-4 py-1.5 text-xs font-medium hover:bg-amber-500 cursor-pointer"
            >
              Request Revision
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}