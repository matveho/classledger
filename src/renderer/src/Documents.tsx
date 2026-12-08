import { useState } from 'react'
import { Check, Copy, Download } from 'lucide-react'
import {
  addDays,
  balance,
  formatDate,
  invoiceItems,
  invoiceTotals,
  localDay,
  money,
  previousMonth,
  type Document,
  type Invoice,
  type Report,
} from '../../shared/model'
import { documentHtml } from '../../shared/documents'
import { reportFonts } from './reportFonts'
import { Field, Footer, Modal, Select, Textarea, centsFrom, useUi } from './ui'

export function GenerateDocument({
  kind,
  targetId,
  from: initialFrom,
  to: initialTo,
  onCreated,
}: {
  kind: 'report' | 'invoice'
  targetId?: string
  from?: string
  to?: string
  onCreated: (id: string) => void
}) {
  const { state, run, mutate } = useUi(),
    [id, setId] = useState(
      targetId || (kind === 'report' ? state.students[0]?.id : state.families[0]?.id) || '',
    )
  const [from, setFrom] = useState(initialFrom || previousMonth()[0]),
    [to, setTo] = useState(initialTo || previousMonth()[1]),
    [message, setMessage] = useState(''),
    [notes, setNotes] = useState(''),
    [credit, setCredit] = useState(0)
  const [due, setDue] = useState(
    addDays(localDay(), state.families.find((f) => f.id === id)?.termsDays ?? 14),
  )
  const items = kind === 'invoice' ? invoiceItems(state, id, from, to) : []
  const subtotal = items.reduce((n, i) => n + i.amountCents, 0)
  const lessons = state.lessons.filter(
    (l) =>
      l.date >= from &&
      l.date <= to &&
      l.status === 'completed' &&
      l.participants.some((p) => p.studentId === id && p.attendance === 'present'),
  )
  return (
    <Modal title={kind === 'report' ? 'Create parent report' : 'Create invoice'}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => {
            const next = await mutate(
              kind === 'report'
                ? { type: 'report', studentId: id, from, to, message }
                : {
                    type: 'invoice',
                    familyId: id,
                    from,
                    to,
                    creditCents: credit,
                    notes,
                    dueDate: due,
                  },
            )
            onCreated(next.documents.at(-1)!.id)
          })
        }}
      >
        <div className="modal-body">
          <Select
            label={kind === 'report' ? 'Student' : 'Family'}
            value={id}
            onChange={(v) => {
              setId(v)
              if (kind === 'invoice')
                setDue(addDays(localDay(), state.families.find((f) => f.id === v)?.termsDays ?? 14))
            }}
          >
            {(kind === 'report' ? state.students : state.families).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <div className="form-grid">
            <Field
              label="From"
              type="date"
              required
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <Field
              label="Through"
              type="date"
              required
              value={to}
              min={from}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          {kind === 'report' ? (
            <>
              <p className="hint">
                {lessons.length} attended {lessons.length === 1 ? 'lesson' : 'lessons'} in this
                period. Monthly reporting is the default; choose any range for a shorter report.
              </p>
              <Textarea
                label="Personal message to parents (optional)"
                rows={6}
                value={message}
                onChange={setMessage}
              />
              <p className="hint">
                Your message appears before the lesson summary. You can edit the entire report in
                the preview.
              </p>
            </>
          ) : (
            <>
              <div className="charge-preview">
                {items.map((i) => (
                  <div key={`${i.lessonId}:${i.studentId}`}>
                    <span>{i.description}</span>
                    <strong>{money(i.amountCents, state.settings.currency)}</strong>
                  </div>
                ))}
                {!items.length ? <p>No uninvoiced lessons in this period.</p> : null}
              </div>
              <div className="form-grid">
                <Field
                  label={`Credit (${state.settings.currency})`}
                  type="number"
                  min="0"
                  max={subtotal / 100}
                  step="0.01"
                  value={credit / 100}
                  onChange={(e) => setCredit(centsFrom(e.target.value))}
                />
                <Field
                  label="Due date"
                  type="date"
                  required
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </div>
              <Textarea label="Invoice note (optional)" value={notes} onChange={setNotes} />
              <div className="invoice-total">
                <span>
                  Total
                  {state.settings.taxPercent
                    ? ` including ${state.settings.taxPercent}% ${state.settings.taxName}`
                    : ''}
                </span>
                <strong>
                  {money(
                    Math.max(0, subtotal - credit) +
                      Math.round(
                        (Math.max(0, subtotal - credit) * state.settings.taxPercent) / 100,
                      ),
                    state.settings.currency,
                  )}
                </strong>
              </div>
            </>
          )}
        </div>
        <Footer label="Create & preview" />
      </form>
    </Modal>
  )
}

