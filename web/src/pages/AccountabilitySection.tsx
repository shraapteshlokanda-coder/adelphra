import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  Coffee,
  FileCheck,
  Loader2,
  Paperclip,
  Plus,
  Shield,
  Trophy,
  Upload,
  X,
} from 'lucide-react'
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
  pending:
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300',
  approved: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  denied: 'border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-300',
}

const categoryStyle: Record<string, string> = {
  strike: 'border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-300',
  shoutout: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  note: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300',
}

export function AccountabilitySection({
  orgId,
  isPmOrAdmin,
}: {
  orgId: string
  isPmOrAdmin: boolean
}) {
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

  const logChat = useMutation({
    mutationFn: async () => {
      const form = new FormData()
      form.append('partner_name', partner)
      form.append('chat_date', chatDate)
      form.append('notes', chatNotes)
      if (chatFile) form.append('file', chatFile)
      await apiForm(`/orgs/${orgId}/coffee-chats`, form)
    },
    onSuccess: () => {
      setPartner('')
      setChatNotes('')
      setChatFile(null)
      setError(null)
      qc.invalidateQueries({ queryKey: ['coffee-chats', orgId] })
    },
    onError: (e) => setError((e as Error).message),
  })

  const submitExcuse = useMutation({
    mutationFn: async () => {
      const form = new FormData()
      form.append('event_label', eventLabel)
      form.append('reason', reason)
      if (excuseFile) form.append('file', excuseFile)
      await apiForm(`/orgs/${orgId}/excuses`, form)
    },
    onSuccess: () => {
      setEventLabel('')
      setReason('')
      setExcuseFile(null)
      setError(null)
      qc.invalidateQueries({ queryKey: ['excuses', orgId] })
    },
    onError: (e) => setError((e as Error).message),
  })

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
      setError(null)
      qc.invalidateQueries({ queryKey: ['accountability', orgId] })
      qc.invalidateQueries({ queryKey: ['points', orgId] })
    },
    onError: (e) => setError((e as Error).message),
  })

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Points leaderboard */}
      <div className="glass-card p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 ring-1 ring-amber-500/20">
            <Trophy className="h-4 w-4" />
          </div>
          <h3 className="font-semibold text-base tracking-tight">Points Leaderboard</h3>
        </div>

        <div className="space-y-2 text-sm">
          {leaderboard.data && leaderboard.data.length === 0 && (
            <p className="text-xs text-slate-500">No points recorded yet.</p>
          )}
          {leaderboard.data?.map((row, i) => (
            <div
              key={row.user_id}
              className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 dark:border-white/10 dark:bg-slate-950/50 px-4 py-2.5"
            >
              <div className="flex items-center gap-3">
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold ${
                    i === 0
                      ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                      : i === 1
                        ? 'bg-slate-300/40 text-slate-600 dark:bg-white/15 dark:text-slate-200'
                        : i === 2
                          ? 'bg-orange-500/15 text-orange-600 dark:text-orange-300'
                          : 'text-slate-400'
                  }`}
                >
                  {i + 1}
                </span>
                <span className="font-medium text-slate-800 dark:text-slate-100">{row.name}</span>
              </div>
              <span
                className={`font-mono font-semibold ${
                  row.points < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {row.points > 0 ? `+${row.points}` : row.points}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Coffee chats */}
      <div className="glass-card p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 ring-1 ring-indigo-500/20">
            <Coffee className="h-4 w-4" />
          </div>
          <h3 className="font-semibold text-base tracking-tight">Coffee Chats</h3>
        </div>

        <div className="grid sm:grid-cols-2 gap-2.5">
          <input
            value={partner}
            onChange={(e) => setPartner(e.target.value)}
            placeholder="Who did you meet with?"
            className="input-field"
          />
          <input
            type="date"
            value={chatDate}
            onChange={(e) => setChatDate(e.target.value)}
            className="input-field"
          />
        </div>
        <textarea
          value={chatNotes}
          onChange={(e) => setChatNotes(e.target.value)}
          rows={2}
          placeholder="What did you talk about?"
          className="input-field w-full resize-none"
        />
        <div className="flex flex-wrap items-center gap-3">
          <label className="btn-secondary px-3 py-2 text-xs">
            <Upload className="h-3.5 w-3.5 text-indigo-500" />
            <span className="max-w-[180px] truncate">
              {chatFile ? chatFile.name : 'Attach photo (optional)'}
            </span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setChatFile(e.target.files?.[0] ?? null)}
              className="sr-only"
            />
          </label>
          <button
            onClick={() => partner.trim() && logChat.mutate()}
            disabled={logChat.isPending || !partner.trim()}
            className="btn-primary"
          >
            {logChat.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Logging…
              </>
            ) : (
              'Log Chat'
            )}
          </button>
        </div>

        <div className="space-y-2 text-xs pt-1">
          {chats.data?.map((c) => (
            <div
              key={c.id}
              className="flex justify-between items-start gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 dark:border-white/10 dark:bg-slate-950/50 px-4 py-3"
            >
              <div>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {isPmOrAdmin ? `${c.user_name} → ` : ''}
                  {c.partner_name}
                </span>
                <span className="text-slate-400"> · {c.chat_date}</span>
                {c.notes && <p className="text-slate-600 dark:text-slate-400 mt-1">{c.notes}</p>}
              </div>
              {c.has_file && (
                <button
                  onClick={() => openAuthedFile(`/coffee-chats/${c.id}/file`)}
                  className="inline-flex items-center gap-1 shrink-0 font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 cursor-pointer"
                >
                  <Paperclip className="h-3 w-3" />
                  Photo
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Excuses */}
      <div className="glass-card p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 ring-1 ring-sky-500/20">
            <FileCheck className="h-4 w-4" />
          </div>
          <h3 className="font-semibold text-base tracking-tight">Excused Absences</h3>
        </div>

        <input
          value={eventLabel}
          onChange={(e) => setEventLabel(e.target.value)}
          placeholder="What are you missing? (e.g. Chapter on 12/18)"
          className="input-field w-full"
        />
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          placeholder="Reason"
          className="input-field w-full resize-none"
        />
        <div className="flex flex-wrap items-center gap-3">
          <label className="btn-secondary px-3 py-2 text-xs">
            <Upload className="h-3.5 w-3.5 text-indigo-500" />
            <span className="max-w-[180px] truncate">
              {excuseFile ? excuseFile.name : 'Attach proof (optional)'}
            </span>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => setExcuseFile(e.target.files?.[0] ?? null)}
              className="sr-only"
            />
          </label>
          <button
            onClick={() => eventLabel.trim() && reason.trim() && submitExcuse.mutate()}
            disabled={submitExcuse.isPending || !eventLabel.trim() || !reason.trim()}
            className="btn-primary"
          >
            {submitExcuse.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Sending…
              </>
            ) : (
              'Request Excuse'
            )}
          </button>
        </div>

        <div className="space-y-2.5 pt-1">
          {excuses.data?.map((ex) => (
            <div
              key={ex.id}
              className="rounded-xl border border-slate-200/80 bg-slate-50/70 dark:border-white/10 dark:bg-slate-950/50 p-4 space-y-2.5 text-sm"
            >
              <div className="flex justify-between items-start gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {ex.event_label}
                    </span>
                    <span
                      className={`text-xs font-medium capitalize rounded-full border px-2.5 py-0.5 ${statusStyle[ex.status]}`}
                    >
                      {ex.status}
                    </span>
                  </div>
                  {isPmOrAdmin && <p className="text-xs text-slate-500">{ex.user_name}</p>}
                  <p className="text-slate-600 dark:text-slate-400 text-xs">{ex.reason}</p>
                  {ex.reviewer_note && (
                    <p className="text-xs text-slate-500">PM note: {ex.reviewer_note}</p>
                  )}
                </div>
                {ex.has_file && (
                  <button
                    onClick={() => openAuthedFile(`/excuses/${ex.id}/file`)}
                    className="inline-flex items-center gap-1 shrink-0 text-xs font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 cursor-pointer"
                  >
                    <Paperclip className="h-3 w-3" />
                    Attachment
                  </button>
                )}
              </div>

              {isPmOrAdmin && ex.status === 'pending' && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <input
                    value={reviewNotes[ex.id] || ''}
                    onChange={(e) =>
                      setReviewNotes((prev) => ({ ...prev, [ex.id]: e.target.value }))
                    }
                    placeholder="Optional note"
                    className="input-field flex-1 py-1.5 text-xs"
                  />
                  <button
                    onClick={() => reviewExcuse.mutate({ id: ex.id, decision: 'approved' })}
                    disabled={reviewExcuse.isPending}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    onClick={() => reviewExcuse.mutate({ id: ex.id, decision: 'denied' })}
                    disabled={reviewExcuse.isPending}
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    Deny
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Accountability log */}
      <div className="glass-card p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 ring-1 ring-rose-500/20">
            <Shield className="h-4 w-4" />
          </div>
          <h3 className="font-semibold text-base tracking-tight">Accountability Log</h3>
        </div>

        {isPmOrAdmin && (
          <div className="space-y-2.5">
            <div className="grid sm:grid-cols-3 gap-2.5">
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="input-field"
              >
                <option value="">Select brother…</option>
                {members.data?.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="input-field"
              >
                <option value="note">Note</option>
                <option value="strike">Strike</option>
                <option value="shoutout">Shoutout</option>
              </select>
              <input
                type="number"
                value={points}
                onChange={(e) => setPoints(e.target.value)}
                placeholder="Points (+/-)"
                className="input-field"
              />
            </div>
            <input
              value={entryReason}
              onChange={(e) => setEntryReason(e.target.value)}
              placeholder="Reason"
              className="input-field w-full"
            />
            <button
              onClick={() => targetId && entryReason.trim() && addEntry.mutate()}
              disabled={addEntry.isPending || !targetId || !entryReason.trim()}
              className="btn-primary"
            >
              <Plus className="h-4 w-4" />
              Add Entry
            </button>
          </div>
        )}

        <div className="space-y-2 text-xs pt-1">
          {entries.data?.length === 0 && <p className="text-slate-500">No entries yet.</p>}
          {entries.data?.map((e) => (
            <div
              key={e.id}
              className="rounded-xl border border-slate-200/80 bg-slate-50/70 dark:border-white/10 dark:bg-slate-950/50 px-4 py-3 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {e.user_name}
                  </span>
                  <span
                    className={`capitalize rounded-full border px-2 py-0.5 text-[11px] font-medium ${categoryStyle[e.category] ?? categoryStyle.note}`}
                  >
                    {e.category}
                  </span>
                </div>
                <span
                  className={`font-mono font-semibold ${
                    e.points_delta < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {e.points_delta > 0 ? `+${e.points_delta}` : e.points_delta}
                </span>
              </div>
              <p className="text-slate-700 dark:text-slate-300">{e.reason}</p>
              <p className="text-slate-400 dark:text-slate-500">
                by {e.created_by} · {new Date(e.created_at).toLocaleDateString()}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}