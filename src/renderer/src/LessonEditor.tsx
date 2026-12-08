import { useState } from 'react'
import {
  addDays,
  claimedPairs,
  formatDate,
  localDay,
  type Lesson,
  type Participant,
  type Series,
} from '../../shared/model'
import { Check, Field, Footer, Modal, Select, Textarea, uid, useUi, useRecordMenu } from './ui'

export function LessonEditor({ initial }: { initial?: Lesson }) {
  const recordMenu = useRecordMenu()
  const { state, run, mutate, close, busy } = useUi()
  const [lesson, setLesson] = useState<Lesson>(() =>
    initial
      ? structuredClone(initial)
      : {
          id: uid(),
          date: localDay(),
          time: '16:00',
          duration: 60,
          status: 'completed',
          seriesId: '',
          makeupFor: '',
          topic: '',
          work: '',
          privateNotes: '',
          participants: [],
        },
  )
  const set = <K extends keyof Lesson>(key: K, value: Lesson[K]) =>
    setLesson((l) => ({ ...l, [key]: value }))
  const update = (id: string, patch: Partial<Participant>) =>
    setLesson((l) => ({
      ...l,
      participants: l.participants.map((p) => (p.studentId === id ? { ...p, ...patch } : p)),
    }))
  const locked = lesson.participants.some((p) =>
    claimedPairs(state).has(`${lesson.id}:${p.studentId}`),
  )
  const toggle = (studentId: string, checked: boolean) => {
    const student = state.students.find((s) => s.id === studentId)!,
      f = state.families.find((f) => f.id === student.familyId)!
    set(
      'participants',
      checked
        ? [
            ...lesson.participants,
            {
              studentId,
              attendance: 'present',
              billable: true,
              rateCents: f.rateCents,
              rateType: f.rateType,
              progress: '',
              challenges: '',
              nextSteps: '',
              privateNotes: '',
            },
          ]
        : lesson.participants.filter((p) => p.studentId !== studentId),
    )
  }
  return (
    <Modal
      title={initial ? 'Edit lesson' : 'Record lesson'}
      wide
      onContextMenu={
        initial
          ? (e) =>
              recordMenu(e, { kind: 'lesson', id: initial.id, editing: true }, { deleted: close })
          : undefined
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => {
            await mutate({ type: 'lesson', value: lesson })
            close()
          })
        }}
      >
        <div className="modal-body">
          {locked ? (
            <p className="callout">
              This lesson is on an invoice. Its billing details are locked; teaching notes can still
              be edited.
            </p>
          ) : null}
          <div className="form-grid four">
            <Field
              label="Date"
              type="date"
              required
              value={lesson.date}
              disabled={locked}
              onChange={(e) => set('date', e.target.value)}
            />
            <Select
              label="Status"
              value={lesson.status}
              disabled={locked}
              onChange={(v) => set('status', v as Lesson['status'])}
            >
              <option value="completed">Completed</option>
              <option value="scheduled">Scheduled</option>
              <option value="cancelled">Cancelled</option>
            </Select>
            <Field
              label="Time"
              type="time"
              required
              value={lesson.time}
              onChange={(e) => set('time', e.target.value)}
            />
            <Field
              label="Duration (minutes)"
              type="number"
              min="5"
              max="1440"
              required
              value={lesson.duration}
              disabled={locked}
              onChange={(e) => set('duration', Number(e.target.value))}
            />
          </div>
          <fieldset className="student-picker">
            <legend>Students</legend>
            {state.students
              .filter((s) => !s.archived || lesson.participants.some((p) => p.studentId === s.id))
              .map((s) => (
                <Check
                  key={s.id}
                  label={s.name}
                  checked={lesson.participants.some((p) => p.studentId === s.id)}
                  disabled={locked}
                  onChange={(v) => toggle(s.id, v)}
                />
              ))}
          </fieldset>
          {!lesson.participants.length ? (
            <p className="hint">Select at least one student.</p>
          ) : null}
          <Field
            label="Topic / project"
            value={lesson.topic}
            maxLength={200}
            onChange={(e) => set('topic', e.target.value)}
          />
          <Textarea
            label="What we worked on"
            value={lesson.work}
            onChange={(v) => set('work', v)}
          />
          <Select
            label="Make-up for (optional)"
            value={lesson.makeupFor}
            onChange={(v) => set('makeupFor', v)}
          >
            <option value="">Not a make-up lesson</option>
            {state.lessons
              .filter(
                (l) =>
                  l.id !== lesson.id &&
                  (l.status === 'cancelled' ||
                    l.participants.some((p) => p.attendance !== 'present') ||
                    l.id === lesson.makeupFor),
              )
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {formatDate(l.date)} · {l.topic || 'Lesson'}
                </option>
              ))}
          </Select>
          {lesson.makeupFor ? (
            <p className="hint">
              Review the Billable setting below. A replacement for a prepaid lesson can be left
              unbilled.
            </p>
          ) : null}
          <details className="details-field">
            <summary>Private class notes</summary>
            <Textarea
              label="Only visible to you"
              value={lesson.privateNotes}
              onChange={(v) => set('privateNotes', v)}
            />
          </details>
          {lesson.participants.map((p) => (
            <details className="participant" key={p.studentId}>
              <summary>
                {state.students.find((s) => s.id === p.studentId)?.name} · Attendance & progress
              </summary>
              <div className="form-grid">
                <Select
                  label="Attendance"
                  value={p.attendance}
                  onChange={(v) =>
                    update(p.studentId, {
                      attendance: v as Participant['attendance'],
                      ...(!locked && v !== 'present' ? { billable: false } : {}),
                    })
                  }
                >
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="excused">Excused</option>
                </Select>
                <Check
                  label="Billable"
                  checked={p.billable}
                  disabled={locked}
                  onChange={(v) => update(p.studentId, { billable: v })}
                />
              </div>
              <div className="form-grid">
                <Textarea
                  label="Progress / independence"
                  value={p.progress}
                  onChange={(v) => update(p.studentId, { progress: v })}
                />
                <Textarea
                  label="Needs more practice"
                  value={p.challenges}
                  onChange={(v) => update(p.studentId, { challenges: v })}
                />
              </div>
              <Textarea
                label="Next steps"
                rows={2}
                value={p.nextSteps}
                onChange={(v) => update(p.studentId, { nextSteps: v })}
              />
              <details className="details-field">
                <summary>Private student notes</summary>
                <Textarea
                  label={`Private notes for ${state.students.find((s) => s.id === p.studentId)?.name}`}
                  value={p.privateNotes}
                  onChange={(v) => update(p.studentId, { privateNotes: v })}
                />
              </details>
            </details>
          ))}
        </div>
        <Footer label="Save lesson">
          {initial ? (
            <button
              type="button"
              className="danger text-button"
              disabled={busy}
              onClick={() => {
                if (window.confirm('Are you sure you want to delete this lesson?'))
                  run(async () => {
                    await mutate({ type: 'deleteLesson', id: lesson.id })
                    close()
                  })
              }}
            >
              Delete lesson
            </button>
          ) : null}
        </Footer>
      </form>
    </Modal>
  )
}

