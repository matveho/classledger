import { useEffect, useState } from 'react'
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
  reportInvoicePlan,
  linkedInvoice,
  type Document,
  type Invoice,
  type Report,
} from '../../shared/model'
import { documentHtml } from '../../shared/documents'
import { reportFonts } from './reportFonts'
import { Field, Footer, Modal, Select, Textarea, centsFrom, useUi, useRecordMenu } from './ui'

export function GenerateDocument({
  kind,
  targetId,
  from: initialFrom,
  to: initialTo,
  onCreated,
}: {
  kind: 'report' | 'invoice' | 'reportInvoice'
  targetId?: string
  from?: string
  to?: string
  onCreated: (id: string) => void
}) {
  const { state, run, mutate } = useUi()
  const hasReport = kind !== 'invoice',
    hasInvoice = kind !== 'report'
  const [id, setId] = useState(
    targetId || (hasReport ? state.students[0]?.id : state.families[0]?.id) || '',
  )
  const [from, setFrom] = useState(initialFrom || previousMonth()[0]),
    [to, setTo] = useState(initialTo || previousMonth()[1]),
    [message, setMessage] = useState(''),
    [notes, setNotes] = useState(''),
    [credit, setCredit] = useState(0)
  const familyId = hasReport ? state.students.find((s) => s.id === id)?.familyId || '' : id
  const [due, setDue] = useState(
    addDays(localDay(), state.families.find((f) => f.id === familyId)?.termsDays ?? 14),
  )
  const plan = kind === 'reportInvoice' ? reportInvoicePlan(state, id, from, to) : null
  const items = plan?.invoice?.items || (hasInvoice ? invoiceItems(state, familyId, from, to) : [])
  const subtotal = items.reduce((n, i) => n + i.amountCents, 0)
  const lessons = state.lessons.filter(
    (l) =>
      l.date >= from &&
      l.date <= to &&
      l.status === 'completed' &&
      l.participants.some((p) => p.studentId === id && p.attendance === 'present'),
  )
  return (
    <Modal
      title={
        kind === 'reportInvoice'
          ? 'Create report + invoice'
          : hasReport
            ? 'Create parent report'
            : 'Create invoice'
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => {
            const next = await mutate(
              kind === 'report'
                ? { type: 'report', studentId: id, from, to, message }
                : kind === 'reportInvoice'
                  ? {
                      type: 'reportInvoice',
                      studentId: id,
                      from,
                      to,
                      message,
                      creditCents: credit,
                      notes,
                      dueDate: due,
                    }
                  : {
                      type: 'invoice',
                      familyId,
                      from,
                      to,
                      creditCents: credit,
                      notes,
                      dueDate: due,
                    },
            )
            onCreated(
              kind === 'reportInvoice'
                ? reportInvoicePlan(next, id, from, to).report!.id
                : next.documents.at(-1)!.id,
            )
          })
        }}
      >
        <div className="modal-body">
          <Select
            label={hasReport ? 'Student' : 'Family'}
            value={id}
            onChange={(v) => {
              setId(v)
              const family = hasReport ? state.students.find((s) => s.id === v)?.familyId : v
              setDue(
                addDays(localDay(), state.families.find((f) => f.id === family)?.termsDays ?? 14),
              )
            }}
          >
            {(hasReport ? state.students : state.families).map((s) => (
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
              min={from}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          {hasReport ? (
            <>
              <p className="hint">
                {lessons.length} attended {lessons.length === 1 ? 'lesson' : 'lessons'}
              </p>
              {plan?.report ? (
                <p className="hint">Using the saved report for this period.</p>
              ) : (
                <Textarea
                  label="Personal message to parents (optional)"
                  rows={5}
                  value={message}
                  onChange={setMessage}
                />
              )}
            </>
          ) : null}
          {hasInvoice ? (
            <>
              {kind === 'reportInvoice' ? (
                <h3>Invoice · {state.families.find((f) => f.id === familyId)?.name}</h3>
              ) : null}
              {plan?.invoice ? (
                <p className="hint">
                  Using {plan.invoice.number} ·{' '}
                  {money(plan.invoice.totalCents, plan.invoice.issuer.currency)}
                </p>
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
            </>
          ) : null}
        </div>
        <Footer label="Create & preview" />
      </form>
    </Modal>
  )
}

export function DocumentEditor({ id }: { id: string }) {
  const recordMenu = useRecordMenu()
  const { state, busy, run, mutate, notice, close } = useUi(),
    saved = state.documents.find((d) => d.id === id)!
  const attachedInvoice = linkedInvoice(state, saved)
  const billing = saved.kind === 'invoice' ? saved : attachedInvoice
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
    billing
      ? { creditCents: billing.creditCents, dueDate: billing.dueDate, notes: billing.notes }
      : null,
  )
  const [amount, setAmount] = useState(''),
    [paymentDate, setPaymentDate] = useState(localDay()),
    [paymentNote, setPaymentNote] = useState(''),
    [voidReason, setVoidReason] = useState('')
  const editable =
    !saved.sentAt && !saved.voidedAt && (saved.kind === 'report' || !saved.payments.length)
  const invoiceEditable =
    !!billing && !billing.sentAt && !billing.voidedAt && !billing.payments.length
  const reportDirty =
    saved.kind === 'report' &&
    JSON.stringify(report) !==
      JSON.stringify({
        message: saved.message,
        summary: saved.summary,
        progress: saved.progress,
        nextSteps: saved.nextSteps,
      })
  const invoiceDirty =
    !!billing &&
    JSON.stringify(invoice) !==
      JSON.stringify({
        creditCents: billing.creditCents,
        dueDate: billing.dueDate,
        notes: billing.notes,
      })
  const dirty = reportDirty || invoiceDirty
  useEffect(
    () =>
      window.ledger.onPreviewContextMenu(() =>
        recordMenu(
          null,
          { kind: 'document', id, editing: true, dirty },
          { deleted: close, voided: close },
        ),
      ),
    [recordMenu, id, dirty, close],
  )
  let invoicePreview = billing
  if (billing && invoice) {
    try {
      invoicePreview = {
        ...billing,
        ...invoice,
        ...invoiceTotals(billing.items, invoice.creditCents, billing.issuer.taxPercent),
      }
    } catch {
      invoicePreview = billing
    }
  }
  const preview: Document =
    saved.kind === 'report' && report ? { ...saved, ...report } : invoicePreview || saved
  const sent = !!saved.sentAt && (!attachedInvoice || !!attachedInvoice.sentAt)
  const save = () =>
    run(async () => {
      await mutate(
        saved.kind === 'report'
          ? attachedInvoice
            ? {
                type: 'editReportInvoice',
                id,
                ...report!,
                ...(invoiceDirty ? { invoice: invoice! } : {}),
              }
            : { type: 'editReport', id, ...report! }
          : { type: 'editInvoice', id, ...invoice! },
      )
      notice('Changes saved.')
    })
  return (
    <Modal
      title={
        saved.kind === 'report'
          ? `${saved.studentName} · ${attachedInvoice ? 'Report + invoice' : 'Parent report'}`
          : saved.number
      }
      wide
      guard={dirty || !!amount || !!voidReason}
      onContextMenu={(e) =>
        recordMenu(
          e,
          { kind: 'document', id, editing: true, dirty },
          { deleted: close, voided: close },
        )
      }
    >
      <div className="document-toolbar">
        <div className="document-status">
          <span className={`tag ${sent ? 'good' : ''}`}>
            {saved.voidedAt ? 'Void' : sent ? 'Sent' : 'Not sent'}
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
              className={!sent ? 'primary' : ''}
              disabled={busy || dirty}
              onClick={() => {
                if (sent && !window.confirm('Clear the recorded sent date?')) return
                run(async () => {
                  await mutate({ type: 'sent', id, sent: !sent })
                  notice(sent ? 'Sent status cleared.' : 'Marked as sent.')
                })
              }}
            >
              <Check size={16} />
              {sent ? 'Undo sent' : 'Mark sent'}
            </button>
          </div>
        ) : null}
      </div>
      {dirty ? (
        <p className="callout">Save your edits before exporting or marking this document sent.</p>
      ) : null}
      {saved.voidedAt ? (
        <p className="callout">Voided{saved.voidReason ? `: ${saved.voidReason}` : ''}</p>
      ) : null}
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
            </>
          ) : null}
          {billing && invoice ? (
            <>
              {attachedInvoice ? <h3>Invoice {billing.number}</h3> : null}
              <div className="invoice-total">
                <span>Outstanding</span>
                <strong>{money(balance(billing), billing.issuer.currency)}</strong>
              </div>
              <Field
                label="Due date"
                type="date"
                value={invoice.dueDate}
                disabled={!invoiceEditable}
                onChange={(e) => setInvoice({ ...invoice, dueDate: e.target.value })}
              />
              <Field
                label={`Credit (${billing.issuer.currency})`}
                type="number"
                min="0"
                max={billing.items.reduce((n, i) => n + i.amountCents, 0) / 100}
                step="0.01"
                value={invoice.creditCents / 100}
                disabled={!invoiceEditable}
                onChange={(e) => setInvoice({ ...invoice, creditCents: centsFrom(e.target.value) })}
              />
              <Textarea
                label="Invoice note"
                disabled={!invoiceEditable}
                value={invoice.notes}
                onChange={(v) => setInvoice({ ...invoice, notes: v })}
              />
            </>
          ) : null}
          {editable || invoiceEditable ? (
            <button className="primary full" disabled={busy || !dirty} onClick={save}>
              Save changes
            </button>
          ) : null}
          {billing && !billing.voidedAt ? (
            <section className="payment-section">
              <h3>Payments</h3>
              {billing.payments.map((p) => (
                <div className="payment-row" key={p.id}>
                  <div>
                    <strong>{money(p.amountCents, billing.issuer.currency)}</strong>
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
                          await mutate({ type: 'removePayment', id: billing.id, paymentId: p.id })
                        })
                    }}
                  >
                    Remove
                  </button>
                </div>
              ))}
              {balance(billing) > 0 ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    run(async () => {
                      await mutate({
                        type: 'payment',
                        id: billing.id,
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
                      label={`Amount (${billing.issuer.currency})`}
                      type="number"
                      min="0.01"
                      max={balance(billing) / 100}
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
          {!saved.voidedAt && saved.kind === 'report' ? (
            <button
              className="text-button danger"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await mutate({ type: 'void', id })
                  close()
                })
              }
            >
              Void report
            </button>
          ) : null}
          {!saved.voidedAt && saved.kind === 'invoice' ? (
            <details className="details-field">
              <summary>Void this {saved.kind}</summary>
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
          <button
            className="text-button danger"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Are you sure you want to delete this ${saved.kind}?`))
                run(async () => {
                  await mutate({ type: 'deleteDocument', id })
                  close()
                })
            }}
          >
            Delete {saved.kind}
          </button>
        </div>
        <div className="document-preview">
          <iframe
            title={`${attachedInvoice ? 'Report + invoice' : saved.kind === 'report' ? 'Parent report' : 'Invoice'} preview`}
            sandbox=""
            srcDoc={documentHtml(
              preview,
              reportFonts,
              attachedInvoice ? invoicePreview : undefined,
            )}
          />
        </div>
      </div>
    </Modal>
  )
}
