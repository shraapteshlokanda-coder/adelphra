import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../lib/api'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

interface EventItem {
  id: string
  title: string
  description: string
  location: string
  event_type: string
  starts_at: string
  ends_at: string
  quorum_count: number | null
  yes_count: number
  quorum_met: boolean
  my_rsvp: string | null
}

interface AvailabilityRule {
  id?: string
  weekday: number
  start_minute: number
  end_minute: number
}

interface BestSlot {
  weekday: number
  start_minute: number
  end_minute: number
  available_count: number
  total_members: number
  missing: string[]
}

function fmtMinutes(m: number) {
  const h24 = Math.floor(m / 60)
  const mins = m % 60
  const period = h24 >= 12 ? 'PM' : 'AM'
  const h12 = h24 % 12 || 12
  return `${h12}:${mins.toString().padStart(2, '0')} ${period}`
}

function timeToMinutes(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export function ScheduleSection({ orgId, isPmOrAdmin }: { orgId: string; isPmOrAdmin: boolean }) {
  const qc = useQueryClient()

  // New event form (PM/Admin)
  const [title, setTitle] = useState('')
  const [location, setLocation] = useState('')
  const [eventType, setEventType] = useState('meeting')
  const [startsAt, setStartsAt] = useState('')
  const [endsAt, setEndsAt] = useState('')
  const [quorum, setQuorum] = useState('')

  // Add availability window form
  const [weekday, setWeekday] = useState(0)
  const [startTime, setStartTime] = useState('18:00')
  const [endTime, setEndTime] = useState('21:00')

  const events = useQuery({
    queryKey: ['events', orgId],
    queryFn: () => api<EventItem[]>(`/orgs/${orgId}/events`),
  })

  const myAvail = useQuery({
    queryKey: ['availability'],
    queryFn: () => api<AvailabilityRule[]>('/availability/me'),
  })

  const bestTimes = useQuery({
    queryKey: ['best-times', orgId],
    queryFn: () => api<BestSlot[]>(`/orgs/${orgId}/best-times?duration_minutes=60`),
  })

  const createEvent = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/events`, {
        method: 'POST',
        body: JSON.stringify({
          title,
          location,
          event_type: eventType,
          starts_at: new Date(startsAt).toISOString(),
          ends_at: new Date(endsAt).toISOString(),
          quorum_count: quorum ? Number(quorum) : null,
        }),
      }),
    onSuccess: () => {
      setTitle('')
      setLocation('')
      setStartsAt('')
      setEndsAt('')
      setQuorum('')
      qc.invalidateQueries({ queryKey: ['events', orgId] })
    },
  })

  const rsvp = useMutation({
    mutationFn: ({ eventId, status }: { eventId: string; status: 'yes' | 'maybe' | 'no' }) =>
      api(`/orgs/${orgId}/events/${eventId}/rsvp`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['events', orgId] }),
  })

  const deleteEvent = useMutation({
    mutationFn: (eventId: string) => api(`/orgs/${orgId}/events/${eventId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['events', orgId] }),
  })

  const saveAvailability = useMutation({
    mutationFn: (windows: AvailabilityRule[]) =>
      api('/availability/me', {
        method: 'PUT',
        body: JSON.stringify(
          windows.map(({ weekday: wd, start_minute, end_minute }) => ({
            weekday: wd,
            start_minute,
            end_minute,
          })),
        ),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['availability'] })
      qc.invalidateQueries({ queryKey: ['best-times', orgId] })
    },
  })

  function addWindow() {
    const start_minute = timeToMinutes(startTime)
    const end_minute = timeToMinutes(endTime)
    if (end_minute <= start_minute) return
    const next = [...(myAvail.data || []), { weekday, start_minute, end_minute }]
    saveAvailability.mutate(next)
  }

  function removeWindow(idx: number) {
    const next = (myAvail.data || []).filter((_, i) => i !== idx)
    saveAvailability.mutate(next)
  }

  return (
    <div className="space-y-8">
      {/* Unified Events */}
      <div className="space-y-4">
        <h2 className="font-medium text-lg">Events &amp; Meetings</h2>

        {isPmOrAdmin && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
            <h3 className="text-sm font-medium">Create Event</h3>
            <div className="grid sm:grid-cols-2 gap-3 text-sm">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Event title (e.g. Weekly Chapter)"
                className="rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2"
              />
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Location or Zoom link"
                className="rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2"
              />
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2"
              />
              <input
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                className="rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2"
              />
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
                className="rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2"
              >
                <option value="meeting">Meeting</option>
                <option value="study">Study</option>
                <option value="social">Social</option>
                <option value="other">Other</option>
              </select>
              <input
                type="number"
                min={1}
                value={quorum}
                onChange={(e) => setQuorum(e.target.value)}
                placeholder="Quorum needed (optional)"
                className="rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2"
              />
            </div>
            <button
              onClick={() => title.trim() && startsAt && endsAt && createEvent.mutate()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 cursor-pointer"
            >
              Add Event
            </button>
          </div>
        )}

        {events.data && events.data.length === 0 && (
          <p className="text-sm text-zinc-500">No upcoming events.</p>
        )}

        {events.data?.map((ev) => (
          <div key={ev.id} className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-medium">{ev.title}</h3>
                  <span className="text-xs rounded bg-zinc-800 px-2 py-0.5 text-zinc-300">
                    {ev.event_type}
                  </span>
                  {ev.quorum_count && (
                    <span
                      className={`text-xs rounded px-2 py-0.5 ${
                        ev.quorum_met
                          ? 'bg-emerald-950 text-emerald-300'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {ev.yes_count}/{ev.quorum_count} going
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 mt-1">
                  {new Date(ev.starts_at).toLocaleString()} – {new Date(ev.ends_at).toLocaleTimeString()}
                  {ev.location ? ` · ${ev.location}` : ''}
                </p>
              </div>
              {isPmOrAdmin && (
                <button
                  onClick={() => deleteEvent.mutate(ev.id)}
                  className="text-xs text-zinc-500 hover:text-red-400 cursor-pointer"
                >
                  Delete
                </button>
              )}
            </div>

            <div className="flex gap-2">
              {(['yes', 'maybe', 'no'] as const).map((choice) => (
                <button
                  key={choice}
                  onClick={() => rsvp.mutate({ eventId: ev.id, status: choice })}
                  className={`rounded-lg px-3 py-1 text-xs font-medium capitalize cursor-pointer border ${
                    ev.my_rsvp === choice
                      ? 'bg-indigo-600 border-indigo-500 text-white'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                  }`}
                >
                  {choice}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Availability & Best Times */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
          <h3 className="font-medium">My Weekly Availability</h3>
          <div className="flex flex-wrap gap-2 text-xs">
            <select
              value={weekday}
              onChange={(e) => setWeekday(Number(e.target.value))}
              className="rounded bg-zinc-950 border border-zinc-800 px-2 py-1.5"
            >
              {DAYS.map((d, i) => (
                <option key={d} value={i}>{d}</option>
              ))}
            </select>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="rounded bg-zinc-950 border border-zinc-800 px-2 py-1.5"
            />
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="rounded bg-zinc-950 border border-zinc-800 px-2 py-1.5"
            />
            <button
              onClick={addWindow}
              className="rounded bg-indigo-600 px-3 py-1.5 font-medium hover:bg-indigo-500 cursor-pointer"
            >
              Add
            </button>
          </div>

          <div className="space-y-1.5 text-xs">
            {myAvail.data?.map((w, idx) => (
              <div key={idx} className="flex justify-between items-center rounded bg-zinc-950 border border-zinc-800 px-3 py-2">
                <span>{DAYS[w.weekday]} {fmtMinutes(w.start_minute)} – {fmtMinutes(w.end_minute)}</span>
                <button onClick={() => removeWindow(idx)} className="text-zinc-500 hover:text-red-400 cursor-pointer">
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-3">
          <h3 className="font-medium">Best Meeting Times (1 hr)</h3>
          {bestTimes.data && bestTimes.data.length === 0 && (
            <p className="text-xs text-zinc-500">Add availability windows to find overlapping times.</p>
          )}
          <div className="space-y-2 text-xs">
            {bestTimes.data?.slice(0, 6).map((slot, i) => (
              <div key={i} className="rounded bg-zinc-950 border border-zinc-800 px-3 py-2">
                <div className="flex justify-between font-medium">
                  <span>{DAYS[slot.weekday]} {fmtMinutes(slot.start_minute)} – {fmtMinutes(slot.end_minute)}</span>
                  <span className="text-emerald-400">
                    {slot.available_count}/{slot.total_members} free
                  </span>
                </div>
                {slot.missing.length > 0 && (
                  <p className="text-zinc-500 mt-0.5">Missing: {slot.missing.join(', ')}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}