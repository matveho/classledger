import { useState } from 'react'
import { Plus, Pencil } from 'lucide-react'
import { type Family, type Student } from '../../shared/model'
import { Check, Field, Footer, Modal, Select, centsFrom, uid, useUi, useRecordMenu } from './ui'

export default function People() {
  const recordMenu = useRecordMenu()
  const { state, run, mutate, busy } = useUi()
  const [family, setFamily] = useState<Family | null>(null),
    [student, setStudent] = useState<Student | null>(null),
    [emails, setEmails] = useState('')
  const newFamily = () => {
    setStudent(null)
    setFamily({
      id: uid(),
      name: '',
      parentName: '',
      email: '',
      rateCents: 0,
      rateType: 'hour',
      billing: 'monthly',
      termsDays: 14,
    })
  }
  return (
    <Modal
      title="Students & families"
      guard={!!family || !!student}
      onContextMenu={(e) => {
        if (family && state.families.some((f) => f.id === family.id))
          recordMenu(
            e,
            { kind: 'family', id: family.id, editing: true },
            { deleted: () => setFamily(null) },
          )
        else if (student && state.students.some((s) => s.id === student.id))
          recordMenu(
            e,
            { kind: 'student', id: student.id, editing: true },
            { deleted: () => setStudent(null) },
          )
      }}
    >
      <div className="modal-body">
        {!family && !student ? (
          <>
            <div className="toolbar right">
              <button onClick={newFamily}>
                <Plus size={16} /> Add family
              </button>
            </div>
            {state.families.length ? (
              state.families.map((f) => (
                <section
                  className="person-group"
                  key={f.id}
                  onContextMenu={(e) =>
                    recordMenu(e, { kind: 'family', id: f.id }, { open: () => setFamily({ ...f }) })
                  }
                >
                  <div className="section-head">
                    <div>
                      <h3>{f.name}</h3>
                      <p className="muted">
                        {[f.parentName, f.email].filter(Boolean).join(' · ') ||
                          'No parent contact added'}
                      </p>
                    </div>
                    <button
                      className="icon-button"
                      aria-label={`Edit ${f.name}`}
                      onClick={() => setFamily({ ...f })}
                    >
                      <Pencil size={16} />
                    </button>
                  </div>
                  {state.students
                    .filter((s) => s.familyId === f.id)
                    .map((s) => (
                      <div
                        className="student-row"
                        key={s.id}
                        onContextMenu={(e) =>
                          recordMenu(
                            e,
                            { kind: 'student', id: s.id },
                            {
                              open: () => {
                                setStudent({ ...s })
                                setEmails(s.emails.join(', '))
                              },
                            },
                          )
                        }
                      >
                        <span>
                          {s.name}
                          {s.archived ? <span className="tag">Archived</span> : null}
                        </span>
                        <div className="toolbar">
                          <button
                            className="text-button"
                            onClick={() => {
                              setStudent({ ...s })
                              setEmails(s.emails.join(', '))
                            }}
                          >
                            Edit
                          </button>
                          <button
                            className="text-button"
                            disabled={busy}
                            aria-label={`Delete student: ${s.name}`}
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Are you sure you want to delete ${s.name} and their lesson history? Saved documents will remain.`,
                                )
                              )
                                run(async () => {
                                  await mutate({ type: 'deleteStudent', id: s.id })
                                })
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  <button
                    className="text-button"
                    onClick={() => {
                      setStudent({
                        id: uid(),
                        familyId: f.id,
                        name: '',
                        archived: false,
                        phone: '',
                        discord: '',
                        emails: [],
                      })
                      setEmails('')
                    }}
                  >
                    <Plus size={15} /> Add student
                  </button>
                </section>
              ))
            ) : (
              <div className="empty">
                <p>Add a family, then the students you teach.</p>
                <button className="primary" onClick={newFamily}>
                  Add family
                </button>
              </div>
            )}
          </>
        ) : null}
        {family ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              run(async () => {
                await mutate({ type: 'family', value: family })
                setFamily(null)
              })
            }}
          >
            <div className="form-grid">
              <Field
                label="Family name"
                required
                value={family.name}
                onChange={(e) => setFamily({ ...family, name: e.target.value })}
              />
              <Field
                label="Parent / contact name"
                value={family.parentName}
                onChange={(e) => setFamily({ ...family, parentName: e.target.value })}
              />
              <Field
                label="Parent email"
                type="email"
                value={family.email}
                onChange={(e) => setFamily({ ...family, email: e.target.value })}
              />
              <Field
                label={`Rate (${state.settings.currency})`}
                type="number"
                min="0"
                max="1000000"
                step="0.01"
                value={family.rateCents / 100}
                onChange={(e) => setFamily({ ...family, rateCents: centsFrom(e.target.value) })}
              />
              <Select
                label="Charge per student"
                value={family.rateType}
                onChange={(v) => setFamily({ ...family, rateType: v as Family['rateType'] })}
              >
                <option value="hour">Per hour</option>
                <option value="lesson">Per lesson</option>
              </Select>
              <Select
                label="Invoice frequency"
                value={family.billing}
                onChange={(v) => setFamily({ ...family, billing: v as Family['billing'] })}
              >
                <option value="monthly">Monthly</option>
                <option value="per_lesson">After each lesson</option>
              </Select>
              <Field
                label="Payment due after (days)"
                type="number"
                min="0"
                max="365"
                required
                value={family.termsDays}
                onChange={(e) => setFamily({ ...family, termsDays: Number(e.target.value) })}
              />
            </div>
            <p className="hint">
              Rate changes apply to newly added lessons. Existing lessons keep their recorded rates.
            </p>
            <Footer label="Save family">
              {state.families.some((f) => f.id === family.id) ? (
                <button
                  type="button"
                  className="danger text-button"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Are you sure you want to delete ${family.name}, its students, and their lesson history? Saved documents will remain.`,
                      )
                    )
                      run(async () => {
                        await mutate({ type: 'deleteFamily', id: family.id })
                        setFamily(null)
                      })
                  }}
                >
                  Delete family
                </button>
              ) : null}
              <button type="button" onClick={() => setFamily(null)}>
                Back
              </button>
            </Footer>
          </form>
        ) : null}
        {student ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              run(async () => {
                await mutate({
                  type: 'student',
                  value: {
                    ...student,
                    emails: [
                      ...new Set(
                        emails
                          .split(/[,;\n]/)
                          .map((v) => v.trim())
                          .filter(Boolean),
                      ),
                    ],
                  },
                })
                setStudent(null)
              })
            }}
          >
            <Field
              label="Student name"
              required
              value={student.name}
              onChange={(e) => setStudent({ ...student, name: e.target.value })}
            />
            <Select
              label="Family"
              value={student.familyId}
              onChange={(v) => setStudent({ ...student, familyId: v })}
            >
              {state.families.map((f) => (
                <option value={f.id} key={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
            <div className="form-grid">
              <Field
                label="Phone number"
                type="tel"
                value={student.phone}
                onChange={(e) => setStudent({ ...student, phone: e.target.value })}
              />
              <Field
                label="Discord handle"
                value={student.discord}
                onChange={(e) => setStudent({ ...student, discord: e.target.value })}
              />
            </div>
            <Field
              label="Student emails (comma-separated)"
              type="email"
              multiple
              value={emails}
              onChange={(e) => setEmails(e.target.value)}
            />
            <Check
              label="Archive student (keep their history)"
              checked={student.archived}
              onChange={(v) => setStudent({ ...student, archived: v })}
            />
            <Footer label="Save student">
              <button type="button" onClick={() => setStudent(null)}>
                Back
              </button>
            </Footer>
          </form>
        ) : null}
      </div>
    </Modal>
  )
}
