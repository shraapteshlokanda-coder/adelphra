import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'

const supported =
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

async function getSubscription() {
  const reg = await navigator.serviceWorker.ready
  return reg.pushManager.getSubscription()
}

export function PushToggle() {
  const qc = useQueryClient()

  const current = useQuery({
    queryKey: ['push-subscription'],
    queryFn: async () => Boolean(await getSubscription()),
    enabled: supported,
  })

  const enable = useMutation({
    mutationFn: async () => {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') throw new Error('Notifications are blocked in your browser settings')
      const { enabled, public_key } = await api<{ enabled: boolean; public_key: string }>('/push/public-key')
      if (!enabled) throw new Error('Push is not set up on the server yet')
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(public_key),
      })
      await api('/push/subscribe', { method: 'POST', body: JSON.stringify(sub.toJSON()) })
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['push-subscription'] }),
  })

  const disable = useMutation({
    mutationFn: async () => {
      const sub = await getSubscription()
      if (!sub) return
      await api('/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) })
      await sub.unsubscribe()
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['push-subscription'] }),
  })

  const test = useMutation({
    mutationFn: () => api('/push/test', { method: 'POST' }),
  })

  if (!supported) {
    return (
      <p className="text-xs text-zinc-500">
        Phone notifications aren't supported here. On iPhone, add Adelphra to your Home Screen first.
      </p>
    )
  }

  const isOn = current.data === true
  const busy = enable.isPending || disable.isPending
  const error = (enable.error || disable.error) as Error | null

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-400">Phone notifications</span>
        <div className="flex gap-2">
          {isOn && (
            <button
              onClick={() => test.mutate()}
              disabled={test.isPending}
              className="text-xs text-zinc-400 hover:text-white cursor-pointer disabled:opacity-50"
            >
              Test
            </button>
          )}
          <button
            onClick={() => (isOn ? disable.mutate() : enable.mutate())}
            disabled={busy}
            className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-50 ${
              isOn ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700' : 'bg-indigo-600 text-white hover:bg-indigo-500'
            }`}
          >
            {busy ? '…' : isOn ? 'Turn off' : 'Turn on'}
          </button>
        </div>
      </div>
      {error && <p className="text-xs text-rose-400">{error.message}</p>}
    </div>
  )
}