export function DocumentEditor({ id }: { id: string }) {
  const { state, busy, run, mutate, notice, close } = useUi(),
    saved = state.documents.find((d) => d.id === id)!
  const [report, setReport] = useState(() =>
    saved.kind === 'report'
      ? {
          message: saved.message,
          summary: saved.summary,
          progress: saved.progress,
          nextSteps: saved.nextSteps,
        }
      : null,
  )
  const [invoice, setInvoice] = useState(() =>
    saved.kind === 'invoice'
      ? { creditCents: saved.creditCents, dueDate: saved.dueDate, notes: saved.notes }
      : null,
  )
  const [amount, setAmount] = useState(''),
    [paymentDate, setPaymentDate] = useState(localDay()),
    [paymentNote, setPaymentNote] = useState(''),
    [voidReason, setVoidReason] = useState('')
  const editable =
    !saved.sentAt && !saved.voidedAt && (saved.kind === 'report' || !saved.payments.length)
  const dirty =
    saved.kind === 'report'
      ? JSON.stringify(report) !==
        JSON.stringify({
          message: saved.message,
          summary: saved.summary,
          progress: saved.progress,
          nextSteps: saved.nextSteps,
        })
      : JSON.stringify(invoice) !==
        JSON.stringify({
          creditCents: saved.creditCents,
          dueDate: saved.dueDate,
          notes: saved.notes,
        })
  let preview: Document = { ...saved }
  if (saved.kind === 'report' && report) preview = { ...saved, ...report }
  if (saved.kind === 'invoice' && invoice) {
    try {
      preview = {
        ...saved,
        ...invoice,
        ...invoiceTotals(saved.items, invoice.creditCents, saved.issuer.taxPercent),
      }
    } catch {
      preview = saved
    }
  }
  const save = () =>
    run(async () => {
      await mutate(
        saved.kind === 'report'
          ? { type: 'editReport', id, ...report! }
          : { type: 'editInvoice', id, ...invoice! },
      )
      notice('Changes saved.')
    })
  return (
    <Modal
      title={saved.kind === 'report' ? `${saved.studentName} · Parent report` : saved.number}
      wide
      guard={dirty || !!amount || !!voidReason}
    >
      <div className="document-toolbar">
        <div className="document-status">
          <span className={`tag ${saved.sentAt ? 'good' : ''}`}>
            {saved.voidedAt ? 'Void' : saved.sentAt ? 'Sent' : 'Not sent'}
          </span>
          {saved.exportedAt ? (
            <span className="muted">
              PDF exported {new Date(saved.exportedAt).toLocaleDateString()}
            </span>
          ) : null}
        </div>
        {!saved.voidedAt ? (
          <div className="toolbar">
            <button
              disabled={busy || dirty}
              onClick={() =>
                run(async () => {
                  const result = await window.ledger.exportPdf(id)
                  if (result) notice(`PDF saved to ${result.path}`)
                })
              }
            >
              <Download size={16} /> Export PDF
            </button>
            <button
              disabled={busy || dirty}
              onClick={() =>
                run(async () => {
                  await window.ledger.copyEmail(id)
                  notice('Email text copied. Attach the exported PDF in your email app.')
                })
              }
            >
              <Copy size={16} /> Copy email
            </button>
            <button
              className={!saved.sentAt ? 'primary' : ''}
              disabled={busy || dirty}
              onClick={() => {
                if (saved.sentAt && !window.confirm('Clear the recorded sent date?')) return
                run(async () => {
                  await mutate({ type: 'sent', id, sent: !saved.sentAt })
                  notice(saved.sentAt ? 'Sent status cleared.' : 'Marked as sent.')
                })
              }}
            >
              <Check size={16} />
              {saved.sentAt ? 'Undo sent' : 'Mark sent'}
            </button>
          </div>
        ) : null}
      </div>
      {dirty ? (
        <p className="callout">Save your edits before exporting or marking this document sent.</p>
      ) : null}
      {saved.voidedAt ? <p className="callout">Voided: {saved.voidReason}</p> : null}
      <div className="document-layout">
        <div className="document-fields">
          {saved.kind === 'report' && report ? (
            <>
              <div className="muted">
                {formatDate(saved.from)} – {formatDate(saved.to)}
              </div>
              <Textarea
                label="Personal message"
                rows={5}
                disabled={!editable}
                value={report.message}
                onChange={(v) => setReport({ ...report, message: v })}
              />
              <Textarea
                label="What we worked on"
                rows={8}
                disabled={!editable}
                value={report.summary}
                onChange={(v) => setReport({ ...report, summary: v })}
              />
              <Textarea
                label="Progress"
                rows={5}
                disabled={!editable}
                value={report.progress}
                onChange={(v) => setReport({ ...report, progress: v })}
              />
              <Textarea
                label="Next steps"
                rows={3}
                disabled={!editable}
                value={report.nextSteps}
                onChange={(v) => setReport({ ...report, nextSteps: v })}
              />
              <p className="hint">
                This report is a saved copy. Later changes to lesson notes do not change it. Private
                notes are never included.
              </p>
            </>
          ) : null}
          {saved.kind === 'invoice' && invoice ? (
            <>
              <div className="invoice-total">
                <span>Outstanding</span>
                <strong>{money(balance(saved), saved.issuer.currency)}</strong>
              </div>
              <Field
                label="Due date"
                type="date"
                value={invoice.dueDate}
                disabled={!editable}
                onChange={(e) => setInvoice({ ...invoice, dueDate: e.target.value })}
              />
              <Field
                label={`Credit (${saved.issuer.currency})`}
                type="number"
                min="0"
                max={saved.items.reduce((n, i) => n + i.amountCents, 0) / 100}
                step="0.01"
                value={invoice.creditCents / 100}
                disabled={!editable}
                onChange={(e) => setInvoice({ ...invoice, creditCents: centsFrom(e.target.value) })}
              />
              <Textarea
                label="Invoice note"
                disabled={!editable}
                value={invoice.notes}
                onChange={(v) => setInvoice({ ...invoice, notes: v })}
              />
            </>
          ) : null}
          {editable ? (
            <button className="primary full" disabled={busy || !dirty} onClick={save}>
              Save changes
            </button>
          ) : null}
          {saved.kind === 'invoice' && !saved.voidedAt ? (
            <section className="payment-section">
              <h3>Payments</h3>
              {saved.payments.map((p) => (
                <div className="payment-row" key={p.id}>
                  <div>
                    <strong>{money(p.amountCents, saved.issuer.currency)}</strong>
                    <span>
                      {formatDate(p.date)}
                      {p.note ? ` · ${p.note}` : ''}
                    </span>
                  </div>
                  <button
                    className="text-button danger"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm('Remove this recorded payment?'))
                        run(async () => {
                          await mutate({ type: 'removePayment', id, paymentId: p.id })
                        })
                    }}
                  >
                    Remove
                  </button>
                </div>
              ))}
              {balance(saved) > 0 ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    run(async () => {
                      await mutate({
                        type: 'payment',
                        id,
                        amountCents: centsFrom(amount),
                        date: paymentDate,
                        note: paymentNote,
                      })
                      setAmount('')
                      setPaymentNote('')
                      notice('Payment recorded.')
                    })
                  }}
                >
                  <div className="form-grid">
                    <Field
                      label={`Amount (${saved.issuer.currency})`}
                      type="number"
                      min="0.01"
                      max={balance(saved) / 100}
                      step="0.01"
                      value={amount}
                      required
                      onChange={(e) => setAmount(e.target.value)}
                    />
                    <Field
                      label="Payment date"
                      type="date"
                      required
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                    />
                  </div>
                  <Field
                    label="Reference (optional)"
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                  />
                  <button type="submit" disabled={busy || dirty}>
                    Record payment
                  </button>
                </form>
              ) : (
                <p className="hint">Paid in full.</p>
              )}
            </section>
          ) : null}
          {!saved.voidedAt ? (
            <details className="details-field">
              <summary>Void this {saved.kind}</summary>
              <p className="hint">
                Keeps the document in your history. Voiding an invoice makes its lessons available
                to invoice again.
              </p>
              <Field
                label="Reason"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
              />
              <button
                className="danger"
                disabled={
                  busy ||
                  !voidReason.trim() ||
                  (saved.kind === 'invoice' && saved.payments.length > 0)
                }
                onClick={() => {
                  if (window.confirm(`Void this ${saved.kind}?`))
                    run(async () => {
                      await mutate({ type: 'void', id, reason: voidReason })
                      close()
                    })
                }}
              >
                Void {saved.kind}
              </button>
              {saved.kind === 'invoice' && saved.payments.length ? (
                <p className="hint">Remove recorded payments first.</p>
              ) : null}
            </details>
          ) : null}
        </div>
        <div className="document-preview">
          <iframe
            title={`${saved.kind === 'report' ? 'Parent report' : 'Invoice'} preview`}
            sandbox=""
            srcDoc={documentHtml(preview, reportFonts)}
          />
        </div>
      </div>
    </Modal>
  )
}
