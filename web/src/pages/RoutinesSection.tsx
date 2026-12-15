import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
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
  checkins: { id: string; user_name: string; note: string; on_time: boolean; submitted_at: string }[]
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
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
      <h3 className="font-medium">Routine Timing (Admin)</h3>
      <div className="grid sm:grid-cols-2 gap-3 text-sm">
        <label className="space-y-1">
          <span className="text-xs text-zinc-400">GM due by</span>
          <input type="time" value={gmCutoff} onChange={(e) => { setGmCutoff(e.target.value); setSaved(false) }}
            className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2" />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-zinc-400">Today's GM code word (optional)</span>
          <input value={codeWord} onChange={(e) => { setCodeWord(e.target.value); setSaved(false) }}
            placeholder="e.g. pineapple"
            className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2" />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-zinc-400">BP window opens</span>
          <input type="time" value={bpStart} onChange={(e) => { setBpStart(e.target.value); setSaved(false) }}
            className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2" />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-zinc-400">BP window closes</span>
          <input type="time" value={bpEnd} onChange={(e) => { setBpEnd(e.target.value); setSaved(false) }}
            className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2" />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button onClick={() => save.mutate()}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 cursor-pointer">
          Save Timing
        </button>
        {saved && <span className="text-xs text-emerald-400">Saved</span>}
        {save.error && <span className="text-xs text-red-400">{(save.error as Error).message}</span>}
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
    mutationFn: () => api(`/orgs/${orgId}/gm`, { method: 'POST', body: JSON.stringify({ message: gmText }) }),
    onSuccess: () => {
      setGmText('')
      setError(null)
      qc.invalidateQueries({ queryKey: ['routines-today', orgId] })
      qc.invalidateQueries({ queryKey: ['gm-inbox', orgId] })
    },
    onError: (e) => setError((e as Error).message),
  })

  async function sendBp() {
    if (!bpFile) return
    setError(null)
    try {
      const form = new FormData()
      form.append('file', bpFile)
      form.append('note', bpNote)
      await apiForm(`/orgs/${orgId}/bp`, form)
      setBpFile(null)
      setBpNote('')
      qc.invalidateQueries({ queryKey: ['routines-today', orgId] })
      qc.invalidateQueries({ queryKey: ['bp-grid', orgId] })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const t = today.data

  return (
    <div className="space-y-6">
      {t && (
        <div className="grid md:grid-cols-2 gap-6">
          {/* GM */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-medium">Good Morning Check-In</h3>
              <span className="text-xs text-zinc-400">Due {fmtMinutes(t.settings.gm_cutoff_minute)}</span>
            </div>
            {t.gm.submitted ? (
              <div className="space-y-2">
                <span className={`text-xs rounded px-2 py-0.5 ${t.gm.on_time ? 'bg-emerald-950 text-emerald-300' : 'bg-amber-950 text-amber-300'}`}>
                  {t.gm.on_time ? 'Sent on time' : 'Sent late'}
                </span>
                <p className="text-sm text-zinc-300">{t.gm.message}</p>
              </div>
            ) : (
              <>
                {t.settings.gm_code_word_required && (
                  <p className="text-xs text-zinc-400">Include today's code word in your message.</p>
                )}
                <textarea value={gmText} onChange={(e) => setGmText(e.target.value)} rows={3}
                  placeholder="GM brothers! Today I'm working on…"
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm" />
                <button onClick={() => gmText.trim() && sendGm.mutate()}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 cursor-pointer">
                  Send GM
                </button>
              </>
            )}
          </div>

          {/* BP */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-medium">BP Photo Check-In</h3>
              <span className="text-xs text-zinc-400">
                {fmtMinutes(t.settings.bp_start_minute)} – {fmtMinutes(t.settings.bp_end_minute)}
              </span>
            </div>
            {t.bp.submitted ? (
              <span className={`text-xs rounded px-2 py-0.5 ${t.bp.on_time ? 'bg-emerald-950 text-emerald-300' : 'bg-amber-950 text-amber-300'}`}>
                {t.bp.on_time ? 'Checked in on time' : 'Checked in late'}
              </span>
            ) : t.now_minute < t.settings.bp_start_minute ? (
              <p className="text-sm text-zinc-500">Opens at {fmtMinutes(t.settings.bp_start_minute)}.</p>
            ) : (
              <>
                <input type="file" accept="image/*" capture="environment"
                  onChange={(e) => setBpFile(e.target.files?.[0] ?? null)}
                  className="text-xs text-zinc-400" />
                <input value={bpNote} onChange={(e) => setBpNote(e.target.value)}
                  placeholder="Optional note"
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm" />
                <button onClick={sendBp} disabled={!bpFile}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 disabled:opacity-40 cursor-pointer">
                  Submit Photo
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-400">{error}</p>}

      {isPmOrAdmin && settings.data && (
        <SettingsForm key={JSON.stringify(settings.data)} orgId={orgId} initial={settings.data} />
      )}

      {isPmOrAdmin && inbox.data && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-3">
          <h3 className="font-medium">GM Inbox · {inbox.data.day_key}</h3>
          {inbox.data.checkins.length === 0 && <p className="text-xs text-zinc-500">No GMs yet today.</p>}
          {inbox.data.checkins.map((c) => (
            <div key={c.id} className="rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm space-y-1">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-medium text-zinc-200">{c.user_name}</span>
                <span className="text-zinc-500">{new Date(c.submitted_at).toLocaleTimeString()}</span>
                {!c.on_time && <span className="rounded bg-amber-950 text-amber-300 px-1.5">late</span>}
                {!c.code_word_matched && <span className="rounded bg-red-950 text-red-300 px-1.5">no code word</span>}
              </div>
              <p className="text-zinc-300">{c.message}</p>
            </div>
          ))}
          {inbox.data.missing.length > 0 && (
            <p className="text-xs text-zinc-500">Missing: {inbox.data.missing.join(', ')}</p>
          )}
        </div>
      )}

      {isPmOrAdmin && grid.data && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-3">
          <h3 className="font-medium">BP Photo Grid · {grid.data.day_key}</h3>
          {grid.data.checkins.length === 0 && <p className="text-xs text-zinc-500">No BP photos yet today.</p>}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {grid.data.checkins.map((c) => (
              <button key={c.id} onClick={() => openAuthedFile(`/bp/${c.id}/file`)}
                className="rounded-lg bg-zinc-950 border border-zinc-800 p-3 text-left text-xs space-y-1 hover:border-indigo-500 cursor-pointer">
                <div className="font-medium text-zinc-200">{c.user_name}</div>
                <div className="text-zinc-500">{new Date(c.submitted_at).toLocaleTimeString()}</div>
                {!c.on_time && <span className="rounded bg-amber-950 text-amber-300 px-1.5">late</span>}
                {c.note && <div className="text-zinc-400">{c.note}</div>}
                <div className="text-indigo-400">View photo</div>
              </button>
            ))}
          </div>
          {grid.data.missing.length > 0 && (
            <p className="text-xs text-zinc-500">Missing: {grid.data.missing.join(', ')}</p>
          )}
        </div>
      )}
    </div>
  )
}