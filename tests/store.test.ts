import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Store } from '../src/main/store'
import {
  addDays,
  balance,
  localDay,
  lessonHasEnded,
  pendingTasks,
  previousMonth,
  linkedInvoice,
  reportInvoicePlan,
  studentCc,
  stateSchema,
  invoiceItems,
  type Invoice,
  type Lesson,
  type Report,
  type State,
} from '../src/shared/model'
import { documentHtml, emailText } from '../src/shared/documents'

function fixture(t: { after: (fn: () => void) => void }) {
  const path = mkdtempSync(join(tmpdir(), 'classledger-test-')),
    store = new Store(path)
  t.after(() => {
    try {
      store.close()
    } catch {}
    rmSync(path, { recursive: true, force: true })
  })
  store.mutate({
    type: 'settings',
    value: {
      ...store.get().settings,
      teacherName: 'Alex Tutor',
      email: 'alex@example.com',
      paymentInstructions: 'Please pay by e-transfer.',
      taxPercent: 5,
    },
  })
  store.mutate({
    type: 'family',
    value: {
      id: 'family',
      name: 'Rivera family',
      parentName: 'Sam Rivera',
      email: 'sam@example.com',
      rateCents: 4500,
      rateType: 'hour',
      billing: 'monthly',
      termsDays: 14,
    },
  })
  store.mutate({
    type: 'student',
    value: { id: 'student', familyId: 'family', name: 'Jordan Rivera', archived: false },
  })
  return { store, path }
}

test('lesson completion and reminders use the full duration, including across midnight', (t) => {
  const { store } = fixture(t)
  const scheduled = {
    ...lesson(),
    date: '2026-12-14',
    time: '23:30',
    duration: 90,
    status: 'scheduled' as const,
  }
  store.mutate({ type: 'lesson', value: scheduled })
  for (const [now, ended] of [
    ['2026-12-14T23:29:00', false],
    ['2026-12-15T00:59:59', false],
    ['2026-12-15T01:00:00', true],
  ] as const) {
    assert.equal(lessonHasEnded(scheduled, new Date(now)), ended)
    assert.equal(
      pendingTasks(store.get(), new Date(now)).some((t) => t.key === 'lesson:lesson'),
      ended,
    )
  }
})

test('class rosters are reusable without a schedule and reject missing or duplicate students', (t) => {
  const { store } = fixture(t)
  const value = { id: 'class', name: 'Python club', studentIds: ['student'] }
  store.mutate({ type: 'class', value, schedule: null })
  assert.deepEqual(store.get().classes, [value])
  assert.equal(store.get().lessons.length, 0)
  const before = store.get()
  for (const studentIds of [['missing'], ['student', 'student']]) {
    assert.throws(
      () => store.mutate({ type: 'class', value: { ...value, studentIds }, schedule: null }),
      /Invalid class students/,
    )
    assert.deepEqual(store.get(), before)
  }
})

test('class edits update future schedules, preserve completed attendance and documents, and delete cleanly', (t) => {
  const { store } = fixture(t)
  const value = { id: 'class', name: 'Python club', studentIds: ['student'] }
  const schedule = {
    id: 'weekly',
    classId: 'class',
    title: value.name,
    studentIds: value.studentIds,
    weekday: new Date().getDay(),
    time: '16:00',
    duration: 60,
    startDate: localDay(),
    endDate: '',
    active: true,
  }
  store.mutate({ type: 'class', value, schedule })
  const completed = {
    ...store.get().lessons[0],
    status: 'completed' as const,
    work: 'Shared practice',
    privateNotes: 'Private',
  }
  store.mutate({ type: 'lesson', value: completed })
  store.mutate({
    type: 'reportInvoice',
    studentId: 'student',
    from: completed.date,
    to: completed.date,
    message: 'Hello',
    creditCents: 0,
    notes: '',
    dueDate: addDays(completed.date, 14),
  })
  const saved = store.get().documents
  store.mutate({
    type: 'student',
    value: { id: 'second', familyId: 'family', name: 'Second student', archived: false },
  })
  store.mutate({
    type: 'class',
    value: { ...value, name: 'Robotics', studentIds: ['student', 'second'] },
    schedule: { ...schedule, time: '17:00' },
  })
  const state = store.get()
  assert.deepEqual(
    state.lessons.find((l) => l.id === completed.id),
    { ...completed, scheduleCancelled: false },
  )
  assert.ok(
    state.lessons
      .filter((l) => l.status === 'scheduled')
      .every((l) => l.classId === value.id && l.participants.length === 2 && l.time === '17:00'),
  )
  assert.deepEqual(state.documents, saved)
  store.mutate({ type: 'deleteClass', id: value.id })
  assert.equal(store.get().classes.length, 0)
  assert.equal(store.get().series.length, 0)
  assert.equal(store.get().lessons.length, 1)
  assert.equal(store.get().lessons[0].classId, '')
  assert.equal(store.get().lessons[0].seriesId, '')
  assert.deepEqual(store.get().documents, saved)
  assert.equal(store.materialize().lessons.length, 1)
})

