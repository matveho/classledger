import { useState } from 'react'
import { localDay, type ClassGroup, type Series } from '../../shared/model'
import { Check, Field, Footer, Modal, Select, uid, useUi, useRecordMenu } from './ui'

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export default function Classes({ recordLesson }: { recordLesson: (classId: string) => void }) {
  const { state, run, mutate, busy } = useUi()
  const recordMenu = useRecordMenu()
  const [value, setValue] = useState<ClassGroup | null>(null)
  const [schedule, setSchedule] = useState<Series | null>(null)
  const [weekly, setWeekly] = useState(false)
  const edit = (group: ClassGroup) => {
    const existing = state.series.find((s) => s.classId === group.id)
    setValue(structuredClone(group))
    setWeekly(!!existing)
    setSchedule(
      existing
        ? structuredClone(existing)
        : {
            id: uid(),
            classId: group.id,
            title: group.name,
            studentIds: group.studentIds,
            weekday: new Date().getDay(),
            time: '16:00',
            duration: 60,
            startDate: localDay(),
            endDate: '',
            active: true,
          },
    )
  }
  const set = <K extends SeriesKey>(key: K, next: Series[K]) =>
    setSchedule((old) => (old ? { ...old, [key]: next } : old))
  const remove = (group: ClassGroup) => {
    if (
      window.confirm('Are you sure you want to delete this class and its future scheduled lessons?')
    )
      run(async () => {
        await mutate({ type: 'deleteClass', id: group.id })
        setValue(null)
      })
  }
  const saved = value && state.classes.some((c) => c.id === value.id)
  return (
    <Modal
      title={value ? (saved ? 'Edit class' : 'New class') : 'Classes'}
      guard={!!value}
      onContextMenu={
        saved
          ? (e) =>
              recordMenu(
                e,
                { kind: 'class', id: value!.id, editing: true },
                { deleted: () => setValue(null) },
              )
          : undefined
      }
    >
      <div className="modal-body">
        {!value ? (
          <>
            <div className="toolbar right">
              <button onClick={() => edit({ id: uid(), name: '', studentIds: [] })}>
                New class
              </button>
            </div>
            {state.classes.length ? (
              state.classes.map((group) => {
                const s = state.series.find((s) => s.classId === group.id)
                return (
                  <div
                    className="record-row"
                    key={group.id}
                    onContextMenu={(e) =>
                      recordMenu(
                        e,
                        { kind: 'class', id: group.id },
                        { open: () => edit(group), record: () => recordLesson(group.id) },
                      )
                    }
                  >
                    <button className="list-row" onClick={() => edit(group)}>
                      <div>
                        <strong>{group.name}</strong>
                        <span>
                          {group.studentIds
                            .map((id) => state.students.find((s) => s.id === id)?.name)
                            .join(', ') || 'No students'}
                        </span>
                        {s ? (
                          <span>
                            {days[s.weekday]} · {s.time} · {s.duration} min
                            {s.active ? '' : ' · Paused'}
                          </span>
                        ) : null}
                      </div>
                    </button>
                    <button
                      className="text-button"
                      disabled={busy || !group.studentIds.length}
                      onClick={() => recordLesson(group.id)}
                    >
                      Record lesson
                    </button>
                    <button
                      className="text-button"
                      disabled={busy}
                      aria-label={`Delete class: ${group.name}`}
                      onClick={() => remove(group)}
                    >
                      Delete
                    </button>
                  </div>
                )
              })
            ) : (
              <p className="empty">
                Create a class to choose its students together when recording a lesson.
              </p>
            )}
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (
                !weekly &&
                state.series.some((s) => s.classId === value.id) &&
                !window.confirm('Remove the weekly schedule and its future scheduled lessons?')
              )
                return
              run(async () => {
                await mutate({
                  type: 'class',
                  value,
                  schedule:
                    weekly && schedule
                      ? { ...schedule, title: value.name, studentIds: value.studentIds }
                      : null,
                })
                setValue(null)
              })
            }}
          >
            <Field
              label="Class name"
              required
              maxLength={200}
              value={value.name}
              onChange={(e) => setValue({ ...value, name: e.target.value })}
            />
            <fieldset className="student-picker">
              <legend>Students</legend>
              {state.students
                .filter((s) => !s.archived || value.studentIds.includes(s.id))
                .map((s) => (
                  <Check
                    key={s.id}
                    label={s.name}
                    checked={value.studentIds.includes(s.id)}
                    onChange={(checked) =>
                      setValue({
                        ...value,
                        studentIds: checked
                          ? [...value.studentIds, s.id]
                          : value.studentIds.filter((id) => id !== s.id),
                      })
                    }
                  />
                ))}
            </fieldset>
            <Check label="Weekly schedule" checked={weekly} onChange={setWeekly} />
            {weekly && schedule ? (
              <>
                <div className="form-grid">
                  <Select
                    label="Day"
                    value={String(schedule.weekday)}
                    onChange={(v) => set('weekday', Number(v))}
                  >
                    {days.map((day, i) => (
                      <option key={day} value={i}>
                        {day}
                      </option>
                    ))}
                  </Select>
                  <Field
                    label="Time"
                    type="time"
                    required
                    value={schedule.time}
                    onChange={(e) => set('time', e.target.value)}
                  />
                  <Field
                    label="Duration (minutes)"
                    type="number"
                    min="5"
                    max="1440"
                    required
                    value={schedule.duration}
                    onChange={(e) => set('duration', Number(e.target.value))}
                  />
                  <Field
                    label="First date"
                    type="date"
                    min="2000-01-01"
                    required
                    value={schedule.startDate}
                    onChange={(e) => set('startDate', e.target.value)}
                  />
                  <Field
                    label="Last date (optional)"
                    type="date"
                    min={schedule.startDate}
                    value={schedule.endDate}
                    onChange={(e) => set('endDate', e.target.value)}
                  />
                </div>
                <Check
                  label="Paused"
                  checked={!schedule.active}
                  onChange={(v) => set('active', !v)}
                />
              </>
            ) : null}
            <Footer label="Save class">
              {saved ? (
                <button
                  className="danger text-button"
                  type="button"
                  disabled={busy}
                  onClick={() => remove(value)}
                >
                  Delete class
                </button>
              ) : null}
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
type SeriesKey = keyof Series
