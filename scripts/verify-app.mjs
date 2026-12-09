import { _electron as electron, expect } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const localDay = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const now = new Date()
const periodStart = localDay(new Date(now.getFullYear(), now.getMonth() - 1, 1))
const lessonDate = localDay(new Date(now.getFullYear(), now.getMonth() - 1, 6))
const dueDate = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14))

const output = resolve(process.env.CLASSLEDGER_VERIFY_OUTPUT || 'verification/app')
mkdirSync(output, { recursive: true })
const dataDir =
  process.env.CLASSLEDGER_VERIFY_DATA || mkdtempSync(join(tmpdir(), 'classledger-app-'))
const launch = () =>
  electron.launch({
    ...(process.env.CLASSLEDGER_EXECUTABLE
      ? { executablePath: process.env.CLASSLEDGER_EXECUTABLE, args: [] }
      : { args: [resolve('.')] }),
    env: { ...process.env, CLASSLEDGER_DATA_DIR: dataDir },
    timeout: 30000,
  })
let app = await launch()
const errors = []
try {
  let page = await app.firstWindow()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  await expect(page.getByRole('heading', { name: 'Ready for class?', exact: true })).toBeVisible()
  await page.screenshot({ path: join(output, '01-empty.png') })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Your name / business name').fill('Alex Morgan')
  await page.getByLabel('Your email', { exact: true }).fill('alex@example.com')
  await page
    .getByLabel('Payment instructions')
    .fill('Please pay by e-transfer to alex@example.com. Include the invoice number.')
  await page.getByLabel('Tax rate (%)').fill('5')
  await page.getByLabel('Tax label').fill('GST')
  await page.getByRole('button', { name: 'Save settings', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.getByRole('button', { name: 'Students', exact: true }).click()
  await page.getByRole('button', { name: 'Add family', exact: true }).first().click()
  await page.getByLabel('Family name', { exact: true }).fill('Rivera family')
  await page.getByLabel('Parent / contact name').fill('Sam Rivera')
  await page.getByLabel('Parent email').fill('sam@example.com')
  await page.getByLabel('Rate (CAD)', { exact: true }).fill('45')
  await page.getByRole('button', { name: 'Save family', exact: true }).click()
  await page.getByRole('button', { name: 'Add student', exact: true }).click()
  await page.getByLabel('Student name').fill('Jordan Rivera')
  await page.getByRole('button', { name: 'Save student', exact: true }).click()
  await page.getByRole('button', { name: 'Close dialog' }).click()

  await page.getByRole('button', { name: 'Record lesson', exact: true }).first().click()
  await page.getByLabel('Date', { exact: true }).fill(lessonDate)
  await page.getByLabel('Duration (minutes)').fill('90')
  await page.getByLabel('Jordan Rivera', { exact: true }).check()
  await page.getByLabel('Topic / project').fill('Genetic algorithms')
  await page
    .getByLabel('What we worked on', { exact: true })
    .fill(
      'Built a population simulator in Python and explored how mutation and selection affect its behaviour.',
    )
  await expect(page.getByLabel('Progress / independence')).toBeHidden()
  await expect(page.getByLabel('Rate (CAD)', { exact: true })).toHaveCount(0)
  await page.getByText('Jordan Rivera · Attendance & progress', { exact: true }).click()
  await page
    .getByLabel('Progress / independence')
    .fill(
      'Jordan explained the selection process independently and used the debugger to locate a logic error.',
    )
  await page
    .getByLabel('Needs more practice')
    .fill('Tracing nested loops and comparing experimental results.')
  await page
    .getByLabel('Next steps', { exact: true })
    .fill('Compare two fitness functions and explain the difference in the results.')
  await page.getByText('Private class notes', { exact: true }).click()
  await page.getByLabel('Only visible to you').fill('PRIVATE_CLASS_SENTINEL')
  await page.getByText('Private student notes', { exact: true }).click()
  await page.getByLabel('Private notes for Jordan Rivera').fill('PRIVATE_STUDENT_SENTINEL')
  await page.getByRole('button', { name: 'Save lesson', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByLabel('Lesson month').fill(periodStart.slice(0, 7))
  await expect(page.getByRole('button', { name: /Genetic algorithms Jordan Rivera/ })).toBeVisible()
  await page.screenshot({ path: join(output, '02-main.png') })

  await page.getByRole('button', { name: 'Parent report', exact: true }).click()
  await expect(page.getByLabel('From', { exact: true })).toHaveValue(periodStart)
  await page
    .getByLabel('Personal message to parents (optional)')
    .fill(
      'Hello Sam,\n\nIt has been a pleasure seeing Jordan grow more confident in class this month. We have been balancing the theory behind these algorithms with small projects that make the ideas tangible.\n\nThe most encouraging change is how often Jordan now tests an idea independently before asking for help. Thank you for supporting this curiosity at home.',
    )
  await page.getByRole('button', { name: 'Create & preview', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Jordan Rivera · Parent report')
  const frame = page.frameLocator('iframe')
  await expect(
    frame.getByRole('heading', { name: 'PROGRAMMING REPORT', exact: true }),
  ).toBeVisible()
  await expect(frame.locator('body')).toContainText('Hello Sam')
  await expect(frame.locator('body')).not.toContainText('PRIVATE_')
  await page.screenshot({ path: join(output, '03-report-preview.png') })
  await page
    .getByLabel('Personal message', { exact: true })
    .fill(
      'Hello Sam,\n\nIt has been a pleasure seeing Jordan grow more confident in class this month. We have been balancing the theory behind these algorithms with small projects that make the ideas tangible.\n\nThe most encouraging change is how often Jordan now tests an idea independently before asking for help. Thank you for supporting this curiosity at home.\n\nPlease let me know if there is anything you would like us to explore next.',
    )
  await expect(page.getByRole('button', { name: 'Export PDF' })).toBeDisabled()
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  const reportPath = join(output, 'parent-report.pdf')
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
  }, reportPath)
  await page.getByRole('button', { name: 'Export PDF' }).click()
  await expect(page.getByRole('status')).toContainText('PDF saved', { timeout: 15000 })
  expect(readFileSync(reportPath).subarray(0, 4).toString()).toBe('%PDF')
  let state = await page.evaluate(() => window.ledger.state())
  expect(state.documents[0].exportedAt).toBeTruthy()
  expect(state.documents[0].sentAt).toBe('')
  await page.getByRole('button', { name: 'Copy email' }).click()
  const email = await app.evaluate(({ clipboard }) => clipboard.readText())
  expect(email).toContain('sam@example.com')
  await page.getByRole('button', { name: 'Mark sent', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Undo sent' })).toBeVisible()
  await page.getByRole('button', { name: 'Close dialog' }).click()

  await page.getByRole('button', { name: 'Invoice', exact: true }).click()
  await page.getByLabel('Credit (CAD)', { exact: true }).fill('7.50')
  await page.getByLabel('Due date', { exact: true }).fill(dueDate)
  await page.getByLabel('Invoice note (optional)').fill('Credit applied for the previous session.')
  await page.getByRole('button', { name: 'Create & preview', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('CL-0001')
  await expect(page.locator('.invoice-total')).toContainText('$63.00')
  const invoicePath = join(output, 'invoice.pdf')
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
  }, invoicePath)
  await page.getByRole('button', { name: 'Export PDF' }).click()
  await expect(page.getByRole('status')).toContainText('PDF saved', { timeout: 15000 })
  await page.getByLabel('Amount (CAD)', { exact: true }).fill('20')
  await page.getByLabel('Reference (optional)').fill('Transfer A123')
  await page.getByRole('button', { name: 'Record payment', exact: true }).click()
  await expect(page.locator('.invoice-total')).toContainText('$43.00')
  await page.getByRole('button', { name: 'Mark sent', exact: true }).click()
  await page.screenshot({ path: join(output, '04-invoice-preview.png') })
  await page.getByRole('button', { name: 'Close dialog' }).click()

  await page.getByRole('button', { name: 'Classes', exact: true }).click()
  await page.getByRole('button', { name: 'New class', exact: true }).click()
  await page.getByLabel('Jordan Rivera', { exact: true }).check()
  await page.getByLabel('Weekly schedule', { exact: true }).check()
  await page.getByLabel('Class name').fill('Programming workshop')
  await page.getByLabel('First date').fill(localDay(now))
  await page.getByLabel('Day', { exact: true }).selectOption('1')
  await page.getByRole('button', { name: 'Save class', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Classes', exact: true })).toBeVisible()
  expect((await page.evaluate(() => window.ledger.state())).series).toHaveLength(1)
  await page.getByRole('button', { name: 'Close dialog' }).click()

  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const backupPath = join(output, 'backup.sqlite')
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
  }, backupPath)
  await page.getByRole('button', { name: 'Save backup', exact: true }).click()
  await expect(page.locator('.success')).toContainText('Backup saved')
  await page.getByRole('button', { name: 'Close dialog' }).click()
  const before = await page.evaluate(() => window.ledger.state())
  await app.close()
  app = await launch()
  page = await app.firstWindow()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  await expect(
    page.getByRole('heading', { name: 'Ready for class, Alex?', exact: true }),
  ).toBeVisible()
  state = await page.evaluate(() => window.ledger.state())
  expect(state.documents).toEqual(before.documents)
  expect(state.lessons).toEqual(before.lessons)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Your name / business name').fill('Temporary change')
  await page.getByRole('button', { name: 'Save settings', exact: true }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
  }, backupPath)
  await page.getByRole('button', { name: 'Restore backup', exact: true }).click()
  await expect(page.getByLabel('Your name / business name')).toHaveValue('Alex Morgan')
  await page.getByRole('button', { name: 'Close dialog' }).click()
  await page.screenshot({ path: join(output, '05-restored.png') })
  writeFileSync(
    join(output, 'final-state.json'),
    JSON.stringify(await page.evaluate(() => window.ledger.state()), null, 2),
  )
  expect(errors).toEqual([])
  writeFileSync(
    join(output, 'result.json'),
    JSON.stringify(
      {
        passed: true,
        dataDir,
        executable: process.env.CLASSLEDGER_EXECUTABLE || 'development electron',
        checks: [
          'fresh start',
          'settings',
          'family and student',
          'lesson entry',
          'monthly default',
          'custom report message',
          'private notes exclusion',
          'report editing',
          'pdf export',
          'copy email',
          'sent tracking',
          'invoice credit and tax',
          'partial payment',
          'recurring schedule',
          'backup',
          'restart persistence',
          'restore',
        ],
        errors,
      },
      null,
      2,
    ),
  )
  console.log(`Application verification passed. Artifacts: ${output}`)
} catch (error) {
  try {
    const page = await app.firstWindow()
    await page.screenshot({ path: join(output, 'failure.png') })
    writeFileSync(
      join(output, 'failure.txt'),
      String(error) + '\n' + (await page.locator('body').innerText()),
    )
  } catch {}
  throw error
} finally {
  await app.close()
}