test('removing a schedule retains its class and deleting the last student leaves an editable empty group', (t) => {
  const { store } = fixture(t)
  const value = { id: 'class', name: 'Python club', studentIds: ['student'] }
  const schedule = {
    id: 'weekly',
    title: value.name,
    studentIds: value.studentIds,
    weekday: new Date().getDay(),
    time: '16:00',
    duration: 60,
    startDate: localDay(),
    endDate: '',
    active: true,
  }
  store.mutate({ type: 'class', value, schedule })
  store.mutate({ type: 'class', value, schedule: null })
  assert.equal(store.get().classes.length, 1)
  assert.equal(store.get().series.length + store.get().lessons.length, 0)
  store.mutate({ type: 'class', value, schedule })
  store.mutate({ type: 'deleteStudent', id: 'student' })
  assert.deepEqual(store.get().classes[0].studentIds, [])
  assert.equal(store.get().series.length + store.get().lessons.length, 0)
  store.mutate({ type: 'deleteClass', id: value.id })
  assert.equal(store.get().classes.length, 0)
})

test('legacy schedules migrate on startup and restore without changing lesson history', (t) => {
  const { store, path } = fixture(t)
  store.mutate({
    type: 'series',
    value: {
      id: 'weekly',
      title: 'Original class',
      weekday: new Date().getDay(),
      time: '16:00',
      duration: 60,
      startDate: localDay(),
      endDate: '',
      studentIds: ['student'],
      active: true,
    },
  })
  const original = store.get()
  const legacy = JSON.parse(JSON.stringify(original))
  delete legacy.classes
  legacy.series.forEach((s: { classId?: string }) => delete s.classId)
  legacy.lessons.forEach((l: { classId?: string }) => delete l.classId)
  const oldBackup = join(path, 'legacy.sqlite')
  store.backup(oldBackup)
  const db = new DatabaseSync(oldBackup)
  db.prepare('UPDATE ledger SET json=? WHERE id=1').run(JSON.stringify(legacy))
  db.close()
  store.restore(oldBackup)
  assert.deepEqual(store.get(), original)
  assert.deepEqual(store.materialize(), original)
  store.close()
  const current = new DatabaseSync(join(path, 'classledger.sqlite'))
  current.prepare('UPDATE ledger SET json=? WHERE id=1').run(JSON.stringify(legacy))
  current.close()
  const reopened = new Store(path)
  try {
    assert.deepEqual(reopened.get(), original)
  } finally {
    reopened.close()
  }
})
function lesson(id = 'lesson', date = '2026-11-06'): Lesson {
  return {
    id,
    date,
    time: '16:00',
    duration: 90,
    status: 'completed',
    seriesId: '',
    classId: '',
    makeupFor: '',
    topic: 'Genetic algorithms',
    work: 'Built a population simulator and compared mutation rates.',
    privateNotes: 'CLASS_SECRET',
    participants: [
      {
        studentId: 'student',
        attendance: 'present',
        billable: true,
        rateCents: 4500,
        rateType: 'hour',
        progress: 'Explained selection independently.',
        challenges: 'Tracing nested loops.',
        nextSteps: 'Compare two fitness functions.',
        privateNotes: 'STUDENT_SECRET',
      },
    ],
  }
}
function invoice(store: Store, creditCents = 0): Invoice {
  return store
    .mutate({
      type: 'invoice',
      familyId: 'family',
      from: '2026-11-01',
      to: '2026-11-30',
      dueDate: '2026-12-15',
      creditCents,
      notes: 'November lessons',
    })
    .documents.at(-1) as Invoice
}

