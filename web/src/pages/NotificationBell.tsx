import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, CheckCheck } from 'lucide-react'
import { useState } from 'react'
import { EASE_OUT } from '../components/Motion'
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
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white/70 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <motion.span
            initial={{ scale: 0.5 }}
            animate={{ scale: 1 }}
            className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-[18px] text-white text-center shadow-sm shadow-rose-500/40"
          >
            {unread > 9 ? '9+' : unread}
          </motion.span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              transition={{ duration: 0.18, ease: EASE_OUT }}
              className="absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-xl shadow-xl dark:border-white/10 dark:bg-slate-900/95 dark:shadow-[0_16px_48px_rgba(0,0,0,0.6)]"
            >
              <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/10 px-4 py-3">
                <span className="text-sm font-semibold">Notifications</span>
                {unread > 0 && (
                  <button
                    onClick={() => markAllRead.mutate()}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300 cursor-pointer"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
                {items.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-slate-500">
                    You're all caught up.
                  </p>
                ) : (
                  items.map((n) => (
                    <button
                      key={n.id}
                      onClick={() => handleClick(n)}
                      className={`w-full text-left px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer ${
                        n.read ? 'opacity-60' : ''
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {!n.read && (
                          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.8)]" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {n.title}
                          </p>
                          {n.body && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                              {n.body}
                            </p>
                          )}
                          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                            {timeAgo(n.created_at)}
                          </p>
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
              <div className="border-t border-slate-200/80 dark:border-white/10 px-4 py-3 bg-slate-50/70 dark:bg-white/[0.02]">
                <PushToggle />
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}