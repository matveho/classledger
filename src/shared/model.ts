import { z } from 'zod'

const text = z.string().max(20000)
const short = z.string().trim().max(200)
const name = short.min(1, 'A name is required.')
const id = z.string().min(1).max(100)
export const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + 'T12:00:00')
    return !Number.isNaN(d.getTime()) && localDay(d) === v
  }, 'Enter a valid date.')
const cents = z.number().int().min(0).max(100_000_000)
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const rateType = z.enum(['hour', 'lesson'])
export const familySchema = z.object({
  id,
  name,
  parentName: short,
  email: z.union([z.email(), z.literal('')]),
  rateCents: cents,
  rateType,
  billing: z.enum(['monthly', 'per_lesson']),
  termsDays: z.number().int().min(0).max(365),
})
export const studentSchema = z.object({
  id,
  familyId: id,
  name,
  archived: z.boolean(),
  phone: short.default(''),
  discord: short.default(''),
  emails: z.array(z.email()).max(10).default([]),
})
export const participantSchema = z.object({
  studentId: id,
  attendance: z.enum(['present', 'absent', 'excused']),
  billable: z.boolean(),
  rateCents: cents,
  rateType,
  progress: text,
  challenges: text,
  nextSteps: text,
  privateNotes: text,
})
export const classSchema = z.object({
  id,
  name,
  studentIds: z.array(id).max(100),
})
export const lessonSchema = z.object({
  id,
  classId: z.string().max(100).default(''),
  date: day,
  time,
  duration: z.number().int().min(5).max(1440),
  status: z.enum(['scheduled', 'completed', 'cancelled']),
  seriesId: z.string().max(100),
  scheduleCancelled: z.boolean().optional(),
  makeupFor: z.string().max(100),
  topic: short,
  work: text,
  privateNotes: text,
  participants: z.array(participantSchema).min(1).max(100),
})
export const seriesSchema = z.object({
  id,
  classId: z.string().max(100).default(''),
  title: name,
  weekday: z.number().int().min(0).max(6),
  time,
  duration: z.number().int().min(5).max(1440),
  startDate: day,
  endDate: z.union([day, z.literal('')]),
  studentIds: z.array(id).min(1).max(100),
  active: z.boolean(),
})
export const settingsSchema = z.object({
  teacherName: short,
  email: z.union([z.email(), z.literal('')]),
  address: text,
  currency: z.enum(['CAD', 'USD', 'GBP', 'EUR', 'AUD']),
  paymentInstructions: text,
  reportDay: z.number().int().min(1).max(28),
  notifications: z.boolean(),
  launchAtLogin: z.boolean(),
  ccStudents: z.boolean().default(true),
  taxName: short,
  taxPercent: z.number().min(0).max(100),
})
const issuerSchema = settingsSchema.pick({
  teacherName: true,
  email: true,
  address: true,
  currency: true,
  paymentInstructions: true,
  taxName: true,
  taxPercent: true,
})
const recipientSchema = z.object({ name: short, email: z.string().max(300), family: short })
const common = {
  id,
  title: name,
  createdAt: z.iso.datetime(),
  sentAt: z.string(),
  exportedAt: z.string(),
  voidedAt: z.string(),
  voidReason: text,
  issuer: issuerSchema,
  recipient: recipientSchema,
}
export const reportSchema = z.object({
  ...common,
  kind: z.literal('report'),
  studentId: id,
  studentName: name,
  invoiceId: id.optional(),
  from: day,
  to: day,
  lessonIds: z.array(id),
  message: text.default(''),
  summary: text,
  progress: text,
  nextSteps: text,
})
export const invoiceSchema = z.object({
  ...common,
  kind: z.literal('invoice'),
  familyId: id,
  number: name,
  date: day,
  dueDate: day,
  items: z.array(z.object({ lessonId: id, studentId: id, description: text, amountCents: cents })),
  creditCents: cents,
  taxCents: cents,
  totalCents: cents,
  notes: text,
  payments: z.array(z.object({ id, date: day, amountCents: cents.positive(), note: short })),
})
export const documentSchema = z.discriminatedUnion('kind', [reportSchema, invoiceSchema])
export const stateSchema = z.object({
  schemaVersion: z.literal(1),
  nextInvoice: z.number().int().positive(),
  settings: settingsSchema,
  families: z.array(familySchema),
  students: z.array(studentSchema),
  classes: z.array(classSchema).default([]),
  series: z.array(seriesSchema),
  lessons: z.array(lessonSchema),
  deletedLessons: z.array(z.object({ id, seriesId: z.string(), date: day })).default([]),
  deletedStudentIds: z.array(id).default([]),
  deletedFamilyIds: z.array(id).default([]),
  documents: z.array(documentSchema),
  snoozes: z.record(z.string(), z.string()),
  notified: z.record(z.string(), z.string()),
})
export type Family = z.infer<typeof familySchema>
export type Student = z.infer<typeof studentSchema>
export type ClassGroup = z.infer<typeof classSchema>
export type Participant = z.infer<typeof participantSchema>
export type Lesson = z.infer<typeof lessonSchema>
export type Series = z.infer<typeof seriesSchema>
export type Settings = z.infer<typeof settingsSchema>
export type Report = z.infer<typeof reportSchema>
export type Invoice = z.infer<typeof invoiceSchema>
export type Document = z.infer<typeof documentSchema>
export type State = z.infer<typeof stateSchema>

