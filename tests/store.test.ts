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
  pendingTasks,
  previousMonth,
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
function lesson(id = 'lesson', date = '2026-11-06'): Lesson {
  return {
    id,
    date,
    time: '16:00',
    duration: 90,
    status: 'completed',
    seriesId: '',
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
