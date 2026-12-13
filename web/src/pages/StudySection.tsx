import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api, apiForm } from '../lib/api'

interface StudyMe {
  total_minutes: number
  active: { id: string; subject: string; paused: boolean; elapsed_seconds: number } | null
  history: { id: string; subject: string; minutes: number; ended_at: string }[]
}

interface RoomResponse {
  room: {
    id: string
    title: string
    location: string
    quorum_min: number
    quorum_met: boolean
    joined: boolean
    checkins_count: number
    participants: { user_id: string; name: string }[]
    messages: { id: string; user_name: string; body: string; created_at: string }[]
  } | null
}

function fmtClock(sec: number) {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return [h, m, s].map((v) => v.toString().padStart(2, '0')).join(':')
}

export function StudySection({ orgId }: { orgId: string }) {
  const qc = useQueryClient()
  const [subject, setSubject] = useState('')
  const [tick, setTick] = useState(0)

  // Group study room form
  const [roomTitle, setRoomTitle] = useState('Library Study Session')
  const [roomLocation, setRoomLocation] = useState('')
  const [chatText, setChatText] = useState('')

  const myStudy = useQuery({
    queryKey: ['study-me', orgId],
    queryFn: () => api<StudyMe>(`/orgs/${orgId}/study/me`),
  })

  const roomQuery = useQuery({
    queryKey: ['study-room', orgId],
    queryFn: () => api<RoomResponse>(`/orgs/${orgId}/study/room`),
    refetchInterval: 5000,
  })

    useEffect(() => {
    if (!myStudy.data?.active || myStudy.data.active.paused) return
    const id = setInterval(() => setTick((t) => t + 1), 1000)
    return () => clearInterval(id)
  }, [myStudy.data?.active])

  const startTimer = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/study/start`, {
        method: 'POST',
        body: JSON.stringify({ subject: subject.trim() || 'General' }),
      }),
    onSuccess: () => {
      setSubject('')
      setTick(0)
      qc.invalidateQueries({ queryKey: ['study-me', orgId] })
    },
  })

  const timerAction = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'pause' | 'resume' | 'end' }) =>
      api(`/study/${id}/${action}`, { method: 'POST' }),
    onSuccess: () => {
      setTick(0)
      qc.invalidateQueries({ queryKey: ['study-me', orgId] })
    },
  })

  const openRoom = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/study/room`, {
        method: 'POST',
        body: JSON.stringify({ title: roomTitle, location: roomLocation, quorum_min: 3 }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['study-room', orgId] }),
  })

  const roomAction = useMutation({
    mutationFn: ({ roomId, action }: { roomId: string; action: 'join' | 'leave' | 'end' }) =>
      api(`/study/rooms/${roomId}/${action}`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['study-room', orgId] }),
  })

  const sendMessage = useMutation({
    mutationFn: ({ roomId, body }: { roomId: string; body: string }) =>
      api(`/study/rooms/${roomId}/messages`, { method: 'POST', body: JSON.stringify({ body }) }),
    onSuccess: () => {
      setChatText('')
      qc.invalidateQueries({ queryKey: ['study-room', orgId] })
    },
  })

  async function uploadCheckIn(roomId: string, file: File) {
    const form = new FormData()
    form.append('file', file)
    await apiForm(`/study/rooms/${roomId}/checkins`, form)
    qc.invalidateQueries({ queryKey: ['study-room', orgId] })
  }

  const active = myStudy.data?.active
  const room = roomQuery.data?.room

  return (
    <div className="space-y-8">
      {/* Personal Timer */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-medium text-lg">Personal Study Timer</h2>
          <span className="text-xs text-zinc-400">Total logged: {myStudy.data?.total_minutes ?? 0} min</span>
        </div>

        {active ? (
          <div className="space-y-4">
            <div className="text-4xl font-mono font-semibold tracking-wider">
              {fmtClock(active.elapsed_seconds + (active.paused ? 0 : tick))}
            </div>
            <p className="text-sm text-zinc-400">
              Studying: <span className="text-zinc-200">{active.subject}</span>
              {active.paused && ' (paused)'}
            </p>
            <div className="flex gap-2">
              {active.paused ? (
                <button
                  onClick={() => timerAction.mutate({ id: active.id, action: 'resume' })}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium cursor-pointer"
                >
                  Resume
                </button>
              ) : (
                <button
                  onClick={() => timerAction.mutate({ id: active.id, action: 'pause' })}
                  className="rounded-lg bg-zinc-800 px-4 py-2 text-sm font-medium cursor-pointer"
                >
                  Pause
                </button>
              )}
              <button
                onClick={() => timerAction.mutate({ id: active.id, action: 'end' })}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium cursor-pointer"
              >
                End &amp; Save
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="What are you studying? (e.g. Organic Chem)"
              className="flex-1 rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
            />
            <button
              onClick={() => startTimer.mutate()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 cursor-pointer"
            >
              Start Timer
            </button>
          </div>
        )}
      </div>

      {/* Group Study Room */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-4">
        <h2 className="font-medium text-lg">Group Study Room</h2>

        {!room ? (
          <div className="space-y-3">
            <p className="text-sm text-zinc-400">No active chapter study room right now. Open one:</p>
            <div className="grid sm:grid-cols-2 gap-2 text-sm">
              <input
                value={roomTitle}
                onChange={(e) => setRoomTitle(e.target.value)}
                placeholder="Room title"
                className="rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2"
              />
              <input
                value={roomLocation}
                onChange={(e) => setRoomLocation(e.target.value)}
                placeholder="Location (e.g. Alexander Library 3F)"
                className="rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2"
              />
            </div>
            <button
              onClick={() => openRoom.mutate()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 cursor-pointer"
            >
              Open Study Room
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-medium">{room.title}</h3>
                  <span
                    className={`text-xs rounded px-2 py-0.5 ${
                      room.quorum_met
                        ? 'bg-emerald-950 text-emerald-300'
                        : 'bg-amber-950 text-amber-300'
                    }`}
                  >
                    {room.participants.length}/{room.quorum_min} quorum
                  </span>
                </div>
                {room.location && <p className="text-xs text-zinc-400 mt-0.5">{room.location}</p>}
              </div>
              <div className="flex gap-2 text-xs">
                {room.joined ? (
                  <button
                    onClick={() => roomAction.mutate({ roomId: room.id, action: 'leave' })}
                    className="rounded-lg bg-zinc-800 px-3 py-1.5 cursor-pointer"
                  >
                    Leave
                  </button>
                ) : (
                  <button
                    onClick={() => roomAction.mutate({ roomId: room.id, action: 'join' })}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 cursor-pointer"
                  >
                    Join Room
                  </button>
                )}
                <button
                  onClick={() => roomAction.mutate({ roomId: room.id, action: 'end' })}
                  className="rounded-lg bg-zinc-800 text-red-400 px-3 py-1.5 cursor-pointer"
                >
                  End Room
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs">
              {room.participants.map((p) => (
                <span key={p.user_id} className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-zinc-200">
                  {p.name}
                </span>
              ))}
            </div>

            <div className="flex items-center justify-between rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs">
              <span className="text-zinc-400">Photo check-ins logged: {room.checkins_count}</span>
              <label className="text-indigo-400 hover:underline cursor-pointer">
                Upload Check-In Photo
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) uploadCheckIn(room.id, f)
                  }}
                />
              </label>
            </div>

            {/* Room Chat */}
            <div className="rounded-lg bg-zinc-950 border border-zinc-800 p-3 space-y-2 max-h-56 overflow-y-auto text-sm">
              {room.messages.length === 0 && (
                <p className="text-xs text-zinc-500">No messages yet.</p>
              )}
              {room.messages.map((m) => (
                <div key={m.id}>
                  <span className="font-medium text-indigo-400">{m.user_name}: </span>
                  <span className="text-zinc-200">{m.body}</span>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && chatText.trim()) {
                    sendMessage.mutate({ roomId: room.id, body: chatText.trim() })
                  }
                }}
                placeholder="Message the study room…"
                className="flex-1 rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
              />
              <button
                onClick={() => chatText.trim() && sendMessage.mutate({ roomId: room.id, body: chatText.trim() })}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium cursor-pointer"
              >
                Send
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}