export const commandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('family'), value: familySchema }),
  z.object({ type: z.literal('student'), value: studentSchema }),
  z.object({ type: z.literal('class'), value: classSchema, schedule: seriesSchema.nullable() }),
  z.object({ type: z.literal('deleteClass'), id }),
  z.object({ type: z.literal('series'), value: seriesSchema }),
  z.object({ type: z.literal('lesson'), value: lessonSchema }),
  z.object({ type: z.literal('deleteLesson'), id }),
  z.object({ type: z.literal('deleteDocument'), id }),
  z.object({ type: z.literal('deleteStudent'), id }),
  z.object({ type: z.literal('deleteFamily'), id }),
  z.object({ type: z.literal('deleteSeries'), id }),
  z.object({ type: z.literal('settings'), value: settingsSchema }),
  z.object({
    type: z.literal('report'),
    studentId: id,
    from: day,
    to: day,
    message: text.default(''),
  }),
  z.object({
    type: z.literal('editReport'),
    id,
    message: text,
    summary: text,
    progress: text,
    nextSteps: text,
  }),
  z.object({
    type: z.literal('invoice'),
    familyId: id,
    from: day,
    to: day,
    creditCents: cents,
    notes: text,
    dueDate: day,
  }),
  z.object({ type: z.literal('editInvoice'), id, creditCents: cents, notes: text, dueDate: day }),
  z.object({
    type: z.literal('reportInvoice'),
    studentId: id,
    from: day,
    to: day,
    message: text.default(''),
    creditCents: cents,
    notes: text,
    dueDate: day,
  }),
  z.object({
    type: z.literal('editReportInvoice'),
    id,
    message: text,
    summary: text,
    progress: text,
    nextSteps: text,
    invoice: z.object({ creditCents: cents, notes: text, dueDate: day }).optional(),
  }),
  z.object({ type: z.literal('sent'), id, sent: z.boolean() }),
  z.object({ type: z.literal('void'), id, reason: short.default('') }),
  z.object({
    type: z.literal('payment'),
    id,
    amountCents: cents.positive(),
    date: day,
    note: short,
  }),
  z.object({ type: z.literal('removePayment'), id, paymentId: id }),
  z.object({ type: z.literal('snooze'), key: id, until: z.iso.datetime() }),
])
export type Command = z.input<typeof commandSchema>
export type Task = {
  key: string
  label: string
  detail: string
  kind: 'lesson' | 'report' | 'invoice' | 'send' | 'payment'
  targetId: string
  from?: string
  to?: string
}
export type Info = {
  version: string
  dataDir: string
  lastBackup: string
  backupError: string
  notificationsSupported: boolean
  notificationError: string
}
export type UpdateStatus = {
  startup: boolean
  status:
    | 'idle'
    | 'checking'
    | 'current'
    | 'available'
    | 'downloading'
    | 'installing'
    | 'error'
    | 'disabled'
  version: string
  percent: number
  error: string
}
export const contextMenuSchema = z.object({
  kind: z.enum(['lesson', 'document', 'student', 'family', 'series', 'class']),
  id,
  editing: z.boolean().default(false),
  dirty: z.boolean().default(false),
  editable: z.boolean().default(false),
})
export type ContextMenuRequest = z.input<typeof contextMenuSchema>
export type ContextAction = 'open' | 'delete' | 'export' | 'copyEmail' | 'sent' | 'void' | 'record'
export interface LedgerApi {
  state(): Promise<State>
  mutate(command: Command): Promise<State>
  exportPdf(id: string): Promise<{ path: string } | null>
  copyEmail(id: string): Promise<void>
  backup(): Promise<string | null>
  restore(): Promise<State | null>
  openDataFolder(): Promise<void>
  info(): Promise<Info>
  onChanged(callback: () => void): () => void
  updateStatus(): Promise<UpdateStatus>
  checkUpdate(): Promise<UpdateStatus>
  installUpdate(): Promise<void>
  onUpdate(callback: (status: UpdateStatus) => void): () => void
  contextMenu(request: ContextMenuRequest): Promise<ContextAction | null>
  onPreviewContextMenu(callback: () => void): () => void
}

