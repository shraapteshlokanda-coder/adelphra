import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, apiForm, openAuthedFile, type OrgMember } from '../lib/api'

interface CoffeeChatItem {
  id: string
  user_name: string
  partner_name: string
  chat_date: string
  notes: string
  has_file: boolean
}

interface ExcuseItem {
  id: string
  user_name: string
  event_label: string
  reason: string
  status: 'pending' | 'approved' | 'denied'
  reviewer_note: string
  has_file: boolean
  created_at: string
}

interface EntryItem {
  id: string
  user_name: string
  created_by: string
  category: string
  points_delta: number
  reason: string
  created_at: string
}

interface PointsRow {
  user_id: string
  name: string
  points: number
}

const statusStyle: Record<string, string> = {
  pending: 'bg-zinc-800 text-zinc-300',
  approved: 'bg-emerald-950 text-emerald-300',
  denied: 'bg-red-950 text-red-300',
}

export function AccountabilitySection({ orgId, isPmOrAdmin }: { orgId: string; isPmOrAdmin: boolean }) {
  const qc = useQueryClient()
  const [error, setError] = useState<string | null>(null)

  // Coffee chat form
  const [partner, setPartner] = useState('')
  const [chatDate, setChatDate] = useState(new Date().toISOString().slice(0, 10))
  const [chatNotes, setChatNotes] = useState('')
  const [chatFile, setChatFile] = useState<File | null>(null)

  // Excuse form
  const [eventLabel, setEventLabel] = useState('')
  const [reason, setReason] = useState('')
  const [excuseFile, setExcuseFile] = useState<File | null>(null)
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})

  // Accountability form (PM)
  const [targetId, setTargetId] = useState('')
  const [category, setCategory] = useState('note')
  const [points, setPoints] = useState('0')
  const [entryReason, setEntryReason] = useState('')

  const chats = useQuery({
    queryKey: ['coffee-chats', orgId],
    queryFn: () => api<CoffeeChatItem[]>(`/orgs/${orgId}/coffee-chats`),
  })
  const excuses = useQuery({
    queryKey: ['excuses', orgId],
    queryFn: () => api<ExcuseItem[]>(`/orgs/${orgId}/excuses`),
  })
  const entries = useQuery({
    queryKey: ['accountability', orgId],
    queryFn: () => api<EntryItem[]>(`/orgs/${orgId}/accountability`),
  })
  const leaderboard = useQuery({
    queryKey: ['points', orgId],
    queryFn: () => api<PointsRow[]>(`/orgs/${orgId}/points`),
  })
  const members = useQuery({
    queryKey: ['members', orgId],
    queryFn: () => api<OrgMember[]>(`/orgs/${orgId}/members`),
    enabled: isPmOrAdmin,
  })

  async function logChat() {
    if (!partner.trim()) return
    setError(null)
    try {
      const form = new FormData()
      form.append('partner_name', partner)
      form.append('chat_date', chatDate)
      form.append('notes', chatNotes)
      if (chatFile) form.append('file', chatFile)
      await apiForm(`/orgs/${orgId}/coffee-chats`, form)
      setPartner('')
      setChatNotes('')
      setChatFile(null)
      qc.invalidateQueries({ queryKey: ['coffee-chats', orgId] })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function submitExcuse() {
    if (!eventLabel.trim() || !reason.trim()) return
    setError(null)
    try {
      const form = new FormData()
      form.append('event_label', eventLabel)
      form.append('reason', reason)
      if (excuseFile) form.append('file', excuseFile)
      await apiForm(`/orgs/${orgId}/excuses`, form)
      setEventLabel('')
      setReason('')
      setExcuseFile(null)
      qc.invalidateQueries({ queryKey: ['excuses', orgId] })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const reviewExcuse = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'denied' }) =>
      api(`/excuses/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, note: reviewNotes[id] || '' }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['excuses', orgId] }),
  })

  const addEntry = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/accountability`, {
        method: 'POST',
        body: JSON.stringify({
          user_id: targetId,
          category,
          points_delta: Number(points) || 0,
          reason: entryReason,
        }),
      }),
    onSuccess: () => {
      setEntryReason('')
      setPoints('0')
      qc.invalidateQueries({ queryKey: ['accountability', orgId] })
      qc.invalidateQueries({ queryKey: ['points', orgId] })
    },
    onError: (e) => setError((e as Error).message),
  })

  const inputCls = 'rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm'

  return (
    <div className="space-y-6">
      {error && <p className="text-sm text-red-400">{error}</p>}

      {/* Points leaderboard */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
        <h3 className="font-medium">Points Leaderboard</h3>
        <div className="space-y-1 text-sm">
          {leaderboard.data?.map((row, i) => (
            <div key={row.user_id} className="flex justify-between rounded bg-zinc-950 border border-zinc-800 px-3 py-1.5">
              <span>{i + 1}. {row.name}</span>
              <span className={row.points < 0 ? 'text-red-400' : 'text-emerald-400'}>{row.points}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Coffee chats */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
        <h3 className="font-medium">Coffee Chats</h3>
        <div className="grid sm:grid-cols-2 gap-2">
          <input value={partner} onChange={(e) => setPartner(e.target.value)} placeholder="Who did you meet with?" className={inputCls} />
          <input type="date" value={chatDate} onChange={(e) => setChatDate(e.target.value)} className={inputCls} />
        </div>
        <textarea value={chatNotes} onChange={(e) => setChatNotes(e.target.value)} rows={2}
          placeholder="What did you talk about?" className={`w-full ${inputCls}`} />
        <div className="flex items-center gap-3">
          <input type="file" accept="image/*" onChange={(e) => setChatFile(e.target.files?.[0] ?? null)} className="text-xs text-zinc-400" />
          <button onClick={logChat} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 cursor-pointer">
            Log Chat
          </button>
        </div>
        <div className="space-y-1.5 text-xs">
          {chats.data?.map((c) => (
            <div key={c.id} className="flex justify-between items-start rounded bg-zinc-950 border border-zinc-800 px-3 py-2">
              <div>
                <span className="text-zinc-200">
                  {isPmOrAdmin ? `${c.user_name} → ` : ''}{c.partner_name}
                </span>
                <span className="text-zinc-500"> · {c.chat_date}</span>
                {c.notes && <p className="text-zinc-400 mt-0.5">{c.notes}</p>}
              </div>
              {c.has_file && (
                <button onClick={() => openAuthedFile(`/coffee-chats/${c.id}/file`)} className="text-indigo-400 hover:underline cursor-pointer">
                  Photo
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Excuses */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
        <h3 className="font-medium">Excused Absences</h3>
        <input value={eventLabel} onChange={(e) => setEventLabel(e.target.value)}
          placeholder="What are you missing? (e.g. Chapter on 12/18)" className={`w-full ${inputCls}`} />
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2}
          placeholder="Reason" className={`w-full ${inputCls}`} />
        <div className="flex items-center gap-3">
          <input type="file" accept="image/*,application/pdf" onChange={(e) => setExcuseFile(e.target.files?.[0] ?? null)} className="text-xs text-zinc-400" />
          <button onClick={submitExcuse} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 cursor-pointer">
            Request Excuse
          </button>
        </div>
        <div className="space-y-2">
          {excuses.data?.map((ex) => (
            <div key={ex.id} className="rounded-lg bg-zinc-950 border border-zinc-800 p-3 space-y-2 text-sm">
              <div className="flex justify-between items-start gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{ex.event_label}</span>
                    <span className={`text-xs rounded px-2 py-0.5 ${statusStyle[ex.status]}`}>{ex.status}</span>
                  </div>
                  {isPmOrAdmin && <p className="text-xs text-zinc-500">{ex.user_name}</p>}
                  <p className="text-zinc-400 text-xs mt-1">{ex.reason}</p>
                  {ex.reviewer_note && <p className="text-xs text-zinc-500 mt-1">PM note: {ex.reviewer_note}</p>}
                </div>
                {ex.has_file && (
                  <button onClick={() => openAuthedFile(`/excuses/${ex.id}/file`)} className="text-xs text-indigo-400 hover:underline cursor-pointer">
                    Attachment
                  </button>
                )}
              </div>
              {isPmOrAdmin && ex.status === 'pending' && (
                <div className="flex gap-2">
                  <input value={reviewNotes[ex.id] || ''}
                    onChange={(e) => setReviewNotes((prev) => ({ ...prev, [ex.id]: e.target.value }))}
                    placeholder="Optional note" className={`flex-1 ${inputCls} py-1 text-xs`} />
                  <button onClick={() => reviewExcuse.mutate({ id: ex.id, decision: 'approved' })}
                    className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium cursor-pointer">Approve</button>
                  <button onClick={() => reviewExcuse.mutate({ id: ex.id, decision: 'denied' })}
                    className="rounded-lg bg-red-700 px-3 py-1 text-xs font-medium cursor-pointer">Deny</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Accountability log */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
        <h3 className="font-medium">Accountability Log</h3>
        {isPmOrAdmin && (
          <div className="space-y-2">
            <div className="grid sm:grid-cols-3 gap-2">
              <select value={targetId} onChange={(e) => setTargetId(e.target.value)} className={inputCls}>
                <option value="">Select brother…</option>
                {members.data?.map((m) => (
                  <option key={m.user_id} value={m.user_id}>{m.name}</option>
                ))}
              </select>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
                <option value="note">Note</option>
                <option value="strike">Strike</option>
                <option value="shoutout">Shoutout</option>
              </select>
              <input type="number" value={points} onChange={(e) => setPoints(e.target.value)}
                placeholder="Points (+/-)" className={inputCls} />
            </div>
            <input value={entryReason} onChange={(e) => setEntryReason(e.target.value)}
              placeholder="Reason" className={`w-full ${inputCls}`} />
            <button onClick={() => targetId && entryReason.trim() && addEntry.mutate()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 cursor-pointer">
              Add Entry
            </button>
          </div>
        )}
        <div className="space-y-1.5 text-xs">
          {entries.data?.length === 0 && <p className="text-zinc-500">No entries yet.</p>}
          {entries.data?.map((e) => (
            <div key={e.id} className="rounded bg-zinc-950 border border-zinc-800 px-3 py-2">
              <div className="flex justify-between">
                <span className="text-zinc-200">
                  {e.user_name} · <span className="capitalize">{e.category}</span>
                </span>
                <span className={e.points_delta < 0 ? 'text-red-400' : 'text-emerald-400'}>
                  {e.points_delta > 0 ? `+${e.points_delta}` : e.points_delta}
                </span>
              </div>
              <p className="text-zinc-400 mt-0.5">{e.reason}</p>
              <p className="text-zinc-600 mt-0.5">by {e.created_by} · {new Date(e.created_at).toLocaleDateString()}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}