import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Clock3,
  FileText,
  Plus,
  Settings as SettingsIcon,
  Users,
} from 'lucide-react'
import {
  addDays,
  balance,
  formatDate,
  localDay,
  money,
  monthRange,
  pendingTasks,
  linkedInvoice,
  type Command,
  type Lesson,
  type State,
  type Task,
} from '../../shared/model'
import { UiContext, useRecordMenu } from './ui'
import People from './People'
import { LessonEditor } from './LessonEditor'
import Classes from './Classes'
import { DocumentEditor, GenerateDocument } from './Documents'
import Settings from './Settings'
import { useUpdates } from './Updates'

type View =
  | { kind: 'people' | 'classes' | 'settings' }
  | { kind: 'lesson'; initial?: Lesson; classId?: string }
  | { kind: 'document'; id: string }
  | {
      kind: 'generate'
      type: 'report' | 'invoice' | 'reportInvoice'
      targetId?: string
      from?: string
      to?: string
    }

export default function App() {
  const update = useUpdates()
  const updating =
    update.startup || update.status === 'downloading' || update.status === 'installing'
  const [state, setState] = useState<State | null>(null),
    [view, setView] = useState<View | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('')
  const [month, setMonth] = useState(localDay().slice(0, 7)),
    [studentFilter, setStudentFilter] = useState(''),
    [allTasks, setAllTasks] = useState(false),
    [showVoided, setShowVoided] = useState(false),
    [clock, setClock] = useState(() => new Date())
  const refresh = useCallback(() => {
    window.ledger
      .state()
      .then(setState)
      .catch((e) => setError(String(e.message)))
  }, [])
  useEffect(() => {
    if (state && studentFilter && !state.students.some((s) => s.id === studentFilter))
      setStudentFilter('')
  }, [state, studentFilter])
  useEffect(() => {
    refresh()
    const off = window.ledger.onChanged(refresh)
    const timer = setInterval(() => setClock(new Date()), 30000)
    return () => {
      off()
      clearInterval(timer)
    }
  }, [refresh])
  const open = (v: View) => {
    setError('')
    setMessage('')
    setView(v)
  }
  const close = () => {
    setView(null)
    setError('')
    setMessage('')
  }
  const run = async (work: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await work()
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
          : 'The action could not be completed.',
      )
    } finally {
      setBusy(false)
    }
  }
  const mutate = async (c: Command) => {
    const next = await window.ledger.mutate(c)
    setState(next)
    return next
  }
  const recordMenu = useRecordMenu({ state: state!, busy, run, mutate, notice: setMessage })
  if (!state)
    return (
      <main className="loading">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button onClick={refresh}>Try again</button>
          </>
        ) : (
          <p>Opening ClassLedger…</p>
        )}
      </main>
    )
  const [from, to] = monthRange(month + '-01'),
    tasks = pendingTasks(state, clock)
  const sleeping = pendingTasks({ ...state, snoozes: {} }, clock).filter(
    (t) => state.snoozes[t.key] && new Date(state.snoozes[t.key]) > clock,
  )
  const lessons = state.lessons
    .filter(
      (l) =>
        l.date >= from &&
        l.date <= to &&
        (!studentFilter || l.participants.some((p) => p.studentId === studentFilter)),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
  const documents = state.documents
    .filter(
      (d) =>
        (showVoided || !d.voidedAt) &&
        (!studentFilter ||
          (d.kind === 'report'
            ? d.studentId === studentFilter
            : d.items.some((i) => i.studentId === studentFilter))),
    )
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
  const onTask = (t: Task) => {
    if (t.kind === 'lesson')
      open({ kind: 'lesson', initial: state.lessons.find((l) => l.id === t.targetId) })
    else if (t.kind === 'report' || t.kind === 'invoice')
      open({ kind: 'generate', type: t.kind, targetId: t.targetId, from: t.from, to: t.to })
    else open({ kind: 'document', id: t.targetId })
  }
  const changeMonth = (n: number) => {
    const d = new Date(month + '-01T12:00:00')
    d.setMonth(d.getMonth() + n)
    setMonth(localDay(d).slice(0, 7))
  }
  const recordClass = (classId: string) => {
    const scheduled = state.lessons.find(
      (l) => l.classId === classId && l.date === localDay() && l.status === 'scheduled',
    )
    open({
      kind: 'lesson',
      classId,
      initial: scheduled ? { ...scheduled, status: 'completed' } : undefined,
    })
  }
  return (
    <UiContext value={{ state, busy, error, message, run, mutate, close, notice: setMessage }}>
      {update.startup ||
      ['available', 'downloading', 'installing', 'error'].includes(update.status) ? (
        <div className="update-banner" role="status">
          <span>
            {update.status === 'downloading'
              ? `Updating to ${update.version} · ${update.percent}% · ClassLedger will restart automatically`
              : update.status === 'installing'
                ? 'Restarting ClassLedger…'
                : update.status === 'error'
                  ? update.error
                  : update.startup
                    ? 'Checking for updates…'
                    : `ClassLedger ${update.version} is available`}
          </span>
          {update.status === 'available' && !update.startup ? (
            <button
              disabled={busy || !!view}
              onClick={() => {
                void window.ledger.installUpdate()
              }}
            >
              Update & restart
            </button>
          ) : null}
          {update.status === 'error' ? (
            <button
              disabled={busy}
              onClick={() => {
                void window.ledger.checkUpdate()
              }}
            >
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
      <main className="workspace" inert={updating}>
        <header className="app-header">
          <h1>
            Ready for class
            {state.settings.teacherName.trim()
              ? `, ${state.settings.teacherName.trim().split(/\s+/)[0]}`
              : ''}
            ?
          </h1>
          <div className="toolbar">
            <button onClick={() => open({ kind: 'people' })}>
              <Users size={17} /> Students
            </button>
            <button onClick={() => open({ kind: 'classes' })}>
              <CalendarDays size={17} /> Classes
            </button>
            <button
              aria-label="Settings"
              title="Settings"
              onClick={() => open({ kind: 'settings' })}
            >
              Settings
            </button>
            <button
              className="primary"
              onClick={() => open(state.students.length ? { kind: 'lesson' } : { kind: 'people' })}
            >
              <Plus size={17} /> Record lesson
            </button>
          </div>
        </header>
        {error && !view ? (
          <div className="error" role="alert">
            {error}
          </div>
        ) : null}
        {message && !view ? (
          <div className="success" role="status">
            {message}
          </div>
        ) : null}
        {!state.settings.teacherName ? (
          <div className="setup-note">
            <span>Add your name and payment details for reports and invoices.</span>
            <button className="text-button" onClick={() => open({ kind: 'settings' })}>
              Set up documents
            </button>
          </div>
        ) : null}
        {tasks.length ? (
          <section className="follow-ups" aria-label="Pending work">
            <div className="section-head">
              <h2>
                To finish <span className="count">{tasks.length}</span>
              </h2>
              {tasks.length > 4 ? (
                <button className="text-button" onClick={() => setAllTasks(!allTasks)}>
                  {allTasks ? 'Show fewer' : `Show all ${tasks.length}`}
                </button>
              ) : null}
            </div>
            <div className="task-list">
              {(allTasks ? tasks : tasks.slice(0, 4)).map((t) => (
                <div className="task" key={t.key}>
                  <button className="task-action" onClick={() => onTask(t)}>
                    <span>{t.label}</span>
                    <span className="muted">{t.detail}</span>
                  </button>
                  <button
                    className="icon-button"
                    title="Snooze until tomorrow"
                    aria-label={`Snooze ${t.label}: ${t.detail}`}
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await mutate({
                          type: 'snooze',
                          key: t.key,
                          until: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
                        })
                      })
                    }
                  >
                    <Clock3 size={17} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        ) : null}
        {sleeping.length ? (
          <details className="snoozed">
            <summary>
              {sleeping.length} snoozed {sleeping.length === 1 ? 'reminder' : 'reminders'}
            </summary>
            {sleeping.map((t) => (
              <div className="task" key={t.key}>
                <span>
                  {t.label} · {t.detail}
                  <small>Until {new Date(state.snoozes[t.key]).toLocaleString()}</small>
                </span>
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await mutate({ type: 'snooze', key: t.key, until: new Date(0).toISOString() })
                    })
                  }
                >
                  Resume
                </button>
              </div>
            ))}
          </details>
        ) : null}
        <div className="workspace-filter">
          <label>
            <select
              aria-label="Filter by student"
              value={studentFilter}
              onChange={(e) => setStudentFilter(e.target.value)}
            >
              <option value="">All students</option>
              {state.students.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.name}
                  {s.archived ? ' (archived)' : ''}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="main-grid">
          <section className="panel lessons-panel">
            <div className="panel-head">
              <h2>Lessons</h2>
              <div className="month-picker">
                <button
                  className="icon-button"
                  aria-label="Previous month"
                  onClick={() => changeMonth(-1)}
                >
                  <ArrowLeft size={16} />
                </button>
                <input
                  type="month"
                  aria-label="Lesson month"
                  value={month}
                  onChange={(e) => {
                    if (e.target.value) setMonth(e.target.value)
                  }}
                />
                <button
                  className="icon-button"
                  aria-label="Next month"
                  onClick={() => changeMonth(1)}
                >
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
            {!lessons.length ? (
              <div className="empty">
                <CalendarDays size={26} />
                <p>
                  {state.students.length
                    ? 'No lessons recorded for this month.'
                    : 'Add your students to start recording lessons.'}
                </p>
                <button
                  onClick={() =>
                    open(state.students.length ? { kind: 'lesson' } : { kind: 'people' })
                  }
                >
                  {state.students.length ? 'Record lesson' : 'Add students'}
                </button>
              </div>
            ) : (
              <div className="lesson-list">
                {lessons.map((l) => (
                  <div
                    className="record-row"
                    key={l.id}
                    onContextMenu={(e) =>
                      recordMenu(
                        e,
                        { kind: 'lesson', id: l.id },
                        { open: () => open({ kind: 'lesson', initial: l }) },
                      )
                    }
                  >
                    <button
                      className={`lesson-row ${l.status === 'cancelled' ? 'cancelled' : ''}`}
                      onClick={() => open({ kind: 'lesson', initial: l })}
                    >
                      <div className="lesson-date">
                        <strong>{new Date(l.date + 'T12:00:00').getDate()}</strong>
                        <span>
                          {new Date(l.date + 'T12:00:00').toLocaleDateString('en-CA', {
                            weekday: 'short',
                          })}
                        </span>
                      </div>
                      <div className="lesson-info">
                        <strong>{l.topic || 'Programming lesson'}</strong>
                        <span>
                          {l.classId &&
                          state.classes.find((c) => c.id === l.classId)?.name !== l.topic
                            ? `${state.classes.find((c) => c.id === l.classId)?.name} · `
                            : ''}
                          {l.participants
                            .map((p) => state.students.find((s) => s.id === p.studentId)?.name)
                            .join(', ')}
                        </span>
                        <span>
                          {l.time} · {l.duration} min{l.makeupFor ? ' · Make-up' : ''}
                        </span>
                        <span className={`tag ${l.status === 'completed' ? 'good' : ''}`}>
                          {l.status === 'completed'
                            ? 'Completed'
                            : l.status === 'cancelled'
                              ? 'Cancelled'
                              : 'Scheduled'}
                        </span>
                      </div>
                    </button>
                    <button
                      className="text-button delete-record"
                      aria-label={`Delete lesson: ${l.topic || 'Programming lesson'}`}
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm('Are you sure you want to delete this lesson?'))
                          run(async () => {
                            await mutate({ type: 'deleteLesson', id: l.id })
                          })
                      }}
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="panel documents-panel">
            <div className="panel-head">
              <h2>Documents</h2>
              <div className="document-actions">
                <button
                  disabled={!state.students.length}
                  onClick={() =>
                    open({
                      kind: 'generate',
                      type: 'reportInvoice',
                      targetId: studentFilter || undefined,
                    })
                  }
                >
                  Report + invoice
                </button>
                <button
                  disabled={!state.students.length}
                  onClick={() =>
                    open({ kind: 'generate', type: 'report', targetId: studentFilter || undefined })
                  }
                >
                  <FileText size={16} /> Parent report
                </button>
                <button
                  disabled={!state.families.length}
                  onClick={() => open({ kind: 'generate', type: 'invoice' })}
                >
                  <Plus size={16} /> Invoice
                </button>
              </div>
            </div>
            {documents.length ? (
              <div className="document-list">
                {documents.map((d) => (
                  <div
                    className="record-row"
                    key={d.id}
                    onContextMenu={(e) =>
                      recordMenu(
                        e,
                        { kind: 'document', id: d.id },
                        { open: () => open({ kind: 'document', id: d.id }) },
                      )
                    }
                  >
                    <button
                      className="document-row"
                      onClick={() => open({ kind: 'document', id: d.id })}
                    >
                      <div>
                        <strong>
                          {d.kind === 'report'
                            ? `${d.studentName}${linkedInvoice(state, d) ? ' · Report + invoice' : ''}`
                            : d.number}
                        </strong>
                        <span>
                          {d.kind === 'report'
                            ? `${formatDate(d.from)} – ${formatDate(d.to)}`
                            : d.recipient.family}
                        </span>
                        {d.kind === 'invoice' ? (
                          <span>{money(balance(d), d.issuer.currency)} outstanding</span>
                        ) : null}
                      </div>
                      <span className={`tag ${d.sentAt ? 'good' : ''}`}>
                        {d.voidedAt
                          ? 'Void'
                          : d.kind === 'invoice' && balance(d) === 0
                            ? 'Paid'
                            : d.sentAt
                              ? 'Sent'
                              : 'Not sent'}
                      </span>
                    </button>
                    <button
                      className="text-button delete-record"
                      aria-label={`Delete ${d.kind}: ${d.title}`}
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm(`Are you sure you want to delete this ${d.kind}?`))
                          run(async () => {
                            await mutate({ type: 'deleteDocument', id: d.id })
                          })
                      }}
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty">Saved reports and invoices will appear here.</p>
            )}
            {state.documents.some((d) => d.voidedAt) ? (
              <label className="check archive-toggle">
                <input
                  type="checkbox"
                  checked={showVoided}
                  onChange={(e) => setShowVoided(e.target.checked)}
                />
                Show voided documents
              </label>
            ) : null}
          </section>
        </div>
      </main>
      {view?.kind === 'people' ? (
        <People />
      ) : view?.kind === 'lesson' ? (
        <LessonEditor initial={view.initial} classId={view.classId} />
      ) : view?.kind === 'classes' ? (
        <Classes recordLesson={recordClass} />
      ) : view?.kind === 'settings' ? (
        <Settings />
      ) : view?.kind === 'generate' ? (
        <GenerateDocument
          kind={view.type}
          targetId={view.targetId}
          from={view.from}
          to={view.to}
          onCreated={(id) => open({ kind: 'document', id })}
        />
      ) : view?.kind === 'document' && state.documents.some((d) => d.id === view.id) ? (
        <DocumentEditor key={view.id} id={view.id} />
      ) : null}
    </UiContext>
  )
}