test('persists records through reopening the database', (t) => {
  const { store, path } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  store.close()
  const reopened = new Store(path)
  assert.equal(reopened.get().lessons[0].work, lesson().work)
  reopened.close()
})
test('prorates hourly rates, subtracts credits before tax, and records partial payments', (t) => {
  const { store } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  const d = invoice(store, 750)
  assert.equal(d.items[0].amountCents, 6750)
  assert.equal(d.taxCents, 300)
  assert.equal(d.totalCents, 6300)
  const state = store.mutate({
    type: 'payment',
    id: d.id,
    amountCents: 2000,
    date: '2026-12-01',
    note: 'first transfer',
  })
  assert.equal(balance(state.documents[0] as Invoice), 4300)
  assert.throws(
    () =>
      store.mutate({ type: 'payment', id: d.id, amountCents: 4301, date: '2026-12-01', note: '' }),
    /exceeds/,
  )
  assert.equal(balance(store.get().documents[0] as Invoice), 4300)
})
test('prevents duplicate invoices and releases claims only after voiding', (t) => {
  const { store } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  const first = invoice(store)
  assert.throws(() => invoice(store), /No uninvoiced/)
  assert.equal(store.get().nextInvoice, 2)
  assert.throws(
    () => store.mutate({ type: 'lesson', value: { ...lesson(), duration: 120 } }),
    /on an invoice/,
  )
  store.mutate({ type: 'lesson', value: { ...lesson(), work: 'Updated teaching notes.' } })
  store.mutate({ type: 'void', id: first.id, reason: 'Incorrect recipient details' })
  const second = invoice(store)
  assert.equal(second.number, 'CL-0002')
  assert.equal(store.get().documents.length, 2)
})
test('credits cannot exceed charges and failures roll back numbering', (t) => {
  const { store } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  assert.throws(() => invoice(store, 6751), /Credit/)
  assert.equal(store.get().nextInvoice, 1)
  assert.equal(store.get().documents.length, 0)
})
test('cancelled lessons are not billed and make-ups retain independent billing', (t) => {
  const { store } = fixture(t)
  store.mutate({ type: 'lesson', value: { ...lesson(), status: 'cancelled' } })
  const makeup = { ...lesson('makeup', '2026-11-13'), makeupFor: 'lesson' }
  makeup.participants[0].billable = false
  store.mutate({ type: 'lesson', value: makeup })
  assert.throws(() => invoice(store), /No uninvoiced/)
  makeup.participants[0].billable = true
  store.mutate({ type: 'lesson', value: makeup })
  assert.equal(invoice(store).items.length, 1)
})
test('reports preserve personal messages, exclude private notes, and escape HTML', (t) => {
  const { store } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  const d = store.mutate({
    type: 'report',
    studentId: 'student',
    from: '2026-11-01',
    to: '2026-11-30',
    message: 'Hello Sam,\n\nA great month of independent work. <script>alert(1)</script>',
  }).documents[0] as Report
  const html = documentHtml(d)
  assert.match(html, /Hello Sam/)
  assert.match(html, /&lt;script&gt;/)
  assert.doesNotMatch(html, /<script>|CLASS_SECRET|STUDENT_SECRET/)
  assert.match(html, /Explained selection independently/)
  assert.match(emailText(d), /sam@example.com/)
  assert.throws(
    () =>
      store.mutate({ type: 'report', studentId: 'student', from: d.from, to: d.to, message: '' }),
    /already exists/,
  )
  store.exported(d.id)
  assert.ok(store.get().documents[0].exportedAt)
  assert.equal(store.get().documents[0].sentAt, '')
  store.mutate({
    type: 'editReport',
    id: d.id,
    message: 'Updated message',
    summary: d.summary,
    progress: d.progress,
    nextSteps: d.nextSteps,
  })
  assert.equal(store.get().documents[0].exportedAt, '')
  store.mutate({ type: 'sent', id: d.id, sent: true })
  assert.throws(
    () =>
      store.mutate({
        type: 'editReport',
        id: d.id,
        message: '',
        summary: '',
        progress: '',
        nextSteps: '',
      }),
    /unsent/,
  )
})
test('report reminders start in the following month and respect the configured day', (t) => {
  const { store } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  store.mutate({ type: 'settings', value: { ...store.get().settings, reportDay: 5 } })
  assert.equal(
    pendingTasks(store.get(), new Date('2026-11-29T12:00:00')).filter((t) => t.kind === 'report')
      .length,
    0,
  )
  assert.equal(
    pendingTasks(store.get(), new Date('2026-12-04T12:00:00')).filter((t) => t.kind === 'report')
      .length,
    0,
  )
  assert.equal(
    pendingTasks(store.get(), new Date('2026-12-05T12:00:00')).filter((t) => t.kind === 'report')
      .length,
    1,
  )
  store.mutate({
    type: 'report',
    studentId: 'student',
    from: '2026-11-01',
    to: '2026-11-30',
    message: '',
  })
  const tasks = pendingTasks(store.get(), new Date('2026-12-05T12:00:00'))
  assert.equal(tasks.filter((t) => t.kind === 'report').length, 0)
  assert.equal(tasks.filter((t) => t.kind === 'send').length, 1)
})
test('snoozed tasks survive reopening and return after expiry', (t) => {
  const { store, path } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  const now = new Date('2026-12-07T12:00:00'),
    task = pendingTasks(store.get(), now).find((t) => t.kind === 'report')!
  store.mutate({ type: 'snooze', key: task.key, until: '2026-12-08T23:59:00.000Z' })
  store.close()
  const again = new Store(path)
  assert.ok(!pendingTasks(again.get(), now).some((t) => t.key === task.key))
  assert.ok(
    pendingTasks(again.get(), new Date('2026-12-10T12:00:00')).some((t) => t.key === task.key),
  )
  again.close()
})
test('backup and restore preserve data and keep a safety copy', (t) => {
  const { store, path } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  const d = invoice(store)
  const backup = join(path, 'export.sqlite')
  store.backup(backup)
  store.mutate({ type: 'payment', id: d.id, amountCents: 1000, date: '2026-12-01', note: '' })
  assert.equal((store.get().documents[0] as Invoice).payments.length, 1)
  const restored = store.restore(backup)
  assert.equal((restored.documents[0] as Invoice).payments.length, 0)
  assert.equal(store.backupError, '')
  assert.equal(
    readFileSync(join(path, 'backups', `classledger-${localDay()}.sqlite`))
      .subarray(0, 15)
      .toString(),
    'SQLite format 3',
  )
})
test('rejects corrupt, inconsistent, and newer backups without losing current data', (t) => {
  const { store, path } = fixture(t)
  const malformed = join(path, 'bad.sqlite')
  writeFileSync(malformed, 'not sqlite')
  assert.throws(() => store.restore(malformed))
  assert.equal(store.get().students.length, 1)
  const backup = join(path, 'newer.sqlite')
  store.backup(backup)
  const db = new DatabaseSync(backup)
  db.exec('PRAGMA user_version=99')
  db.close()
  assert.throws(() => store.restore(backup), /Unsupported backup version/)
  assert.equal(store.get().students.length, 1)
})
test('recurrence creates lessons once and preserves cancelled or completed sessions', (t) => {
  const { store } = fixture(t),
    today = localDay()
  store.mutate({
    type: 'series',
    value: {
      id: 'weekly',
      title: 'Programming',
      weekday: new Date().getDay(),
      time: '16:00',
      duration: 60,
      startDate: today,
      endDate: '',
      studentIds: ['student'],
      active: true,
    },
  })
  const first = store.get().lessons
  assert.equal(first.length, 5)
  store.materialize()
  assert.equal(store.get().lessons.length, 5)
  store.mutate({ type: 'lesson', value: { ...first[0], status: 'cancelled' } })
  store.materialize()
  assert.equal(store.get().lessons[0].status, 'cancelled')
  store.mutate({ type: 'series', value: { ...store.get().series[0], time: '17:00' } })
  assert.ok(
    store
      .get()
      .lessons.filter((l) => l.status === 'scheduled')
      .every((l) => l.time === '17:00'),
  )
  store.mutate({ type: 'series', value: { ...store.get().series[0], active: false } })
  assert.equal(store.get().lessons.filter((l) => l.status === 'scheduled').length, 0)
  store.mutate({ type: 'series', value: { ...store.get().series[0], active: true } })
  assert.equal(store.get().lessons.filter((l) => l.status === 'scheduled').length, 4)
  assert.equal(store.get().lessons[0].status, 'cancelled')
})
test('rejects invalid dates and broken references', (t) => {
  const { store } = fixture(t)
  assert.throws(() => store.mutate({ type: 'lesson', value: { ...lesson(), date: '2026-02-30' } }))
  assert.throws(
    () => store.mutate({ type: 'lesson', value: { ...lesson(), makeupFor: 'missing' } }),
    /existing lesson/,
  )
  assert.throws(
    () =>
      store.mutate({
        type: 'student',
        value: { id: 'invalid', name: 'Someone', familyId: 'missing', archived: false },
      }),
    /family/,
  )
  assert.equal(store.get().students.length, 1)
})
test('payment records must be removed before invoice voiding', (t) => {
  const { store } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  const d = invoice(store)
  store.mutate({
    type: 'payment',
    id: d.id,
    amountCents: d.totalCents,
    date: '2026-12-01',
    note: 'paid',
  })
  assert.throws(() => store.mutate({ type: 'void', id: d.id, reason: 'error' }), /payments/)
  const payment = (store.get().documents[0] as Invoice).payments[0]
  store.mutate({ type: 'removePayment', id: d.id, paymentId: payment.id })
  store.mutate({ type: 'void', id: d.id, reason: 'corrected' })
  assert.ok(store.get().documents[0].voidedAt)
})

