import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  Hand,
  Loader2,
  Play,
  Plus,
  Send,
  Trash2,
  Upload,
} from 'lucide-react'
import { useState } from 'react'
import { EASE_OUT, StaggerItem, StaggerList } from '../components/Motion'
import { api, apiForm, type OrgMember, type TaskItem } from '../lib/api'

interface Props {
  orgId: string
  isPmOrAdmin: boolean
}

const PRIORITY_STYLES: Record<TaskItem['priority'], string> = {
  high: 'border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-300',
  medium: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  low: 'border-slate-300/80 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400',
}

function statusBadgeStyle(status: string) {
  switch (status) {
    case 'approved':
      return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
    case 'submitted':
      return 'border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
    case 'in_progress':
      return 'border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300'
    case 'needs_revision':
      return 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300'
    default:
      return 'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
  }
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
  const [isSendingProof, setIsSendingProof] = useState(false)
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
    mutationFn: (assignmentId: string) =>
      api(`/assignments/${assignmentId}/start`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks', orgId] }),
  })

  const deleteTask = useMutation({
    mutationFn: (taskId: string) => api(`/orgs/${orgId}/tasks/${taskId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks', orgId] }),
  })

  async function handleSubmitProof(task: TaskItem) {
    if (!task.my_assignment || isSendingProof) return
    setError(null)
    setIsSendingProof(true)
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
    } finally {
      setIsSendingProof(false)
    }
  }

  function toggleAssignee(uid: string) {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    )
  }

  return (
    <div className="space-y-7">
      {isPmOrAdmin && (
        <div className="glass-card p-6 space-y-4">
          <div className="flex items-center gap-2">
            <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 ring-1 ring-indigo-500/20">
              <Plus className="h-4 w-4" />
            </div>
            <h2 className="font-semibold text-base tracking-tight">Create Task</h2>
          </div>

          <div className="grid gap-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task title (e.g. Submit weekly study log)"
              className="input-field"
            />
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Details / instructions (optional)"
              rows={2}
              className="input-field resize-none"
            />

            <div className="flex flex-wrap items-center gap-3 text-sm">
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'low' | 'medium' | 'high')}
                className="input-field py-2"
              >
                <option value="low">Priority: Low</option>
                <option value="medium">Priority: Medium</option>
                <option value="high">Priority: High</option>
              </select>
              <select
                value={proofType}
                onChange={(e) => setProofType(e.target.value as TaskItem['proof_type'])}
                className="input-field py-2"
              >
                <option value="any">Proof: Any (note or file)</option>
                <option value="text">Proof: Text only</option>
                <option value="photo">Proof: Photo upload</option>
                <option value="camera">Proof: Camera-only photo</option>
                <option value="none">Proof: None required</option>
              </select>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none px-1">
                <input
                  type="checkbox"
                  checked={isOpen}
                  onChange={(e) => setIsOpen(e.target.checked)}
                  className="h-4 w-4 rounded accent-indigo-600"
                />
                Open to claim
              </label>
            </div>

            {members.data && members.data.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  Assign to
                </p>
                <div className="flex flex-wrap gap-2">
                  {members.data.map((m) => {
                    const selected = selectedIds.includes(m.user_id)
                    return (
                      <button
                        key={m.user_id}
                        type="button"
                        onClick={() => toggleAssignee(m.user_id)}
                        className={`rounded-full px-3 py-1 text-xs font-medium border transition-all cursor-pointer ${
                          selected
                            ? 'bg-indigo-600 border-indigo-500 text-white shadow-sm shadow-indigo-600/25'
                            : 'border-slate-200 bg-white/80 text-slate-600 hover:border-indigo-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-white/25'
                        }`}
                      >
                        {m.name} ({m.role})
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="pt-1">
              <button
                onClick={() => title.trim() && createTask.mutate()}
                disabled={createTask.isPending || !title.trim()}
                className="btn-primary"
              >
                {createTask.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Creating…
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    Create Task
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-xl tracking-tight">Tasks</h2>
          {tasks.data && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tasks.data.length} {tasks.data.length === 1 ? 'task' : 'tasks'}
            </span>
          )}
        </div>

        {tasks.isLoading && (
          <div className="glass-card p-8 flex items-center justify-center gap-2.5 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
            Loading tasks…
          </div>
        )}

        {tasks.data && tasks.data.length === 0 && (
          <div className="glass-card p-10 text-center space-y-2">
            <CheckCircle2 className="h-8 w-8 mx-auto text-slate-400 dark:text-slate-600" />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No tasks yet</p>
            <p className="text-xs text-slate-500">
              {isPmOrAdmin ? 'Create your first chapter task above.' : 'New chapter tasks will appear here.'}
            </p>
          </div>
        )}

        {tasks.data && tasks.data.length > 0 && (
          <StaggerList className="space-y-3">
            {tasks.data.map((task) => {
              const mine = task.my_assignment
              const isOpenForm = submittingId === task.id

              return (
                <StaggerItem key={task.id}>
                  <div className="glass-card p-5 space-y-3.5 hover:border-indigo-500/25 dark:hover:border-white/20 transition-all">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="space-y-2 min-w-0">
                        <h3 className="font-semibold text-base tracking-tight">{task.title}</h3>
                        {task.description && (
                          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                            {task.description}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 font-medium capitalize ${PRIORITY_STYLES[task.priority]}`}
                          >
                            {task.priority}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100/80 px-2.5 py-0.5 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                            {task.proof_type === 'camera' ? (
                              <Camera className="h-3 w-3" />
                            ) : (
                              <FileText className="h-3 w-3" />
                            )}
                            proof: {task.proof_type}
                          </span>
                          {task.is_open && (
                            <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                              open to claim
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {mine && (
                          <span
                            className={`text-xs font-medium rounded-full border px-2.5 py-1 capitalize ${statusBadgeStyle(mine.status)}`}
                          >
                            {mine.status.replace('_', ' ')}
                          </span>
                        )}
                        {!mine && task.is_open && (
                          <button
                            onClick={() => claimTask.mutate(task.id)}
                            disabled={claimTask.isPending}
                            className="btn-primary px-3 py-1.5 text-xs"
                          >
                            <Hand className="h-3.5 w-3.5" />
                            Claim
                          </button>
                        )}
                        {mine &&
                          (mine.status === 'not_started' || mine.status === 'needs_revision') && (
                            <button
                              onClick={() => startAssignment.mutate(mine.id)}
                              disabled={startAssignment.isPending}
                              className="btn-secondary px-3 py-1.5 text-xs"
                            >
                              <Play className="h-3 w-3" />
                              Start
                            </button>
                          )}
                        {mine && mine.status !== 'approved' && mine.status !== 'submitted' && (
                          <button
                            onClick={() => {
                              setSubmittingId(isOpenForm ? null : task.id)
                              setError(null)
                            }}
                            className="btn-primary px-3 py-1.5 text-xs"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            {isOpenForm ? 'Cancel' : 'Submit Proof'}
                          </button>
                        )}
                        {isPmOrAdmin && (
                          <button
                            onClick={() => deleteTask.mutate(task.id)}
                            disabled={deleteTask.isPending}
                            title="Delete task"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {mine?.status === 'needs_revision' && mine.feedback && (
                      <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
                        <span>
                          <strong>Revision feedback:</strong> {mine.feedback}
                        </span>
                      </div>
                    )}

                    <AnimatePresence>
                      {isOpenForm && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.2, ease: EASE_OUT }}
                          className="overflow-hidden"
                        >
                          <div className="border-t border-slate-200/80 dark:border-white/10 pt-4 space-y-3">
                            <textarea
                              value={note}
                              onChange={(e) => setNote(e.target.value)}
                              placeholder="Add a note about what you completed…"
                              rows={2}
                              className="input-field w-full resize-none"
                            />
                            {task.proof_type !== 'text' && task.proof_type !== 'none' && (
                              <label className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-slate-50/70 dark:bg-white/[0.02] px-4 py-3 text-xs text-slate-600 dark:text-slate-300 cursor-pointer hover:border-indigo-400 transition-colors">
                                <span className="inline-flex items-center gap-2 truncate">
                                  <Upload className="h-4 w-4 text-indigo-500 shrink-0" />
                                  {file ? file.name : 'Choose proof file or take photo'}
                                </span>
                                <input
                                  type="file"
                                  accept={
                                    task.proof_type === 'any'
                                      ? 'image/*,application/pdf'
                                      : 'image/*'
                                  }
                                  capture={
                                    task.proof_type === 'camera' ? 'environment' : undefined
                                  }
                                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                                  className="sr-only"
                                />
                              </label>
                            )}
                            {error && (
                              <p className="text-xs text-rose-500 dark:text-rose-400">{error}</p>
                            )}
                            <button
                              onClick={() => handleSubmitProof(task)}
                              disabled={isSendingProof}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white shadow-sm shadow-emerald-600/25 hover:bg-emerald-500 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                            >
                              {isSendingProof ? (
                                <>
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  Sending…
                                </>
                              ) : (
                                <>
                                  <Send className="h-3.5 w-3.5" />
                                  Send Submission
                                </>
                              )}
                            </button>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {isPmOrAdmin && task.assignments && task.assignments.length > 0 && (
                      <div className="border-t border-slate-200/80 dark:border-white/10 pt-3 flex flex-wrap gap-2 text-xs">
                        {task.assignments.map((a) => (
                          <span
                            key={a.id}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
                          >
                            {a.user_name}:{' '}
                            <strong className="text-slate-900 dark:text-white capitalize">
                              {a.status.replace('_', ' ')}
                            </strong>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </StaggerItem>
              )
            })}
          </StaggerList>
        )}
      </div>
    </div>
  )
}