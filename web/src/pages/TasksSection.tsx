import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, apiForm, type OrgMember, type TaskItem } from '../lib/api'

interface Props {
  orgId: string
  isPmOrAdmin: boolean
}

export function TasksSection({ orgId, isPmOrAdmin }: Props) {
  const qc = useQueryClient()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium')
  const [proofType, setProofType] = useState<'any' | 'text' | 'photo' | 'camera' | 'none'>('any')
  const [isOpen, setIsOpen] = useState(true)
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  // Submission state per assignment
  const [submittingId, setSubmittingId] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)

  const tasks = useQuery({
    queryKey: ['tasks', orgId],
    queryFn: () => api<TaskItem[]>(`/orgs/${orgId}/tasks`),
  })

  const members = useQuery({
    queryKey: ['members', orgId],
    queryFn: () => api<OrgMember[]>(`/orgs/${orgId}/members`),
    enabled: isPmOrAdmin,
  })

  const createTask = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          priority,
          proof_type: proofType,
          is_open: isOpen,
          assignee_ids: selectedIds,
        }),
      }),
    onSuccess: () => {
      setTitle('')
      setDescription('')
      setSelectedIds([])
      qc.invalidateQueries({ queryKey: ['tasks', orgId] })
    },
  })

  const claimTask = useMutation({
    mutationFn: (taskId: string) => api(`/orgs/${orgId}/tasks/${taskId}/claim`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks', orgId] }),
  })

  const startAssignment = useMutation({
    mutationFn: (assignmentId: string) => api(`/assignments/${assignmentId}/start`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks', orgId] }),
  })

  const deleteTask = useMutation({
    mutationFn: (taskId: string) => api(`/orgs/${orgId}/tasks/${taskId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks', orgId] }),
  })

  async function handleSubmitProof(task: TaskItem) {
    if (!task.my_assignment) return
    setError(null)
    try {
      const form = new FormData()
      form.append('note', note)
      if (file) form.append('file', file)

      if (task.proof_type === 'camera') {
        const ct = await api<{ token: string }>(
          `/assignments/${task.my_assignment.id}/capture-token`,
          { method: 'POST' },
        )
        form.append('capture_token', ct.token)
      }

      await apiForm(`/assignments/${task.my_assignment.id}/submissions`, form)
      setSubmittingId(null)
      setNote('')
      setFile(null)
      qc.invalidateQueries({ queryKey: ['tasks', orgId] })
      qc.invalidateQueries({ queryKey: ['review', orgId] })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function toggleAssignee(uid: string) {
    setSelectedIds((prev) => (prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]))
  }

  return (
    <div className="space-y-6">
      {isPmOrAdmin && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4">
          <h2 className="font-medium">Create Task</h2>
          <div className="grid gap-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task title (e.g. Submit weekly study log)"
              className="rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
            />
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Details / instructions (optional)"
              rows={2}
              className="rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
            />
            <div className="flex flex-wrap gap-3 text-sm">
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'low' | 'medium' | 'high')}
                className="rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-1.5"
              >
                <option value="low">Priority: Low</option>
                <option value="medium">Priority: Medium</option>
                <option value="high">Priority: High</option>
              </select>
              <select
                value={proofType}
                onChange={(e) => setProofType(e.target.value as TaskItem['proof_type'])}
                className="rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-1.5"
              >
                <option value="any">Proof: Any (note or file)</option>
                <option value="text">Proof: Text only</option>
                <option value="photo">Proof: Photo upload</option>
                <option value="camera">Proof: Camera-only photo</option>
                <option value="none">Proof: None required</option>
              </select>
              <label className="flex items-center gap-2 text-zinc-300">
                <input type="checkbox" checked={isOpen} onChange={(e) => setIsOpen(e.target.checked)} />
                Open to claim
              </label>
            </div>

            {members.data && members.data.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {members.data.map((m) => (
                  <button
                    key={m.user_id}
                    type="button"
                    onClick={() => toggleAssignee(m.user_id)}
                    className={`rounded-full px-3 py-1 text-xs border cursor-pointer ${
                      selectedIds.includes(m.user_id)
                        ? 'bg-indigo-600 border-indigo-500 text-white'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                    }`}
                  >
                    {m.name} ({m.role})
                  </button>
                ))}
              </div>
            )}

            <button
              onClick={() => title.trim() && createTask.mutate()}
              disabled={createTask.isPending}
              className="w-fit rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 cursor-pointer"
            >
              {createTask.isPending ? 'Creating…' : 'Create Task'}
            </button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <h2 className="font-medium text-lg">Tasks</h2>
        {tasks.isLoading && <p className="text-sm text-zinc-400">Loading tasks…</p>}
        {tasks.data && tasks.data.length === 0 && (
          <p className="text-sm text-zinc-500">No tasks yet.</p>
        )}

        {tasks.data?.map((task) => {
          const mine = task.my_assignment
          const isOpenForm = submittingId === task.id

          return (
            <div key={task.id} className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-medium">{task.title}</h3>
                  {task.description && <p className="text-sm text-zinc-400 mt-1">{task.description}</p>}
                  <div className="flex gap-2 mt-2 text-xs text-zinc-400">
                    <span className="rounded bg-zinc-800 px-2 py-0.5">{task.priority}</span>
                    <span className="rounded bg-zinc-800 px-2 py-0.5">proof: {task.proof_type}</span>
                    {task.is_open && <span className="rounded bg-emerald-950 text-emerald-300 px-2 py-0.5">open</span>}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {mine && (
                    <span className="text-xs rounded-full bg-zinc-800 px-2.5 py-1 text-zinc-200">
                      {mine.status.replace('_', ' ')}
                    </span>
                  )}
                  {!mine && task.is_open && (
                    <button
                      onClick={() => claimTask.mutate(task.id)}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium hover:bg-indigo-500 cursor-pointer"
                    >
                      Claim
                    </button>
                  )}
                  {mine && (mine.status === 'not_started' || mine.status === 'needs_revision') && (
                    <button
                      onClick={() => startAssignment.mutate(mine.id)}
                      className="rounded-lg bg-zinc-800 px-3 py-1.5 text-xs hover:bg-zinc-700 cursor-pointer"
                    >
                      Start
                    </button>
                  )}
                  {mine && mine.status !== 'approved' && mine.status !== 'submitted' && (
                    <button
                      onClick={() => {
                        setSubmittingId(isOpenForm ? null : task.id)
                        setError(null)
                      }}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium hover:bg-indigo-500 cursor-pointer"
                    >
                      Submit Proof
                    </button>
                  )}
                  {isPmOrAdmin && (
                    <button
                      onClick={() => deleteTask.mutate(task.id)}
                      className="text-xs text-zinc-500 hover:text-red-400 cursor-pointer ml-1"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>

              {mine?.status === 'needs_revision' && mine.feedback && (
                <p className="text-xs text-amber-300 bg-amber-950/50 border border-amber-900 rounded-lg px-3 py-2">
                  Revision feedback: {mine.feedback}
                </p>
              )}

              {isOpenForm && (
                <div className="border-t border-zinc-800 pt-3 space-y-3">
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Add a note about what you completed…"
                    rows={2}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
                  />
                  {task.proof_type !== 'text' && task.proof_type !== 'none' && (
                    <input
                      type="file"
                      accept={task.proof_type === 'any' ? 'image/*,application/pdf' : 'image/*'}
                      capture={task.proof_type === 'camera' ? 'environment' : undefined}
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                      className="text-xs text-zinc-400"
                    />
                  )}
                  {error && <p className="text-xs text-red-400">{error}</p>}
                  <button
                    onClick={() => handleSubmitProof(task)}
                    className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-medium hover:bg-emerald-500 cursor-pointer"
                  >
                    Send Submission
                  </button>
                </div>
              )}

              {isPmOrAdmin && task.assignments && task.assignments.length > 0 && (
                <div className="border-t border-zinc-800 pt-2 flex flex-wrap gap-2 text-xs text-zinc-400">
                  {task.assignments.map((a) => (
                    <span key={a.id} className="rounded bg-zinc-950 border border-zinc-800 px-2 py-0.5">
                      {a.user_name}: <strong className="text-zinc-200">{a.status}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}