test('shared classes produce separate family invoices and individual observations', (t) => {
  const { store } = fixture(t)
  store.mutate({
    type: 'family',
    value: {
      ...store.get().families[0],
      id: 'second-family',
      name: 'Chen family',
      email: 'chen@example.com',
    },
  })
  store.mutate({
    type: 'student',
    value: {
      id: 'second-student',
      familyId: 'second-family',
      name: 'Taylor Chen',
      archived: false,
    },
  })
  const shared = lesson()
  shared.participants.push({
    ...shared.participants[0],
    studentId: 'second-student',
    progress: 'OTHER_STUDENT_OBSERVATION',
    privateNotes: 'OTHER_PRIVATE_NOTE',
  })
  store.mutate({ type: 'lesson', value: shared })
  const first = invoice(store)
  const second = store
    .mutate({
      type: 'invoice',
      familyId: 'second-family',
      from: '2026-11-01',
      to: '2026-11-30',
      dueDate: '2026-12-15',
      creditCents: 0,
      notes: '',
    })
    .documents.at(-1) as Invoice
  assert.equal(first.items.length, 1)
  assert.equal(second.items.length, 1)
  assert.equal(first.items[0].studentId, 'student')
  assert.equal(second.items[0].studentId, 'second-student')
  const report = store
    .mutate({
      type: 'report',
      studentId: 'student',
      from: '2026-11-01',
      to: '2026-11-30',
      message: '',
    })
    .documents.at(-1) as Report
  assert.doesNotMatch(documentHtml(report), /OTHER_STUDENT_OBSERVATION|OTHER_PRIVATE_NOTE/)
})

