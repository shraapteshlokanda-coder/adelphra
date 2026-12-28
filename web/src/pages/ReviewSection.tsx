import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, CheckCircle2, Loader2, Paperclip, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { StaggerItem, StaggerList } from '../components/Motion'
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
      if (data.session?.access_token) {
        headers.set('Authorization', `Bearer ${data.session.access_token}`)
      }
    }
    const res = await fetch(`/api/submissions/${submissionId}/file`, { headers })
    if (!res.ok) return
    const blob = await res.blob()
    window.open(URL.createObjectURL(blob), '_blank')
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-xl tracking-tight">Review Queue</h2>
        {queue.data && (
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {queue.data.length} pending
          </span>
        )}
      </div>

      {queue.isLoading && (
        <div className="glass-card p-8 flex items-center justify-center gap-2.5 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
          Loading submissions…
        </div>
      )}

      {queue.data && queue.data.length === 0 && (
        <div className="glass-card p-10 text-center space-y-2">
          <CheckCircle2 className="h-8 w-8 mx-auto text-emerald-500" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">All caught up</p>
          <p className="text-xs text-slate-500">No pending submissions to review.</p>
        </div>
      )}

      {queue.data && queue.data.length > 0 && (
        <StaggerList className="space-y-4">
          {queue.data.map((item) => (
            <StaggerItem key={item.id}>
              <div className="glass-card p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="font-semibold text-base tracking-tight">{item.task_title}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Submitted by{' '}
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {item.member_name}
                      </span>{' '}
                      ({item.member_email}) ·{' '}
                      <span className="capitalize">{item.capture_method}</span>
                    </p>
                  </div>

                  {item.has_file && (
                    <button
                      onClick={() => openProofFile(item.id)}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      <Paperclip className="h-3.5 w-3.5 text-indigo-500" />
                      View Attachment
                    </button>
                  )}
                </div>

                {item.note && (
                  <p className="text-sm text-slate-700 dark:text-slate-200 rounded-xl border border-slate-200/80 bg-slate-50/80 dark:border-white/10 dark:bg-slate-950/60 p-3.5 leading-relaxed">
                    {item.note}
                  </p>
                )}

                <input
                  value={feedbackMap[item.id] || ''}
                  onChange={(e) =>
                    setFeedbackMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                  placeholder="Optional feedback (recommended if requesting revision)"
                  className="input-field w-full"
                />

                <div className="flex flex-wrap gap-2.5">
                  <button
                    onClick={() => review.mutate({ id: item.id, decision: 'approved' })}
                    disabled={review.isPending}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white shadow-sm shadow-emerald-600/25 hover:bg-emerald-500 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    onClick={() => review.mutate({ id: item.id, decision: 'needs_revision' })}
                    disabled={review.isPending}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-medium text-white shadow-sm shadow-amber-600/25 hover:bg-amber-500 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Request Revision
                  </button>
                </div>
              </div>
            </StaggerItem>
          ))}
        </StaggerList>
      )}
    </div>
  )
}