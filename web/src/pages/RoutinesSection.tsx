import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import {
  Camera,
  Check,
  Clock,
  ExternalLink,
  Loader2,
  Send,
  Settings2,
  Sun,
  Upload,
} from 'lucide-react'
import { useState } from 'react'
import { EASE_OUT } from '../components/Motion'
import { api, apiForm, openAuthedFile } from '../lib/api'

interface RoutineSettings {
  gm_cutoff_minute: number
  gm_code_word: string | null
  gm_code_word_required: boolean
  bp_start_minute: number
  bp_end_minute: number
}

interface TodayStatus {
  day_key: string
  now_minute: number
  settings: RoutineSettings
  gm: { submitted: boolean; on_time?: boolean; message?: string }
  bp: { submitted: boolean; on_time?: boolean; note?: string }
  bp_window_open: boolean
}

interface GmInbox {
  day_key: string
  checkins: {
    id: string
    user_name: string
    message: string
    on_time: boolean
    code_word_matched: boolean
    submitted_at: string
  }[]
  missing: string[]
}

interface BpGrid {
  day_key: string
  checkins: {
    id: string
    user_name: string
    note: string
    on_time: boolean
    submitted_at: string
  }[]
  missing: string[]
}

function fmtMinutes(m: number) {
  const h24 = Math.floor(m / 60)
  const mins = m % 60
  const period = h24 >= 12 ? 'PM' : 'AM'
  return `${h24 % 12 || 12}:${mins.toString().padStart(2, '0')} ${period}`
}

function toHHMM(m: number) {
  return `${Math.floor(m / 60).toString().padStart(2, '0')}:${(m % 60).toString().padStart(2, '0')}`
}

function fromHHMM(v: string) {
  const [h, m] = v.split(':').map(Number)
  return h * 60 + m
}