test('monthly summaries do not repeat identical observations', (t) => {
  const { store } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  store.mutate({ type: 'lesson', value: lesson('next', '2026-11-13') })
  const report = store
    .mutate({
      type: 'report',
      studentId: 'student',
      from: '2026-11-01',
      to: '2026-11-30',
      message: '',
    })
    .documents.at(-1) as Report
  assert.equal(report.progress.split('Explained selection independently.').length - 1, 1)
  assert.equal(report.lessonIds.length, 2)
})

test('permanently deletes lessons while preserving issued document snapshots', (t) => {
  const { store } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  const d = invoice(store)
  const state = store.mutate({ type: 'deleteLesson', id: 'lesson' })
  assert.equal(state.lessons.length, 0)
  assert.deepEqual(state.documents[0], d)
  assert.deepEqual(state.deletedLessons, [{ id: 'lesson', seriesId: '', date: '2026-11-06' }])
  assert.equal(
    pendingTasks(state).filter((t) => t.kind === 'lesson' || t.kind === 'report').length,
    0,
  )
  store.mutate({ type: 'payment', id: d.id, amountCents: 100, date: localDay(), note: '' })
  assert.equal(store.get().documents.length, 1)
  store.mutate({ type: 'deleteDocument', id: d.id })
  assert.equal(store.get().documents.length, 0)
  assert.equal(store.get().nextInvoice, 2)
})