export function localDay(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
export function addDays(date: string, amount: number): string {
  const d = new Date(date + 'T12:00:00')
  d.setDate(d.getDate() + amount)
  return localDay(d)
}
export function monthRange(date: string): [string, string] {
  const d = new Date(date + 'T12:00:00')
  return [
    localDay(new Date(d.getFullYear(), d.getMonth(), 1)),
    localDay(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
  ]
}
export function previousMonth(date = localDay()): [string, string] {
  return monthRange(addDays(monthRange(date)[0], -1))
}
export function formatDate(date: string): string {
  return new Date(date + 'T12:00:00').toLocaleDateString('en-CA', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}
export function money(cents: number, currency = 'CAD'): string {
  return new Intl.NumberFormat('en-CA', { style: 'currency', currency }).format(cents / 100)
}
export function charge(lesson: Lesson, p: Participant): number {
  return p.billable && lesson.status === 'completed'
    ? Math.round(p.rateCents * (p.rateType === 'hour' ? lesson.duration / 60 : 1))
    : 0
}
export function balance(d: Invoice): number {
  return d.totalCents - d.payments.reduce((n, p) => n + p.amountCents, 0)
}
export function invoiceTotals(items: Invoice['items'], creditCents: number, taxPercent: number) {
  const subtotal = items.reduce((n, i) => n + i.amountCents, 0)
  if (creditCents > subtotal) throw new Error('Credit cannot exceed the lesson charges.')
  const taxCents = Math.round(((subtotal - creditCents) * taxPercent) / 100)
  return { taxCents, totalCents: subtotal - creditCents + taxCents }
}
export function emptyState(): State {
  return {
    schemaVersion: 1,
    nextInvoice: 1,
    settings: {
      teacherName: '',
      email: '',
      address: '',
      currency: 'CAD',
      paymentInstructions: '',
      reportDay: 1,
      notifications: true,
      launchAtLogin: false,
      ccStudents: true,
      taxName: 'Tax',
      taxPercent: 0,
    },
    families: [],
    students: [],
    classes: [],
    series: [],
    lessons: [],
    deletedLessons: [],
    deletedStudentIds: [],
    deletedFamilyIds: [],
    documents: [],
    snoozes: {},
    notified: {},
  }
}
export function claimedPairs(state: State): Set<string> {
  return new Set(
    state.documents.flatMap((d) =>
      d.kind === 'invoice' && !d.voidedAt ? d.items.map((i) => `${i.lessonId}:${i.studentId}`) : [],
    ),
  )
}
export function invoiceItems(
  state: State,
  familyId: string,
  from: string,
  to: string,
): Invoice['items'] {
  const claims = claimedPairs(state)
  return state.lessons
    .filter((l) => l.date >= from && l.date <= to && l.status === 'completed')
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((l) =>
      l.participants
        .filter(
          (p) =>
            state.students.some((s) => s.id === p.studentId && s.familyId === familyId) &&
            p.billable &&
            !claims.has(`${l.id}:${p.studentId}`),
        )
        .map((p) => ({
          lessonId: l.id,
          studentId: p.studentId,
          description: `${formatDate(l.date)} · ${state.students.find((s) => s.id === p.studentId)!.name} · ${l.topic || 'Programming lesson'} · ${l.duration} min${p.rateType === 'hour' ? ` @ ${money(p.rateCents, state.settings.currency)}/hr` : ''}`,
          amountCents: charge(l, p),
        })),
    )
}
export function linkedInvoice(state: State, document: Document): Invoice | undefined {
  return document.kind === 'report' && document.invoiceId
    ? state.documents.find(
        (d): d is Invoice => d.id === document.invoiceId && d.kind === 'invoice' && !d.voidedAt,
      )
    : undefined
}

export function reportInvoicePlan(state: State, studentId: string, from: string, to: string) {
  const student = state.students.find((s) => s.id === studentId)
  const familyId = student?.familyId || ''
  const report = state.documents.find(
    (d): d is Report =>
      d.kind === 'report' &&
      !d.voidedAt &&
      d.studentId === studentId &&
      d.from === from &&
      d.to === to,
  )
  const items = invoiceItems(state, familyId, from, to)
  const allItems = invoiceItems({ ...state, documents: [] }, familyId, from, to)
  const pairs = new Set(allItems.map((i) => `${i.lessonId}:${i.studentId}`))
  const invoice = state.documents.find(
    (d): d is Invoice =>
      d.kind === 'invoice' &&
      !d.voidedAt &&
      d.familyId === familyId &&
      d.items.length === pairs.size &&
      pairs.size > 0 &&
      d.items.every((i) => pairs.has(`${i.lessonId}:${i.studentId}`)),
  )
  return {
    report,
    invoice,
    items,
    familyId,
    splitInvoices: !invoice && items.length !== allItems.length,
  }
}

export function studentCc(state: State, documents: Document[]): string[] {
  if (!state.settings.ccStudents) return []
  const ids = new Set(
    documents.flatMap((d) =>
      d.kind === 'report' ? [d.studentId] : d.items.map((i) => i.studentId),
    ),
  )
  const seen = new Set(documents.map((d) => d.recipient.email.toLowerCase()))
  return state.students
    .filter((s) => ids.has(s.id))
    .flatMap((s) => s.emails)
    .filter((email) => {
      const key = email.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

export function lessonHasEnded(
  lesson: Pick<Lesson, 'date' | 'time' | 'duration'>,
  now = new Date(),
): boolean {
  const end = new Date(`${lesson.date}T${lesson.time}:00`).getTime() + lesson.duration * 60000
  return end <= now.getTime()
}

export function pendingTasks(state: State, now = new Date()): Task[] {
  const today = localDay(now),
    tasks: Task[] = [],
    claims = claimedPairs(state)
  for (const l of state.lessons) {
    if (
      (l.status === 'scheduled' && lessonHasEnded(l, now)) ||
      (l.status === 'completed' && (!l.topic.trim() || !l.work.trim()))
    )
      tasks.push({
        key: `lesson:${l.id}`,
        kind: 'lesson',
        targetId: l.id,
        label: l.status === 'scheduled' ? 'Record lesson' : 'Finish lesson notes',
        detail: `${formatDate(l.date)} · ${l.participants.map((p) => state.students.find((s) => s.id === p.studentId)?.name).join(', ')}`,
      })
  }
  const months = [
    ...new Set(
      state.lessons
        .filter((l) => l.status === 'completed' && l.date < monthRange(today)[0])
        .map((l) => l.date.slice(0, 7)),
    ),
  ].sort()
  for (const month of months) {
    const [from, to] = monthRange(month + '-01'),
      dueMonth = addDays(to, 1)
    if (today < `${dueMonth.slice(0, 7)}-${String(state.settings.reportDay).padStart(2, '0')}`)
      continue
    for (const s of state.students) {
      const lessons = state.lessons.filter(
        (l) =>
          l.status === 'completed' &&
          l.date >= from &&
          l.date <= to &&
          l.participants.some((p) => p.studentId === s.id && p.attendance === 'present'),
      )
      const covered = state.documents.filter(
        (d): d is Report => d.kind === 'report' && !d.voidedAt && d.studentId === s.id,
      )
      if (lessons.some((l) => !covered.some((d) => d.lessonIds.includes(l.id))))
        tasks.push({
          key: `report:${s.id}:${month}`,
          kind: 'report',
          targetId: s.id,
          from,
          to,
          label: 'Create monthly report',
          detail: `${s.name} · ${new Date(from + 'T12:00:00').toLocaleDateString('en-CA', { month: 'long', year: 'numeric' })}`,
        })
    }
  }
  for (const f of state.families) {
    const lessons = state.lessons.filter(
      (l) =>
        l.status === 'completed' &&
        l.participants.some(
          (p) =>
            p.billable &&
            state.students.some((s) => s.id === p.studentId && s.familyId === f.id) &&
            !claims.has(`${l.id}:${p.studentId}`),
        ),
    )
    const periods = [
      ...new Set(
        lessons
          .filter((l) => f.billing === 'per_lesson' || l.date < monthRange(today)[0])
          .map((l) => (f.billing === 'per_lesson' ? l.date : l.date.slice(0, 7))),
      ),
    ].sort()
    for (const period of periods) {
      const [from, to] = f.billing === 'monthly' ? monthRange(period + '-01') : [period, period]
      tasks.push({
        key: `invoice:${f.id}:${period}`,
        kind: 'invoice',
        targetId: f.id,
        from,
        to,
        label: 'Create invoice',
        detail: `${f.name} · ${f.billing === 'monthly' ? new Date(from + 'T12:00:00').toLocaleDateString('en-CA', { month: 'long', year: 'numeric' }) : formatDate(from)}`,
      })
    }
  }
  for (const d of state.documents.filter((d) => !d.voidedAt)) {
    const invoice = linkedInvoice(state, d)
    const bundledInvoice =
      d.kind === 'invoice' &&
      state.documents.some((r) => r.kind === 'report' && !r.voidedAt && r.invoiceId === d.id)
    if ((!d.sentAt || (invoice && !invoice.sentAt)) && !bundledInvoice)
      tasks.push({
        key: `send:${d.id}`,
        kind: 'send',
        targetId: d.id,
        label: `Send ${invoice ? 'report + invoice' : d.kind}`,
        detail: d.title,
      })
    if (d.kind === 'invoice' && d.dueDate < today && balance(d) > 0)
      tasks.push({
        key: `payment:${d.id}`,
        kind: 'payment',
        targetId: d.id,
        label: 'Payment overdue',
        detail: `${d.recipient.family} · ${money(balance(d), d.issuer.currency)} · due ${formatDate(d.dueDate)}`,
      })
  }
  return tasks.filter((t) => !state.snoozes[t.key] || new Date(state.snoozes[t.key]) <= now)
}