export function ScheduleEditor() {
  const recordMenu = useRecordMenu()
  const { state, run, mutate, busy } = useUi(),
    [value, setValue] = useState<Series | null>(null)
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  const set = <K extends keyof Series>(key: K, v: Series[K]) =>
    setValue((old) => (old ? { ...old, [key]: v } : old))
  return (
    <Modal
      title="Weekly schedule"
      guard={!!value}
      onContextMenu={
        value && state.series.some((s) => s.id === value.id)
          ? (e) =>
              recordMenu(
                e,
                { kind: 'series', id: value.id, editing: true },
                { deleted: () => setValue(null) },
              )
          : undefined
      }
    >
      <div className="modal-body">
        {!value ? (
          <>
            <div className="toolbar right">
              <button
                onClick={() =>
                  setValue({
                    id: uid(),
                    title: 'Programming',
                    weekday: new Date().getDay(),
                    time: '16:00',
                    duration: 60,
                    startDate: localDay(),
                    endDate: '',
                    studentIds: state.students.filter((s) => !s.archived).map((s) => s.id),
                    active: true,
                  })
                }
              >
                Add weekly class
              </button>
            </div>
            {state.series.length ? (
              state.series.map((s) => (
                <div
                  className="record-row"
                  key={s.id}
                  onContextMenu={(e) =>
                    recordMenu(
                      e,
                      { kind: 'series', id: s.id },
                      { open: () => setValue(structuredClone(s)) },
                    )
                  }
                >
                  <button className="list-row" onClick={() => setValue(structuredClone(s))}>
                    <div>
                      <strong>{s.title}</strong>
                      <span>
                        {days[s.weekday]} · {s.time} · {s.duration} min
                      </span>
                      <span>
                        {s.studentIds
                          .map((id) => state.students.find((s) => s.id === id)?.name)
                          .join(', ')}
                      </span>
                    </div>
                    <span className="tag">{s.active ? 'Active' : 'Stopped'}</span>
                  </button>
                  <button
                    className="text-button"
                    disabled={busy}
                    aria-label={`Delete weekly class: ${s.title}`}
                    onClick={() => {
                      if (
                        window.confirm(
                          'Are you sure you want to delete this weekly class and its future scheduled lessons?',
                        )
                      )
                        run(async () => {
                          await mutate({ type: 'deleteSeries', id: s.id })
                        })
                    }}
                  >
                    Delete
                  </button>
                </div>
              ))
            ) : (
              <p className="empty">Add a recurring class to have lessons appear automatically.</p>
            )}
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              run(async () => {
                await mutate({ type: 'series', value })
                setValue(null)
              })
            }}
          >
            <Field
              label="Class name"
              required
              value={value.title}
              onChange={(e) => set('title', e.target.value)}
            />
            <div className="form-grid">
              <Select
                label="Day"
                value={String(value.weekday)}
                onChange={(v) => set('weekday', Number(v))}
              >
                {days.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </Select>
              <Field
                label="Time"
                type="time"
                required
                value={value.time}
                onChange={(e) => set('time', e.target.value)}
              />
              <Field
                label="Duration (minutes)"
                type="number"
                min="5"
                max="1440"
                required
                value={value.duration}
                onChange={(e) => set('duration', Number(e.target.value))}
              />
              <Field
                label="First date"
                type="date"
                min="2000-01-01"
                required
                value={value.startDate}
                onChange={(e) => set('startDate', e.target.value)}
              />
              <Field
                label="Last date (optional)"
                type="date"
                value={value.endDate}
                onChange={(e) => set('endDate', e.target.value)}
              />
            </div>
            <fieldset className="student-picker">
              <legend>Students</legend>
              {state.students
                .filter((s) => !s.archived || value.studentIds.includes(s.id))
                .map((s) => (
                  <Check
                    key={s.id}
                    label={s.name}
                    checked={value.studentIds.includes(s.id)}
                    onChange={(v) =>
                      set(
                        'studentIds',
                        v
                          ? [...value.studentIds, s.id]
                          : value.studentIds.filter((id) => id !== s.id),
                      )
                    }
                  />
                ))}
            </fieldset>
            <Check label="Active" checked={value.active} onChange={(v) => set('active', v)} />
            <p className="hint">
              Upcoming lessons are created four weeks ahead. Changes update future scheduled
              lessons; completed lessons keep their history.
            </p>
            <Footer label="Save schedule">
              <button type="button" onClick={() => setValue(null)}>
                Back
              </button>
            </Footer>
          </form>
        )}
      </div>
    </Modal>
  )
}