test('deleted recurring lessons stay deleted and weekly classes can be removed', (t) => {
  const { store } = fixture(t)
  const today = localDay()
  store.mutate({
    type: 'series',
    value: {
      id: 'weekly',
      title: 'Programming',
      weekday: new Date(today + 'T12:00:00').getDay(),
      time: '16:00',
      duration: 60,
      startDate: today,
      endDate: '',
      studentIds: ['student'],
      active: true,
    },
  })
  const original = store.get().lessons
  store.mutate({ type: 'deleteLesson', id: original[0].id })
  assert.equal(store.materialize().lessons.length, original.length - 1)
  const completed = store.get().lessons[0]
  store.mutate({ type: 'lesson', value: { ...completed, status: 'completed' } })
  store.mutate({ type: 'deleteSeries', id: 'weekly' })
  const state = store.materialize()
  assert.equal(state.series.length, 0)
  assert.deepEqual(
    state.lessons.map((l) => [l.id, l.seriesId]),
    [[completed.id, '']],
  )
})

test('voids reports without a reason and permanently deletes void documents', (t) => {
  const { store } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  const report = store.mutate({
    type: 'report',
    studentId: 'student',
    from: '2026-11-01',
    to: '2026-11-30',
  }).documents[0]
  const state = store.mutate({ type: 'void', id: report.id })
  assert.ok(state.documents[0].voidedAt)
  assert.equal(state.documents[0].voidReason, '')
  store.mutate({ type: 'deleteDocument', id: report.id })
  assert.equal(store.get().documents.length, 0)
  const bill = invoice(store)
  assert.throws(() => store.mutate({ type: 'void', id: bill.id }), /reason/)
  store.mutate({ type: 'void', id: bill.id, reason: 'Replacement' })
  store.mutate({ type: 'deleteDocument', id: bill.id })
  assert.equal(store.get().documents.length, 0)
  assert.equal(invoiceItems(store.get(), 'family', '2026-11-01', '2026-11-30').length, 1)
})

const bundle = {
  type: 'reportInvoice' as const,
  studentId: 'student',
  from: '2026-11-01',
  to: '2026-11-30',
  dueDate: '2026-12-15',
  message: 'Hello Sam, here is our monthly update.',
  creditCents: 750,
  notes: 'November classes',
}

test('creates report and invoice atomically, reuses them, and exports one printable document', (t) => {
  const { store } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  assert.throws(() => store.mutate({ ...bundle, creditCents: 99999 }), /Credit/)
  assert.equal(store.get().documents.length, 0)
  assert.equal(store.get().nextInvoice, 1)
  const state = store.mutate(bundle)
  const report = state.documents.find((d): d is Report => d.kind === 'report')!
  const bill = linkedInvoice(state, report)!
  assert.equal(bill.totalCents, 6300)
  assert.equal(store.mutate(bundle).documents.length, 2)
  assert.equal(store.get().nextInvoice, 2)
  const html = documentHtml(report, '', bill)
  assert.ok(html.indexOf('PROGRAMMING REPORT') < html.indexOf('INVOICE CL-0001'))
  assert.match(html, /break-before:page/)
  assert.ok(html.includes(bundle.message))
  assert.ok(!html.includes('SECRET'))
  assert.match(emailText(report, [], bill), /attached in one PDF/)
  assert.equal(pendingTasks(state).filter((t) => t.kind === 'send').length, 1)
  store.exported(report.id)
  assert.ok(store.get().documents.every((d) => d.exportedAt))
  store.mutate({ type: 'sent', id: report.id, sent: true })
  assert.ok(store.get().documents.every((d) => d.sentAt))
  store.mutate({ type: 'deleteDocument', id: bill.id })
  assert.equal((store.get().documents[0] as Report).invoiceId, undefined)
})

