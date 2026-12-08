import { balance, formatDate, money, type Document, type Invoice } from './model'

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
}
const e = escapeHtml
const paragraphs = (text: string) =>
  text
    .split(/\n\s*\n/)
    .filter((t) => t.trim())
    .map((p) => `<p>${e(p).replace(/\n/g, '<br>')}</p>`)
    .join('')
function reportText(text: string): string {
  return text
    .split(/\n\s*\n/)
    .filter((t) => t.trim())
    .map((block) => {
      const [first, ...rest] = block.split('\n')
      return rest.length && /^[A-Za-z]+ \d{1,2}, \d{4}/.test(first)
        ? `<div class="entry"><h3>${e(first)}</h3>${paragraphs(rest.join('\n'))}</div>`
        : paragraphs(block)
    })
    .join('')
}

function documentBody(d: Document): string {
  const metadata = (pairs: [string, string][]) =>
    `<dl>${pairs.map(([key, value]) => `<dt>${e(key)}</dt><dd>${e(value)}</dd>`).join('')}</dl>`
  let body: string
  if (d.kind === 'report') {
    body = `<header><h1>PROGRAMMING REPORT</h1>${metadata([
      ['Student', d.studentName],
      ['Period', `${formatDate(d.from)} – ${formatDate(d.to)}`],
    ])}</header>
      ${d.message.trim() ? `<section class="message">${paragraphs(d.message)}</section>` : ''}
      <section><h2>LESSONS</h2>${reportText(d.summary) || '<p>No lesson summary recorded.</p>'}</section>
      ${d.progress.trim() ? `<section><h2>PROGRESS</h2>${reportText(d.progress)}</section>` : ''}
      ${d.nextSteps.trim() ? `<section><h2>NEXT STEPS</h2>${paragraphs(d.nextSteps)}</section>` : ''}
      <footer><strong>${e(d.issuer.teacherName)}</strong>${d.issuer.email ? `<br>${e(d.issuer.email)}` : ''}</footer>`
  } else {
    const m = (n: number) => money(n, d.issuer.currency)
    body = `<header><h1>INVOICE ${e(d.number)}</h1>${metadata([
      ['From', d.issuer.teacherName],
      [
        'Bill to',
        `${d.recipient.family}${d.recipient.name !== d.recipient.family ? ` / ${d.recipient.name}` : ''}`,
      ],
      ['Issued', formatDate(d.date)],
      ['Due', formatDate(d.dueDate)],
    ])}${d.issuer.address ? `<p class="address">${e(d.issuer.address).replace(/\n/g, '<br>')}</p>` : ''}</header>
      <table><thead><tr><th>LESSON</th><th class="amount">${e(d.issuer.currency)}</th></tr></thead><tbody>${d.items.map((i) => `<tr><td>${e(i.description)}</td><td class="amount">${m(i.amountCents)}</td></tr>`).join('')}</tbody></table>
      <div class="totals"><div><span>Subtotal</span><span>${m(d.items.reduce((n, i) => n + i.amountCents, 0))}</span></div>${d.creditCents ? `<div><span>Credit</span><span>−${m(d.creditCents)}</span></div>` : ''}${d.issuer.taxPercent ? `<div><span>${e(d.issuer.taxName || 'Tax')} (${d.issuer.taxPercent}%)</span><span>${m(d.taxCents)}</span></div>` : ''}<div class="total"><strong>Total</strong><strong>${m(d.totalCents)}</strong></div>${d.payments.length ? `<div><span>Paid</span><span>${m(d.totalCents - balance(d))}</span></div><div class="total"><strong>Balance</strong><strong>${m(balance(d))}</strong></div>` : ''}</div>
      ${d.issuer.paymentInstructions ? `<section><h2>PAYMENT</h2>${paragraphs(d.issuer.paymentInstructions)}</section>` : ''}${d.notes ? `<section><h2>NOTES</h2>${paragraphs(d.notes)}</section>` : ''}${d.issuer.email ? `<footer>${e(d.issuer.email)}</footer>` : ''}`
  }
  return `${d.voidedAt ? `<p class="void">VOID${d.voidReason ? ': ' + e(d.voidReason) : ''}</p>` : ''}${body}`
}

