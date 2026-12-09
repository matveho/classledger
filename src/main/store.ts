import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  addDays,
  balance,
  claimedPairs,
  commandSchema,
  emptyState,
  formatDate,
  invoiceItems,
  invoiceTotals,
  localDay,
  linkedInvoice,
  reportInvoicePlan,
  stateSchema,
  type Command,
  type Document,
  type Lesson,
  type Participant,
  type Report,
  type State,
} from '../shared/model'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}
function replace<T extends { id: string }>(list: T[], item: T) {
  const i = list.findIndex((x) => x.id === item.id)
  if (i < 0) list.push(item)
  else list[i] = item
}
function unique(values: string[]) {
  return new Set(values).size === values.length
}
function migrateClasses(state: State): boolean {
  let changed = false
  for (const series of state.series) {
    if (!series.classId) {
      series.classId = series.id
      state.classes.push({ id: series.id, name: series.title, studentIds: [...series.studentIds] })
      changed = true
    }
    for (const lesson of state.lessons) {
      if (lesson.seriesId === series.id && !lesson.classId) {
        lesson.classId = series.classId
        changed = true
      }
    }
  }
  return changed
}
export function validateState(state: State): void {
  for (const list of [
    state.families,
    state.students,
    state.classes,
    state.series,
    state.lessons,
    state.documents,
  ])
    assert(unique(list.map((x) => x.id)), 'Duplicate record identifiers.')
  const families = new Set(state.families.map((f) => f.id)),
    students = new Set(state.students.map((s) => s.id)),
    lessons = new Set([...state.lessons, ...state.deletedLessons].map((l) => l.id))
  state.students.forEach((s) =>
    assert(families.has(s.familyId), 'Student family no longer exists.'),
  )
  state.classes.forEach((c) => {
    assert(
      unique(c.studentIds) && c.studentIds.every((id) => students.has(id)),
      'Invalid class students.',
    )
  })
  assert(
    unique(state.series.filter((s) => s.classId).map((s) => s.classId)),
    'A class can have only one weekly schedule.',
  )
  state.series.forEach((s) => {
    assert(!s.classId || state.classes.some((c) => c.id === s.classId), 'Invalid schedule class.')
    assert(
      s.studentIds.every((id) => students.has(id)) && unique(s.studentIds),
      'Invalid schedule students.',
    )
    assert(!s.endDate || s.endDate >= s.startDate, 'Schedule end must follow its start.')
    assert(s.startDate >= '2000-01-01', 'Schedule must start in 2000 or later.')
  })
  state.lessons.forEach((l) => {
    assert(!l.classId || state.classes.some((c) => c.id === l.classId), 'Invalid lesson class.')
    assert(
      unique(l.participants.map((p) => p.studentId)) &&
        l.participants.every((p) => students.has(p.studentId)),
      'Invalid lesson students.',
    )
    assert(
      !l.makeupFor || (l.makeupFor !== l.id && lessons.has(l.makeupFor)),
      'Choose an existing lesson to make up.',
    )
    assert(
      !l.seriesId || state.series.some((s) => s.id === l.seriesId),
      'Invalid recurring lesson.',
    )
  })
  const claims = new Set<string>(),
    numbers = new Set<string>()
  for (const d of state.documents) {
    if (d.kind === 'report') {
      assert(
        (students.has(d.studentId) || state.deletedStudentIds.includes(d.studentId)) &&
          d.lessonIds.every((id) => lessons.has(id)),
        'Report references missing lessons or students.',
      )
      assert(d.from <= d.to, 'Report end must follow its start.')
      if (d.invoiceId) {
        const invoice = state.documents.find((i) => i.id === d.invoiceId)
        assert(
          invoice?.kind === 'invoice' &&
            (state.deletedStudentIds.includes(d.studentId) ||
              invoice.familyId === state.students.find((s) => s.id === d.studentId)?.familyId),
          'A combined report and invoice must belong to the same family.',
        )
      }
      if (!d.voidedAt)
        assert(
          !state.documents.some(
            (r) =>
              r.id !== d.id &&
              r.kind === 'report' &&
              !r.voidedAt &&
              r.studentId === d.studentId &&
              r.from === d.from &&
              r.to === d.to,
          ),
          'An active report already exists for this student and date range.',
        )
    } else {
      assert(
        (families.has(d.familyId) || state.deletedFamilyIds.includes(d.familyId)) &&
          !numbers.has(d.number),
        'Invalid invoice family or duplicate number.',
      )
      numbers.add(d.number)
      const total = invoiceTotals(d.items, d.creditCents, d.issuer.taxPercent)
      assert(
        d.totalCents === total.totalCents && d.taxCents === total.taxCents,
        'Invoice totals do not match its items.',
      )
      assert(balance(d) >= 0 && unique(d.payments.map((p) => p.id)), 'Invalid invoice payments.')
      for (const item of d.items) {
        assert(
          lessons.has(item.lessonId) &&
            (students.has(item.studentId) || state.deletedStudentIds.includes(item.studentId)),
          'Invoice references missing lessons or students.',
        )
        const key = `${item.lessonId}:${item.studentId}`
        if (!d.voidedAt) {
          assert(!claims.has(key), 'This lesson has already been invoiced.')
          claims.add(key)
        }
      }
    }
  }
  const maxNumber = Math.max(
    0,
    ...state.documents
      .filter((d) => d.kind === 'invoice')
      .map((d) => Number((d as { number: string }).number.replace('CL-', '')) || 0),
  )
  assert(state.nextInvoice > maxNumber, 'Invoice sequence is invalid.')
}

