import { _electron as electron, expect } from '@playwright/test'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const output = resolve(process.env.CLASSLEDGER_VERIFY_OUTPUT || 'verification/feedback')
mkdirSync(output, { recursive: true })
const dataDir = mkdtempSync(join(tmpdir(), 'classledger-feedback-'))
const app = await electron.launch({
  ...(process.env.CLASSLEDGER_EXECUTABLE
    ? { executablePath: process.env.CLASSLEDGER_EXECUTABLE, args: [] }
    : { args: [resolve('.')] }),
  env: { ...process.env, CLASSLEDGER_DATA_DIR: dataDir },
})
const errors = []
let dialogs = 0,
  accept = true
try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (dialog) => {
    dialogs++
    return accept ? dialog.accept() : dialog.dismiss()
  })
  const fixture = JSON.parse(readFileSync(resolve('verification/app/final-state.json'), 'utf8'))
  const student = fixture.students[0],
    lesson = fixture.lessons.find((l) => l.status === 'completed')
  await page.evaluate(
    async ({ fixture, lesson }) => {
      await window.ledger.mutate({
        type: 'settings',
        value: { ...fixture.settings, notifications: false, launchAtLogin: false },
      })
      for (const family of fixture.families)
        await window.ledger.mutate({ type: 'family', value: family })
      for (const student of fixture.students)
        await window.ledger.mutate({ type: 'student', value: student })
      await window.ledger.mutate({ type: 'lesson', value: lesson })
    },
    { fixture, lesson },
  )
  await expect(page.getByRole('heading', { name: 'Ready for class, Alex?' })).toBeVisible()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByLabel('CC students on emails')).toBeChecked()
  await page.getByRole('button', { name: 'Close dialog' }).click()
  await page.getByRole('button', { name: 'Students', exact: true }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByLabel('Phone number').fill('+1 555 0100')
  await page.getByLabel('Discord handle').fill('jordan.codes')
  await page
    .getByLabel('Student emails (comma-separated)')
    .fill('jordan@example.com, jordan.school@example.com, sam@example.com')
  await page.getByRole('button', { name: 'Save student' }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(page.getByLabel('Discord handle')).toHaveValue('jordan.codes')
  await page.screenshot({ path: join(output, 'contacts.png') })
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Close dialog' }).click()

  await page.getByLabel('Lesson month').fill(lesson.date.slice(0, 7))
  await page.locator('.lesson-row').first().click()
  await expect(page.getByLabel('Progress / independence')).toBeHidden()
  await expect(page.getByLabel('Rate (CAD)', { exact: true })).toHaveCount(0)
  await page.screenshot({ path: join(output, 'lesson-folded.png') })
  await page.getByRole('button', { name: 'Close dialog' }).click()
  accept = false
  await page.getByRole('button', { name: /Delete lesson:/ }).click()
  await expect(page.locator('.lesson-row')).toHaveCount(1)
  accept = true

  await page.getByRole('button', { name: 'Parent report', exact: true }).click()
  await page.getByRole('button', { name: 'Create & preview', exact: true }).click()
  const beforeVoid = dialogs
  await page.getByRole('button', { name: 'Void report', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(dialogs).toBe(beforeVoid)
  await page.getByLabel('Show voided documents').check()
  await page.getByRole('button', { name: /Delete report:/ }).click()
  await expect(page.locator('.document-row')).toHaveCount(0)

  await page.getByRole('button', { name: 'Report + invoice', exact: true }).click()
  await expect(
    page.getByText('Your message appears before the lesson summary.', { exact: false }),
  ).toHaveCount(0)
  await page
    .getByLabel('Personal message to parents (optional)')
    .fill(
      'Hello Sam,\n\nJordan has made steady progress this month. The most encouraging change is the confidence to test an idea independently before asking for help.\n\nThank you for supporting this curiosity at home.',
    )
  await page.getByLabel('Credit (CAD)', { exact: true }).fill('7.50')
  await page.getByRole('button', { name: 'Create & preview', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Jordan Rivera · Report + invoice')
  const preview = page.frameLocator('iframe')
  await expect(
    preview.getByRole('heading', { name: 'PROGRAMMING REPORT', exact: true }),
  ).toBeVisible()
  await expect(
    preview.getByRole('heading', { name: 'INVOICE CL-0001', exact: true }),
  ).toBeAttached()
  await expect(preview.locator('body')).not.toContainText('PRIVATE_')
  await expect(page.locator('.invoice-total')).toContainText('$63.00')
  await page
    .getByLabel('Invoice note', { exact: true })
    .fill('Credit applied for the previous session.')
  await page
    .getByLabel('Personal message', { exact: true })
    .fill(
      'Hello Sam,\n\nJordan has made steady progress this month. The most encouraging change is the confidence to test an idea independently before asking for help.\n\nThank you for supporting this curiosity at home. Please let me know if there is anything you would like us to explore next.',
    )
  await expect(page.getByRole('button', { name: 'Export PDF' })).toBeDisabled()
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  const pdf = join(output, 'report-and-invoice.pdf')
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
  }, pdf)
  await page.getByRole('button', { name: 'Export PDF' }).click()
  await expect(page.locator('.success')).toContainText('PDF saved', { timeout: 15000 })
  await page.screenshot({ path: join(output, 'combined-preview.png') })
  await page.getByRole('button', { name: 'Copy email' }).click()
  const email = await app.evaluate(({ clipboard }) => clipboard.readText())
  expect(email).toContain('Cc: jordan@example.com, jordan.school@example.com')
  expect(email).toContain('attached in one PDF')
  expect(email).not.toContain('Cc: sam@example.com')
  writeFileSync(join(output, 'email.txt'), email)
  await page.getByRole('button', { name: 'Mark sent', exact: true }).click()
  await page.getByRole('button', { name: 'Close dialog' }).click()
  expect(
    (await page.evaluate(() => window.ledger.state())).documents.every(
      (d) => d.sentAt && d.exportedAt,
    ),
  ).toBe(true)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('CC students on emails').uncheck()
  await page.getByRole('button', { name: 'Save settings' }).click()
  await page.locator('.document-row').filter({ hasText: 'Report + invoice' }).click()
  await page.getByRole('button', { name: 'Copy email' }).click()
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).not.toContain('Cc:')
  await page.getByRole('button', { name: 'Close dialog' }).click()
  await page.screenshot({ path: join(output, 'workspace.png') })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(920, 650))
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(
    false,
  )
  await page.screenshot({ path: join(output, 'workspace-small.png') })

  await page.getByRole('button', { name: /Delete lesson:/ }).click()
  await expect(page.locator('.lesson-row')).toHaveCount(0)
  await expect(page.locator('.document-row')).toHaveCount(2)
  await page.getByRole('button', { name: /Delete report:/ }).click()
  await page.getByRole('button', { name: /Delete invoice:/ }).click()
  await expect(page.locator('.document-row')).toHaveCount(0)
  await page.getByRole('button', { name: 'Schedule', exact: true }).click()
  await page.getByRole('button', { name: 'Add weekly class' }).click()
  await page.getByRole('button', { name: 'Save schedule' }).click()
  await page.getByRole('button', { name: /Delete weekly class:/ }).click()
  await expect(page.getByRole('button', { name: /Delete weekly class:/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Close dialog' }).click()
  await page.getByRole('button', { name: 'Students', exact: true }).click()
  await page.getByRole('button', { name: /Delete student:/ }).click()
  await expect(page.getByRole('button', { name: /Delete student:/ })).toHaveCount(0)
  await page.getByRole('button', { name: `Edit ${fixture.families[0].name}`, exact: true }).click()
  await page.getByRole('button', { name: 'Delete family' }).click()
  await page.getByRole('button', { name: 'Close dialog' }).click()
  const final = await page.evaluate(() => window.ledger.state())
  expect(
    final.families.length +
      final.students.length +
      final.lessons.length +
      final.documents.length +
      final.series.length,
  ).toBe(0)
  expect(errors).toEqual([])
  writeFileSync(
    join(output, 'result.json'),
    JSON.stringify({ passed: true, dataDir, dialogs, errors, pdf }, null, 2),
  )
  console.log(`Feedback verification passed: ${output}`)
} catch (error) {
  const page = await app.firstWindow()
  await page.screenshot({ path: join(output, 'failure.png') })
  writeFileSync(
    join(output, 'failure.txt'),
    String(error) + '\n' + (await page.locator('body').innerText()),
  )
  throw error
} finally {
  await app.close()
}