test('reuses existing reports and invoices without changing their text or charges', (t) => {
  const { store } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  const original = store.mutate({
    type: 'report',
    studentId: 'student',
    from: bundle.from,
    to: bundle.to,
    message: 'Already reviewed',
  }).documents[0] as Report
  const bill = invoice(store, 500)
  const state = store.mutate(bundle)
  const report = state.documents.find((d) => d.id === original.id) as Report
  assert.equal(report.message, 'Already reviewed')
  assert.equal(linkedInvoice(state, report)?.creditCents, 500)
  assert.equal(report.invoiceId, bill.id)
  assert.equal(state.documents.length, 2)
})

test('does not bundle an incomplete set of existing invoices', (t) => {
  const { store } = fixture(t)
  store.mutate({ type: 'lesson', value: lesson() })
  invoice(store)
  store.mutate({ type: 'lesson', value: lesson('second', '2026-11-13') })
  assert.equal(
    reportInvoicePlan(store.get(), 'student', bundle.from, bundle.to).splitInvoices,
    true,
  )
  assert.throws(() => store.mutate(bundle), /split across invoices/)
  assert.equal(store.get().documents.length, 1)
})

test('student contacts migrate safely and CC respects current preferences and family boundaries', (t) => {
  const { store } = fixture(t)
  assert.equal(store.get().settings.ccStudents, true)
  assert.deepEqual(store.get().students[0].emails, [])
  store.mutate({
    type: 'student',
    value: {
      ...store.get().students[0],
      phone: '555-0100',
      discord: 'jordan',
      emails: ['jordan@example.com', 'JORDAN@example.com', 'sam@example.com'],
    },
  })
  store.mutate({
    type: 'student',
    value: {
      id: 'other',
      familyId: 'family',
      name: 'Other Student',
      archived: false,
      emails: ['other@example.com'],
    },
  })
  store.mutate({ type: 'lesson', value: lesson() })
  const state = store.mutate(bundle),
    report = state.documents[0] as Report,
    bill = linkedInvoice(state, report)!
  assert.deepEqual(studentCc(state, [report, bill]), ['jordan@example.com'])
  assert.match(emailText(report, studentCc(state, [report, bill]), bill), /Cc: jordan@example.com/)
  store.mutate({ type: 'settings', value: { ...state.settings, ccStudents: false } })
  assert.deepEqual(studentCc(store.get(), [report, bill]), [])
  assert.doesNotMatch(emailText(report), /Cc:/)
  const old = JSON.parse(JSON.stringify(state))
  delete old.settings.ccStudents
  delete old.students[0].emails
  delete old.students[0].phone
  delete old.students[0].discord
  delete old.deletedLessons
  assert.equal(stateSchema.parse(old).settings.ccStudents, true)
  assert.throws(() =>
    store.mutate({ type: 'student', value: { ...state.students[0], emails: ['not an email'] } }),
  )
})

test('deletes students and families without breaking shared lessons or saved documents', (t) => {
  const { store } = fixture(t)
  store.mutate({
    type: 'student',
    value: { id: 'second', familyId: 'family', name: 'Second Student', archived: false },
  })
  const shared = lesson()
  shared.participants.push({ ...shared.participants[0], studentId: 'second' })
  store.mutate({ type: 'lesson', value: shared })
  store.mutate(bundle)
  store.mutate({ type: 'deleteStudent', id: 'student' })
  assert.deepEqual(
    store.get().lessons[0].participants.map((p) => p.studentId),
    ['second'],
  )
  assert.equal(store.get().documents.length, 2)
  const state = store.mutate({ type: 'deleteFamily', id: 'family' })
  assert.equal(state.students.length, 0)
  assert.equal(state.lessons.length, 0)
  assert.equal(state.families.length, 0)
  assert.equal(state.documents.length, 2)
  state.documents.forEach((d) => store.mutate({ type: 'deleteDocument', id: d.id }))
  assert.equal(store.get().documents.length, 0)
})
