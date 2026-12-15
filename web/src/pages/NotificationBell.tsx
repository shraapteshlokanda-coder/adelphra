import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../lib/api'
import { PushToggle } from './PushToggle'

interface NotificationItem {
  id: string
  kind: string
  title: string
  body: string
  link_tab: string
  read: boolean
  created_at: string
}

interface NotificationsResponse {
  unread_count: number
  items: NotificationItem[]
}

function timeAgo(iso: string) {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime())
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

export function NotificationBell({
  orgId,
  onNavigate,
}: {
  orgId: string
  onNavigate: (tab: string) => void
}) {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)

  const notifications = useQuery({
    queryKey: ['notifications', orgId],
    queryFn: () => api<NotificationsResponse>(`/orgs/${orgId}/notifications`),
    refetchInterval: 30000,
  })

  const markRead = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications', orgId] }),
  })

  const markAllRead = useMutation({
    mutationFn: () => api(`/orgs/${orgId}/notifications/read-all`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications', orgId] }),
  })

  const unread = notifications.data?.unread_count ?? 0
  const items = notifications.data?.items ?? []

  function handleClick(n: NotificationItem) {
    if (!n.read) markRead.mutate(n.id)
    if (n.link_tab) onNavigate(n.link_tab)
    setOpen(false)
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        className="relative rounded-lg p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          className="h-5 w-5"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0"
          />
        </svg>
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] rounded-full bg-rose-600 px-1 text-[10px] font-semibold leading-[18px] text-white text-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          {/* invisible backdrop: clicking anywhere outside closes the dropdown */}
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-20 mt-2 w-80 rounded-xl border border-zinc-800 bg-zinc-900 shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
              <span className="text-sm font-medium">Notifications</span>
              {unread > 0 && (
                <button
                  onClick={() => markAllRead.mutate()}
                  className="text-xs text-indigo-400 hover:text-indigo-300 cursor-pointer"
                >
                  Mark all read
                </button>
              )}
            </div>
            <div className="max-h-96 overflow-y-auto">
              {items.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-zinc-500">You're all caught up.</p>
              ) : (
                items.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => handleClick(n)}
                    className={`w-full text-left px-4 py-3 border-b border-zinc-800/60 last:border-0 hover:bg-zinc-800/60 cursor-pointer ${
                      n.read ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-500" />}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-zinc-100 truncate">{n.title}</p>
                        {n.body && <p className="text-xs text-zinc-400 line-clamp-2 mt-0.5">{n.body}</p>}
                        <p className="text-[11px] text-zinc-500 mt-1">{timeAgo(n.created_at)}</p>
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
            <div className="border-t border-zinc-800 px-4 py-3">
              <PushToggle />
            </div>
          </div>
        </>
      )}
    </div>
  )
}