export function documentHtml(d: Document, fonts = '', invoice?: Invoice): string {
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:"><title>${e(d.title)}</title><style>${fonts}
    @page{size:letter;margin:18mm 18mm 20mm}
    *{box-sizing:border-box}body{margin:0;color:#171717;font:10pt/1.55 PlexMono,'Courier New',monospace;overflow-wrap:anywhere;font-synthesis:none}
    h1{font-size:13pt;line-height:1.4;font-weight:600;margin:0 0 18px}header{border-bottom:1px solid #333;padding-bottom:16px;margin-bottom:23px}dl{display:grid;grid-template-columns:74px 1fr;gap:4px 12px;margin:0;font-size:9.5pt}dt,dd{margin:0}dt{color:#555}dd{font-weight:400}
    h2{font-size:10pt;font-weight:600;margin:0 0 10px;break-after:avoid}h3{font-size:9.5pt;font-weight:600;margin:0 0 5px;break-after:avoid}p{margin:0 0 12px;orphans:3;widows:3}section{margin-bottom:24px}.entry{margin-bottom:15px}.entry p{margin-bottom:0}.message{margin-bottom:25px}footer{border-top:1px solid #aaa;padding-top:12px;font-size:9pt;line-height:1.6;break-inside:avoid}
    table{width:100%;border-collapse:collapse;font-size:9pt}th{text-align:left;font-size:9pt;padding:8px 0;border-bottom:1px solid #333}td{padding:12px 10px 12px 0;vertical-align:top;border-bottom:1px solid #ccc}thead{display:table-header-group}tr{break-inside:avoid}.amount{text-align:right;white-space:nowrap;padding-left:16px}.totals{max-width:300px;margin:20px 0 28px auto;break-inside:avoid}.totals>div{display:flex;justify-content:space-between;gap:20px;padding:3px 0}.total{border-top:1px solid #333;margin-top:7px;padding-top:8px!important}.address{font-size:9pt;margin-top:12px;margin-bottom:0}.void{border:1px solid #333;padding:10px;margin-bottom:20px;font-weight:600}
    .invoice-appendix{break-before:page}
    @media screen{body{padding:32px;max-width:816px;margin:auto}.invoice-appendix{margin-top:48px;padding-top:32px;border-top:1px dashed #aaa}}
    </style></head><body>${documentBody(d)}${invoice ? `<article class="invoice-appendix">${documentBody(invoice)}</article>` : ''}</body></html>`
}

export function emailText(d: Document, cc: string[] = [], invoice?: Invoice): string {
  const greeting = `Hello ${d.recipient.name || 'there'},`
  const content =
    d.kind === 'report'
      ? `Please find ${d.studentName}'s programming report for ${formatDate(d.from)} to ${formatDate(d.to)}${invoice ? ` and invoice ${invoice.number}` : ''} attached${invoice ? ' in one PDF' : ''}.${invoice ? ` The invoice total is ${money(invoice.totalCents, invoice.issuer.currency)}, due ${formatDate(invoice.dueDate)}.${invoice.issuer.paymentInstructions ? `\n\n${invoice.issuer.paymentInstructions}` : ''}` : ''}`
      : `Please find invoice ${d.number} attached. The total is ${money(d.totalCents, d.issuer.currency)}, due ${formatDate(d.dueDate)}.${d.issuer.paymentInstructions ? `\n\n${d.issuer.paymentInstructions}` : ''}`
  return `To: ${d.recipient.email}${cc.length ? `\nCc: ${cc.join(', ')}` : ''}\nSubject: ${d.kind === 'report' ? `${d.studentName} — programming ${invoice ? 'report + invoice' : 'progress report'}` : `Invoice ${d.number} — ${d.recipient.family}`}\n\n${greeting}\n\n${content}\n\n${d.issuer.teacherName}`
}