export class Store {
  readonly path: string
  private db: DatabaseSync
  backupError = ''
  lastBackup = ''
  constructor(readonly directory: string) {
    mkdirSync(directory, { recursive: true })
    this.path = join(directory, 'classledger.sqlite')
    this.db = new DatabaseSync(this.path)
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;')
    const version = (this.db.prepare('PRAGMA user_version').get() as { user_version: number })
      .user_version
    assert(
      version <= 1,
      'This data was created by a newer ClassLedger version. Install the newer app to open it.',
    )
    if (version === 0) {
      this.db.exec(
        'BEGIN; CREATE TABLE IF NOT EXISTS ledger (id INTEGER PRIMARY KEY CHECK(id=1), json TEXT NOT NULL); CREATE TABLE IF NOT EXISTS invoice_claims (lesson_student TEXT PRIMARY KEY, document_id TEXT NOT NULL); PRAGMA user_version=1; COMMIT;',
      )
      this.db
        .prepare('INSERT OR IGNORE INTO ledger(id,json) VALUES(1,?)')
        .run(JSON.stringify(emptyState()))
    }
    validateState(this.get())
    this.materialize()
    this.automaticBackup()
  }
  get(): State {
    const row = this.db.prepare('SELECT json FROM ledger WHERE id=1').get() as
      { json: string } | undefined
    assert(row, 'The local database is missing its records.')
    return stateSchema.parse(JSON.parse(row.json))
  }
  private persist(state: State): State {
    const parsed = stateSchema.parse(state)
    validateState(parsed)
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.prepare('UPDATE ledger SET json=? WHERE id=1').run(JSON.stringify(parsed))
      this.db.exec('DELETE FROM invoice_claims')
      const insert = this.db.prepare(
        'INSERT INTO invoice_claims(lesson_student,document_id) VALUES(?,?)',
      )
      for (const d of parsed.documents)
        if (d.kind === 'invoice' && !d.voidedAt)
          for (const i of d.items) insert.run(`${i.lessonId}:${i.studentId}`, d.id)
      this.db.exec('COMMIT')
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
    this.automaticBackup()
    return parsed
  }
  private participant(state: State, studentId: string): Participant {
    const student = state.students.find((s) => s.id === studentId)!,
      f = state.families.find((f) => f.id === student.familyId)!
    return {
      studentId,
      attendance: 'present',
      billable: true,
      rateCents: f.rateCents,
      rateType: f.rateType,
      progress: '',
      challenges: '',
      nextSteps: '',
      privateNotes: '',
    }
  }
  private generate(state: State, today = localDay()): boolean {
    let changed = false
    for (const series of state.series.filter((s) => s.active)) {
      const limit =
        series.endDate && series.endDate < addDays(today, 28) ? series.endDate : addDays(today, 28)
      const existing = new Set(
        [...state.lessons, ...state.deletedLessons]
          .filter((l) => l.seriesId === series.id)
          .map((l) => l.date),
      )
      for (let date = series.startDate; date <= limit; date = addDays(date, 1)) {
        if (new Date(date + 'T12:00:00').getDay() !== series.weekday || existing.has(date)) continue
        state.lessons.push({
          id: randomUUID(),
          seriesId: series.id,
          classId: series.classId,
          date,
          time: series.time,
          duration: series.duration,
          status: 'scheduled',
          makeupFor: '',
          topic: series.title,
          work: '',
          privateNotes: '',
          participants: series.studentIds.map((id) => this.participant(state, id)),
        })
        changed = true
      }
    }
    return changed
  }
  materialize(): State {
    const s = this.get()
    const migrated = migrateClasses(s)
    const generated = this.generate(s)
    return migrated || generated ? this.persist(s) : s
  }
  mutate(input: Command): State {
    return this.persist(this.apply(this.get(), commandSchema.parse(input)))
  }
  private apply(state: State, c: ReturnType<typeof commandSchema.parse>): State {
    const now = new Date().toISOString()
    const doc = 'id' in c ? state.documents.find((d) => d.id === c.id) : undefined
    const usableDoc = (): Document => {
      assert(doc && !doc.voidedAt, 'Document is missing, deleted, or void.')
      return doc
    }
    switch (c.type) {
      case 'family':
        replace(state.families, c.value)
        break
      case 'student': {
        const previous = state.students.find((s) => s.id === c.value.id)
        assert(
          !c.value.archived ||
            !state.series.some((s) => s.active && s.studentIds.includes(c.value.id)),
          'Stop this student’s active weekly schedules before archiving them.',
        )
        assert(
          !previous ||
            previous.familyId === c.value.familyId ||
            !state.lessons.some((l) => l.participants.some((p) => p.studentId === previous.id)),
          'A student with lesson history cannot be moved to another family. Create a separate student record instead.',
        )
        replace(state.students, c.value)
        break
      }
      case 'settings':
        assert(
          c.value.currency === state.settings.currency || state.documents.every((d) => d.voidedAt),
          'Currency cannot change while active financial documents or reports exist.',
        )
        state.settings = c.value
        break
      case 'class': {
        const old = state.classes.find((group) => group.id === c.value.id)
        const previousSchedule = state.series.find((s) => s.classId === c.value.id)
        replace(state.classes, c.value)
        validateState(state)
        for (const l of state.lessons.filter(
          (l) => l.classId === c.value.id && l.status === 'scheduled' && l.date >= localDay(),
        )) {
          if (old && l.topic === old.name) l.topic = c.value.name
          if (
            old &&
            JSON.stringify(old.studentIds) !== JSON.stringify(c.value.studentIds) &&
            c.value.studentIds.length
          ) {
            l.participants = c.value.studentIds.map(
              (id) => l.participants.find((p) => p.studentId === id) || this.participant(state, id),
            )
          }
        }
        if (c.schedule) {
          assert(
            c.value.studentIds.length > 0,
            'Choose at least one student for a weekly schedule.',
          )
          assert(
            !state.series.some((s) => s.id === c.schedule!.id && s.classId !== c.value.id),
            'This schedule belongs to another class.',
          )
          this.apply(state, {
            type: 'series',
            value: {
              ...c.schedule,
              id: previousSchedule?.id || c.schedule.id,
              classId: c.value.id,
              title: c.value.name,
              studentIds: [...c.value.studentIds],
            },
          })
        } else if (previousSchedule)
          this.apply(state, { type: 'deleteSeries', id: previousSchedule.id })
        break
      }
      case 'series': {
        if (!c.value.classId) {
          c.value.classId = state.series.find((s) => s.id === c.value.id)?.classId || c.value.id
          replace(state.classes, {
            id: c.value.classId,
            name: c.value.title,
            studentIds: [...c.value.studentIds],
          })
        }
        validateState({
          ...state,
          series: [...state.series.filter((s) => s.id !== c.value.id), c.value],
        })
        const old = state.series.find((s) => s.id === c.value.id)
        if (old)
          for (const l of state.lessons.filter(
            (l) =>
              l.seriesId === old.id &&
              (l.status === 'scheduled' || l.scheduleCancelled) &&
              l.date >= localDay(),
          )) {
            if (
              !c.value.active ||
              new Date(l.date + 'T12:00:00').getDay() !== c.value.weekday ||
              l.date < c.value.startDate ||
              (c.value.endDate && l.date > c.value.endDate)
            ) {
              l.status = 'cancelled'
              l.scheduleCancelled = true
            } else {
              l.status = 'scheduled'
              l.scheduleCancelled = false
              l.time = c.value.time
              l.duration = c.value.duration
              if (l.topic === old.title) l.topic = c.value.title
              l.classId = c.value.classId
              l.participants = c.value.studentIds.map(
                (id) =>
                  l.participants.find((p) => p.studentId === id) || this.participant(state, id),
              )
            }
          }
        replace(state.series, c.value)
        this.generate(state)
        break
      }
      case 'lesson': {
        const old = state.lessons.find((l) => l.id === c.value.id),
          claims = claimedPairs(state)
        if (old && old.participants.some((p) => claims.has(`${old.id}:${p.studentId}`))) {
          const financial = (l: Lesson) =>
            JSON.stringify({
              date: l.date,
              duration: l.duration,
              status: l.status,
              participants: l.participants.map((p) => ({
                studentId: p.studentId,
                billable: p.billable,
                rateCents: p.rateCents,
                rateType: p.rateType,
              })),
            })
          assert(
            financial(old) === financial(c.value),
            'This lesson is on an invoice. Void that invoice before changing its students, date, duration, billing, or status.',
          )
        }
        replace(state.lessons, { ...c.value, scheduleCancelled: false })
        break
      }
      case 'deleteLesson': {
        const lesson = state.lessons.find((l) => l.id === c.id)
        assert(lesson, 'Lesson not found.')
        state.deletedLessons.push({ id: lesson.id, seriesId: lesson.seriesId, date: lesson.date })
        state.lessons = state.lessons.filter((l) => l.id !== c.id)
        state.lessons.forEach((l) => {
          if (l.makeupFor === c.id) l.makeupFor = ''
        })
        break
      }
      case 'deleteDocument': {
        assert(doc, 'Document not found.')
        state.documents = state.documents.filter((d) => d.id !== c.id)
        for (const d of state.documents) {
          if (d.kind === 'report' && d.invoiceId === c.id) {
            delete d.invoiceId
            d.exportedAt = ''
          }
        }
        break
      }
      case 'deleteSeries': {
        assert(
          state.series.some((s) => s.id === c.id),
          'Weekly class not found.',
        )
        for (const lesson of [...state.lessons].filter((l) => l.seriesId === c.id)) {
          if (lesson.status === 'scheduled' && lesson.date >= localDay())
            this.apply(state, { type: 'deleteLesson', id: lesson.id })
          else lesson.seriesId = ''
        }
        state.series = state.series.filter((s) => s.id !== c.id)
        break
      }
      case 'deleteClass': {
        assert(
          state.classes.some((group) => group.id === c.id),
          'Class not found.',
        )
        for (const series of [...state.series].filter((s) => s.classId === c.id))
          this.apply(state, { type: 'deleteSeries', id: series.id })
        for (const lesson of [...state.lessons].filter((l) => l.classId === c.id)) {
          if (lesson.status === 'scheduled' && lesson.date >= localDay())
            this.apply(state, { type: 'deleteLesson', id: lesson.id })
          else lesson.classId = ''
        }
        state.classes = state.classes.filter((group) => group.id !== c.id)
        break
      }
      case 'deleteStudent': {
        assert(
          state.students.some((s) => s.id === c.id),
          'Student not found.',
        )
        for (const group of state.classes)
          group.studentIds = group.studentIds.filter((id) => id !== c.id)
        for (const series of [...state.series].filter((s) => s.studentIds.includes(c.id))) {
          if (series.studentIds.length === 1)
            this.apply(state, { type: 'deleteSeries', id: series.id })
          else series.studentIds = series.studentIds.filter((id) => id !== c.id)
        }
        for (const lesson of [...state.lessons].filter((l) =>
          l.participants.some((p) => p.studentId === c.id),
        )) {
          if (lesson.participants.length === 1)
            this.apply(state, { type: 'deleteLesson', id: lesson.id })
          else lesson.participants = lesson.participants.filter((p) => p.studentId !== c.id)
        }
        state.students = state.students.filter((s) => s.id !== c.id)
        state.deletedStudentIds.push(c.id)
        break
      }
      case 'deleteFamily': {
        assert(
          state.families.some((f) => f.id === c.id),
          'Family not found.',
        )
        for (const student of [...state.students].filter((s) => s.familyId === c.id))
          this.apply(state, { type: 'deleteStudent', id: student.id })
        state.families = state.families.filter((f) => f.id !== c.id)
        state.deletedFamilyIds.push(c.id)
        break
      }
      case 'report': {
        assert(c.from <= c.to, 'End date must follow start date.')
        assert(
          state.settings.teacherName.trim(),
          'Add your name in settings before generating documents.',
        )
        const student = state.students.find((s) => s.id === c.studentId)
        assert(student, 'Student not found.')
        const family = state.families.find((f) => f.id === student.familyId)!
        const lessons = state.lessons
          .filter(
            (l) =>
              l.status === 'completed' &&
              l.date >= c.from &&
              l.date <= c.to &&
              l.participants.some((p) => p.studentId === student.id && p.attendance === 'present'),
          )
          .sort((a, b) => a.date.localeCompare(b.date))
        assert(lessons.length, 'There are no attended, completed lessons in this period.')
        assert(
          !state.documents.some(
            (d) =>
              d.kind === 'report' &&
              !d.voidedAt &&
              d.studentId === student.id &&
              d.from === c.from &&
              d.to === c.to,
          ),
          'A report for this student and date range already exists. Open it to edit, or void it before creating a replacement.',
        )
        const observations = lessons.map((l) => ({
          l,
          p: l.participants.find((p) => p.studentId === student.id)!,
        }))
        state.documents.push({
          id: randomUUID(),
          kind: 'report',
          title: `${student.name} · ${formatDate(c.from)} – ${formatDate(c.to)}`,
          createdAt: now,
          sentAt: '',
          exportedAt: '',
          voidedAt: '',
          voidReason: '',
          issuer: { ...state.settings },
          recipient: {
            name: family.parentName || family.name,
            email: family.email,
            family: family.name,
          },
          studentId: student.id,
          studentName: student.name,
          from: c.from,
          to: c.to,
          lessonIds: lessons.map((l) => l.id),
          message: c.message,
          summary: lessons
            .map((l) => `${formatDate(l.date)} · ${l.topic || 'Programming lesson'}\n${l.work}`)
            .join('\n\n'),
          progress: [
            ...new Set(
              observations
                .filter(({ p }) => p.progress || p.challenges)
                .map(({ p }) =>
                  [
                    p.progress.trim(),
                    p.challenges.trim() ? `Working on: ${p.challenges.trim()}` : '',
                  ]
                    .filter(Boolean)
                    .join('\n'),
                ),
            ),
          ].join('\n\n'),
          nextSteps: [
            ...new Set(observations.map(({ p }) => p.nextSteps.trim()).filter(Boolean)),
          ].join('\n'),
        })
        break
      }
      case 'editReport': {
        const d = usableDoc()
        assert(d.kind === 'report' && !d.sentAt, 'Only unsent reports can be edited.')
        Object.assign(d, {
          message: c.message,
          summary: c.summary,
          progress: c.progress,
          nextSteps: c.nextSteps,
          exportedAt: '',
        })
        break
      }
      case 'reportInvoice': {
        const plan = reportInvoicePlan(state, c.studentId, c.from, c.to)
        assert(
          !plan.splitInvoices,
          'This period is split across invoices. Choose an uninvoiced date range or open an existing invoice.',
        )
        if (!plan.report)
          this.apply(state, {
            type: 'report',
            studentId: c.studentId,
            from: c.from,
            to: c.to,
            message: c.message,
          })
        const report = plan.report || (state.documents.at(-1) as Report)
        if (!plan.invoice)
          this.apply(state, {
            type: 'invoice',
            familyId: plan.familyId,
            from: c.from,
            to: c.to,
            creditCents: c.creditCents,
            notes: c.notes,
            dueDate: c.dueDate,
          })
        const invoice = plan.invoice || state.documents.at(-1)!
        if (report.invoiceId !== invoice.id) {
          report.invoiceId = invoice.id
          report.exportedAt = ''
          report.sentAt = ''
        }
        break
      }
      case 'editReportInvoice': {
        const d = usableDoc()
        assert(d.kind === 'report', 'Select a report.')
        assert(
          !d.sentAt ||
            (d.message === c.message &&
              d.summary === c.summary &&
              d.progress === c.progress &&
              d.nextSteps === c.nextSteps),
          'Only unsent reports can be edited.',
        )
        if (d.kind === 'report' && !d.sentAt)
          this.apply(state, {
            type: 'editReport',
            id: c.id,
            message: c.message,
            summary: c.summary,
            progress: c.progress,
            nextSteps: c.nextSteps,
          })
        if (c.invoice) {
          const invoice = linkedInvoice(state, d)
          assert(invoice, 'The linked invoice is no longer available.')
          this.apply(state, { type: 'editInvoice', id: invoice.id, ...c.invoice })
        }
        break
      }
      case 'invoice': {
        assert(c.from <= c.to, 'End date must follow start date.')
        assert(
          state.settings.teacherName.trim(),
          'Add your name in settings before generating documents.',
        )
        const family = state.families.find((f) => f.id === c.familyId)
        assert(family, 'Family not found.')
        const items = invoiceItems(state, family.id, c.from, c.to)
        assert(items.length, 'No uninvoiced, billable lessons in this period.')
        const number = `CL-${String(state.nextInvoice++).padStart(4, '0')}`
        state.documents.push({
          id: randomUUID(),
          kind: 'invoice',
          title: `${number} · ${family.name}`,
          number,
          familyId: family.id,
          date: localDay(),
          dueDate: c.dueDate,
          items,
          creditCents: c.creditCents,
          ...invoiceTotals(items, c.creditCents, state.settings.taxPercent),
          notes: c.notes,
          payments: [],
          createdAt: now,
          sentAt: '',
          exportedAt: '',
          voidedAt: '',
          voidReason: '',
          issuer: { ...state.settings },
          recipient: {
            name: family.parentName || family.name,
            email: family.email,
            family: family.name,
          },
        })
        break
      }
      case 'editInvoice': {
        const d = usableDoc()
        assert(
          d.kind === 'invoice' && !d.sentAt && !d.payments.length,
          'Only unsent invoices without payments can be edited.',
        )
        Object.assign(d, {
          creditCents: c.creditCents,
          notes: c.notes,
          dueDate: c.dueDate,
          ...invoiceTotals(d.items, c.creditCents, d.issuer.taxPercent),
          exportedAt: '',
        })
        break
      }
      case 'sent': {
        const d = usableDoc()
        d.sentAt = c.sent ? now : ''
        const invoice = linkedInvoice(state, d)
        if (invoice) invoice.sentAt = d.sentAt
        break
      }
      case 'void': {
        const d = usableDoc()
        assert(
          d.kind !== 'invoice' || !d.payments.length,
          'Remove recorded payments before voiding an invoice.',
        )
        d.voidedAt = now
        assert(d.kind === 'report' || c.reason.trim(), 'Enter a reason for voiding this invoice.')
        d.voidReason = d.kind === 'report' ? '' : c.reason
        break
      }
      case 'payment': {
        const d = usableDoc()
        assert(d.kind === 'invoice', 'Select an invoice.')
        assert(c.amountCents <= balance(d), 'Payment exceeds the outstanding balance.')
        d.payments.push({
          id: randomUUID(),
          date: c.date,
          amountCents: c.amountCents,
          note: c.note,
        })
        break
      }
      case 'removePayment': {
        const d = usableDoc()
        assert(d.kind === 'invoice', 'Select an invoice.')
        assert(
          d.payments.some((p) => p.id === c.paymentId),
          'Payment not found.',
        )
        d.payments = d.payments.filter((p) => p.id !== c.paymentId)
        break
      }
      case 'snooze':
        state.snoozes[c.key] = c.until
        delete state.notified[c.key]
        break
    }
    if (
      doc?.kind === 'invoice' &&
      ['editInvoice', 'payment', 'removePayment', 'void'].includes(c.type)
    ) {
      doc.exportedAt = ''
      for (const report of state.documents)
        if (report.kind === 'report' && report.invoiceId === doc.id) report.exportedAt = ''
    }
    return state
  }
  exported(id: string) {
    const s = this.get(),
      d = s.documents.find((d) => d.id === id)
    assert(d && !d.voidedAt, 'Document not found.')
    d.exportedAt = new Date().toISOString()
    const invoice = linkedInvoice(s, d)
    if (invoice) invoice.exportedAt = d.exportedAt
    this.persist(s)
  }
  notified(keys: string[], date: string) {
    const s = this.get()
    keys.forEach((k) => {
      s.notified[k] = date
    })
    this.persist(s)
  }
  backup(path: string): string {
    assert(
      resolve(path) !== resolve(this.path),
      'Choose a different location from your working database.',
    )
    const tmp = path + '.pending-' + randomUUID()
    try {
      this.db.prepare('VACUUM INTO ?').run(tmp)
      renameSync(tmp, path)
    } finally {
      if (existsSync(tmp)) unlinkSync(tmp)
    }
    this.lastBackup = new Date().toISOString()
    return path
  }
  private automaticBackup() {
    try {
      const dir = join(this.directory, 'backups')
      mkdirSync(dir, { recursive: true })
      this.backup(join(dir, `classledger-${localDay()}.sqlite`))
      const files = readdirSync(dir)
        .filter((f) => /^classledger-\d{4}-\d{2}-\d{2}\.sqlite$/.test(f))
        .sort()
        .reverse()
      files.slice(30).forEach((f) => unlinkSync(join(dir, f)))
      this.backupError = ''
    } catch (e) {
      this.backupError = e instanceof Error ? e.message : String(e)
    }
  }
  restore(path: string): State {
    assert(resolve(path) !== resolve(this.path), 'Select a backup, not the open database.')
    assert(statSync(path).size <= 100 * 1024 * 1024, 'Backup exceeds the 100 MB size limit.')
    const candidate = new DatabaseSync(path, { readOnly: true })
    let restored: State
    try {
      assert(
        (candidate.prepare('PRAGMA quick_check').get() as { quick_check: string }).quick_check ===
          'ok',
        'Backup failed its integrity check.',
      )
      assert(
        (candidate.prepare('PRAGMA user_version').get() as { user_version: number })
          .user_version === 1,
        'Unsupported backup version.',
      )
      const row = candidate.prepare('SELECT json FROM ledger WHERE id=1').get() as
        { json: string } | undefined
      assert(row, 'This is not a ClassLedger backup.')
      restored = stateSchema.parse(JSON.parse(row.json))
      migrateClasses(restored)
      validateState(restored)
    } finally {
      candidate.close()
    }
    this.backup(join(this.directory, `before-restore-${Date.now()}.sqlite`))
    return this.persist(restored)
  }
  close() {
    this.db.close()
  }
}
