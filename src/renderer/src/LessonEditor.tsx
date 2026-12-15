import { useState } from 'react'
import {
  claimedPairs,
  formatDate,
  lessonHasEnded,
  localDay,
  type Lesson,
  type Participant,
  type State,
} from '../../shared/model'
import { Check, Field, Footer, Modal, Select, Textarea, uid, useUi, useRecordMenu } from './ui'

function participant(state: State, studentId: string): Participant {
  const student = state.students.find((s) => s.id === studentId)!
  const family = state.families.find((f) => f.id === student.familyId)!
  return {
    studentId,
    attendance: 'present',
    billable: true,
    rateCents: family.rateCents,
    rateType: family.rateType,
    progress: '',
    challenges: '',
    nextSteps: '',
    privateNotes: '',
  }
}

export function LessonEditor({ initial, classId = '' }: { initial?: Lesson; classId?: string }) {
  const recordMenu = useRecordMenu()
  const { state, run, mutate, close, busy } = useUi()
  const group = state.classes.find((c) => c.id === classId)
  const schedule = state.series.find((s) => s.classId === classId)
  const [lesson, setLesson] = useState<Lesson>(() =>
    initial
      ? structuredClone(initial)
      : {
          id: uid(),
          date: localDay(),
          time: schedule?.time || '16:00',
          duration: schedule?.duration || 60,
          status: 'completed',
          seriesId: '',
          classId,
          makeupFor: '',
          topic: group?.name || '',
          work: '',
          privateNotes: '',
          participants: group?.studentIds.map((id) => participant(state, id)) || [],
        },
  )
  const [statusChosen, setStatusChosen] = useState(false)
  // Recording a lesson after it ends implies completion unless the teacher chooses otherwise.
  // Re-evaluate on save as the class may end while this form is open.
  const recordingStatus = (): Lesson['status'] =>
    !statusChosen && lesson.status === 'scheduled' && lessonHasEnded(lesson)
      ? 'completed'
      : lesson.status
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
  const chooseClass = (id: string) => {
    const next = state.classes.find((c) => c.id === id)
    const previous = state.classes.find((c) => c.id === lesson.classId)
    const weekly = state.series.find((s) => s.classId === id)
    setLesson((l) => ({
      ...l,
      classId: id,
      topic: !l.topic || l.topic === previous?.name ? next?.name || '' : l.topic,
      time: !initial && weekly ? weekly.time : l.time,
      duration: !initial && weekly ? weekly.duration : l.duration,
      participants: next
        ? next.studentIds.map(
            (studentId) =>
              l.participants.find((p) => p.studentId === studentId) ||
              participant(state, studentId),
          )
        : l.participants,
    }))
  }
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
            await mutate({ type: 'lesson', value: { ...lesson, status: recordingStatus() } })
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
          {state.classes.length ? (
            <Select
              label="Class"
              value={lesson.classId}
              disabled={locked || !!initial?.seriesId}
              onChange={chooseClass}
            >
              <option value="">No class</option>
              {state.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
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
              value={recordingStatus()}
              disabled={locked}
              onChange={(v) => {
                setStatusChosen(true)
                set('status', v as Lesson['status'])
              }}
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