function SettingsForm({ orgId, initial }: { orgId: string; initial: RoutineSettings }) {
  const qc = useQueryClient()
  const [gmCutoff, setGmCutoff] = useState(toHHMM(initial.gm_cutoff_minute))
  const [codeWord, setCodeWord] = useState(initial.gm_code_word ?? '')
  const [bpStart, setBpStart] = useState(toHHMM(initial.bp_start_minute))
  const [bpEnd, setBpEnd] = useState(toHHMM(initial.bp_end_minute))
  const [saved, setSaved] = useState(false)

  const save = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/routines/settings`, {
        method: 'PUT',
        body: JSON.stringify({
          gm_cutoff_minute: fromHHMM(gmCutoff),
          gm_code_word: codeWord,
          bp_start_minute: fromHHMM(bpStart),
          bp_end_minute: fromHHMM(bpEnd),
        }),
      }),
    onSuccess: () => {
      setSaved(true)
      qc.invalidateQueries({ queryKey: ['routines-today', orgId] })
      qc.invalidateQueries({ queryKey: ['routine-settings', orgId] })
    },
  })

  return (
    <div className="glass-card p-6 space-y-4">
      <div className="flex items-center gap-2">
        <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 ring-1 ring-indigo-500/20">
          <Settings2 className="h-4 w-4" />
        </div>
        <h3 className="font-semibold text-base tracking-tight">Routine Timing (Admin)</h3>
      </div>

      <div className="grid sm:grid-cols-2 gap-3.5 text-sm">
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">GM due by</span>
          <input
            type="time"
            value={gmCutoff}
            onChange={(e) => {
              setGmCutoff(e.target.value)
              setSaved(false)
            }}
            className="input-field w-full"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Today's GM code word (optional)
          </span>
          <input
            value={codeWord}
            onChange={(e) => {
              setCodeWord(e.target.value)
              setSaved(false)
            }}
            placeholder="e.g. pineapple"
            className="input-field w-full"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            BP window opens
          </span>
          <input
            type="time"
            value={bpStart}
            onChange={(e) => {
              setBpStart(e.target.value)
              setSaved(false)
            }}
            className="input-field w-full"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            BP window closes
          </span>
          <input
            type="time"
            value={bpEnd}
            onChange={(e) => {
              setBpEnd(e.target.value)
              setSaved(false)
            }}
            className="input-field w-full"
          />
        </label>
      </div>

      <div className="flex items-center gap-3 pt-1">
        <button onClick={() => save.mutate()} disabled={save.isPending} className="btn-primary">
          {save.isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Saving…
            </>
          ) : (
            'Save Timing'
          )}
        </button>
        {saved && (
          <motion.span
            initial={{ opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400"
          >
            <Check className="h-3.5 w-3.5" />
            Saved
          </motion.span>
        )}
        {save.error && (
          <span className="text-xs text-rose-500 dark:text-rose-400">
            {(save.error as Error).message}
          </span>
        )}
      </div>
    </div>
  )
}

export function RoutinesSection({ orgId, isPmOrAdmin }: { orgId: string; isPmOrAdmin: boolean }) {
  const qc = useQueryClient()
  const [gmText, setGmText] = useState('')
  const [bpNote, setBpNote] = useState('')
  const [bpFile, setBpFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)

  const today = useQuery({
    queryKey: ['routines-today', orgId],
    queryFn: () => api<TodayStatus>(`/orgs/${orgId}/routines/today`),
  })

  const settings = useQuery({
    queryKey: ['routine-settings', orgId],
    queryFn: () => api<RoutineSettings>(`/orgs/${orgId}/routines/settings`),
    enabled: isPmOrAdmin,
  })

  const inbox = useQuery({
    queryKey: ['gm-inbox', orgId],
    queryFn: () => api<GmInbox>(`/orgs/${orgId}/gm/inbox`),
    enabled: isPmOrAdmin,
  })

  const grid = useQuery({
    queryKey: ['bp-grid', orgId],
    queryFn: () => api<BpGrid>(`/orgs/${orgId}/bp/grid`),
    enabled: isPmOrAdmin,
  })

  const sendGm = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/gm`, { method: 'POST', body: JSON.stringify({ message: gmText }) }),
    onSuccess: () => {
      setGmText('')
      setError(null)
      qc.invalidateQueries({ queryKey: ['routines-today', orgId] })
      qc.invalidateQueries({ queryKey: ['gm-inbox', orgId] })
    },
    onError: (e) => setError((e as Error).message),
  })

  const sendBp = useMutation({
    mutationFn: async () => {
      if (!bpFile) return
      const form = new FormData()
      form.append('file', bpFile)
      form.append('note', bpNote)
      await apiForm(`/orgs/${orgId}/bp`, form)
    },
    onSuccess: () => {
      setBpFile(null)
      setBpNote('')
      setError(null)
      qc.invalidateQueries({ queryKey: ['routines-today', orgId] })
      qc.invalidateQueries({ queryKey: ['bp-grid', orgId] })
    },
    onError: (e) => setError((e as Error).message),
  })

  const t = today.data

  return (
    <div className="space-y-6">
      {today.isLoading && (
        <div className="glass-card p-8 flex items-center justify-center gap-2.5 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
          Loading today's check-ins…
        </div>
      )}

      {t && (
        <div className="grid md:grid-cols-2 gap-5">
          {/* GM Card */}
          <div className="glass-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 ring-1 ring-amber-500/20">
                  <Sun className="h-4 w-4" />
                </div>
                <h3 className="font-semibold text-base tracking-tight">Good Morning</h3>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100/80 px-2.5 py-0.5 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                <Clock className="h-3 w-3" />
                Due {fmtMinutes(t.settings.gm_cutoff_minute)}
              </span>
            </div>

            {t.gm.submitted ? (
              <div className="space-y-2.5">
                <span
                  className={`inline-flex items-center gap-1 text-xs font-medium rounded-full border px-2.5 py-0.5 ${
                    t.gm.on_time
                      ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <Check className="h-3 w-3" />
                  {t.gm.on_time ? 'Sent on time' : 'Sent late'}
                </span>
                <p className="text-sm text-slate-700 dark:text-slate-300 rounded-xl border border-slate-200/80 bg-slate-50/80 dark:border-white/10 dark:bg-slate-950/50 p-3">
                  {t.gm.message}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {t.settings.gm_code_word_required && (
                  <p className="text-xs text-indigo-600 dark:text-indigo-300 font-medium">
                    Include today's code word in your message.
                  </p>
                )}
                <textarea
                  value={gmText}
                  onChange={(e) => setGmText(e.target.value)}
                  rows={3}
                  placeholder="GM brothers! Today I'm working on…"
                  className="input-field w-full resize-none"
                />
                <button
                  onClick={() => gmText.trim() && sendGm.mutate()}
                  disabled={sendGm.isPending || !gmText.trim()}
                  className="btn-primary"
                >
                  {sendGm.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Sending…
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      Send GM
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* BP Card */}
          <div className="glass-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 ring-1 ring-sky-500/20">
                  <Camera className="h-4 w-4" />
                </div>
                <h3 className="font-semibold text-base tracking-tight">BP Photo Check-In</h3>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100/80 px-2.5 py-0.5 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                <Clock className="h-3 w-3" />
                {fmtMinutes(t.settings.bp_start_minute)} – {fmtMinutes(t.settings.bp_end_minute)}
              </span>
            </div>

            {t.bp.submitted ? (
              <span
                className={`inline-flex items-center gap-1 text-xs font-medium rounded-full border px-2.5 py-0.5 ${
                  t.bp.on_time
                    ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                }`}
              >
                <Check className="h-3 w-3" />
                {t.bp.on_time ? 'Checked in on time' : 'Checked in late'}
              </span>
            ) : t.now_minute < t.settings.bp_start_minute ? (
              <p className="text-sm text-slate-500">
                Opens at {fmtMinutes(t.settings.bp_start_minute)}.
              </p>
            ) : (
              <div className="space-y-3">
                <label className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-slate-50/70 dark:bg-white/[0.02] px-4 py-3 text-xs text-slate-600 dark:text-slate-300 cursor-pointer hover:border-indigo-400 transition-colors">
                  <span className="inline-flex items-center gap-2 truncate">
                    <Upload className="h-4 w-4 text-indigo-500 shrink-0" />
                    {bpFile ? bpFile.name : 'Tap to take or pick a photo'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => setBpFile(e.target.files?.[0] ?? null)}
                    className="sr-only"
                  />
                </label>
                <input
                  value={bpNote}
                  onChange={(e) => setBpNote(e.target.value)}
                  placeholder="Optional note"
                  className="input-field w-full"
                />
                <button
                  onClick={() => sendBp.mutate()}
                  disabled={!bpFile || sendBp.isPending}
                  className="btn-primary"
                >
                  {sendBp.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Uploading…
                    </>
                  ) : (
                    <>
                      <Camera className="h-4 w-4" />
                      Submit Photo
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {isPmOrAdmin && settings.data && (
        <SettingsForm key={JSON.stringify(settings.data)} orgId={orgId} initial={settings.data} />
      )}

      {isPmOrAdmin && inbox.data && (
        <div className="glass-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-base tracking-tight">
              GM Inbox · <span className="text-slate-500 font-normal">{inbox.data.day_key}</span>
            </h3>
            <span className="text-xs text-slate-500">{inbox.data.checkins.length} sent</span>
          </div>

          {inbox.data.checkins.length === 0 && (
            <p className="text-xs text-slate-500">No GMs yet today.</p>
          )}

          <div className="space-y-2.5">
            {inbox.data.checkins.map((c) => (
              <div
                key={c.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 dark:border-white/10 dark:bg-slate-950/50 px-4 py-3 text-sm space-y-1"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {c.user_name}
                  </span>
                  <span className="text-slate-400">
                    {new Date(c.submitted_at).toLocaleTimeString()}
                  </span>
                  {!c.on_time && (
                    <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      late
                    </span>
                  )}
                  {!c.code_word_matched && (
                    <span className="rounded-full border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-300">
                      no code word
                    </span>
                  )}
                </div>
                <p className="text-slate-700 dark:text-slate-300">{c.message}</p>
              </div>
            ))}
          </div>

          {inbox.data.missing.length > 0 && (
            <p className="text-xs text-slate-500 pt-1">
              Missing: <span className="text-slate-700 dark:text-slate-300">{inbox.data.missing.join(', ')}</span>
            </p>
          )}
        </div>
      )}

      {isPmOrAdmin && grid.data && (
        <div className="glass-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-base tracking-tight">
              BP Photo Grid ·{' '}
              <span className="text-slate-500 font-normal">{grid.data.day_key}</span>
            </h3>
            <span className="text-xs text-slate-500">{grid.data.checkins.length} uploaded</span>
          </div>

          {grid.data.checkins.length === 0 && (
            <p className="text-xs text-slate-500">No BP photos yet today.</p>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {grid.data.checkins.map((c) => (
              <motion.button
                key={c.id}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.15, ease: EASE_OUT }}
                onClick={() => openAuthedFile(`/bp/${c.id}/file`)}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 dark:border-white/10 dark:bg-slate-950/50 p-3.5 text-left text-xs space-y-1.5 hover:border-indigo-500/50 transition-colors cursor-pointer"
              >
                <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {c.user_name}
                </div>
                <div className="text-slate-400">
                  {new Date(c.submitted_at).toLocaleTimeString()}
                </div>
                {!c.on_time && (
                  <span className="inline-block rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                    late
                  </span>
                )}
                {c.note && (
                  <div className="text-slate-600 dark:text-slate-400 line-clamp-2">{c.note}</div>
                )}
                <div className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400 pt-1">
                  View photo
                  <ExternalLink className="h-3 w-3" />
                </div>
              </motion.button>
            ))}
          </div>

          {grid.data.missing.length > 0 && (
            <p className="text-xs text-slate-500 pt-1">
              Missing: <span className="text-slate-700 dark:text-slate-300">{grid.data.missing.join(', ')}</span>
            </p>
          )}
        </div>
      )}
    </div>
  )
}