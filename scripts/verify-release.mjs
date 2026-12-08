import { _electron as electron, expect } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'

const executablePath = process.env.CLASSLEDGER_EXECUTABLE
if (!executablePath) throw new Error('Set CLASSLEDGER_EXECUTABLE to the installed ClassLedger.exe.')
const output = resolve('verification/release')
mkdirSync(output, { recursive: true })
const launch = (dataDir) =>
  electron.launch({
    executablePath,
    args: [],
    env: { ...process.env, CLASSLEDGER_DATA_DIR: dataDir },
    timeout: 30000,
  })

// Open the records created by the previous installed version without recreating them.
const baseline = JSON.parse(
  readFileSync(resolve('verification/installed-1.0.0/final-state.json'), 'utf8'),
)
let app = await launch(resolve('verification/installed-data'))
try {
  const page = await app.firstWindow()
  await expect(page.getByRole('heading', { name: 'ClassLedger', exact: true })).toBeVisible()
  const restored = await page.evaluate(() => window.ledger.state())
  for (const key of ['families', 'students', 'lessons', 'documents', 'settings', 'nextInvoice'])
    expect(restored[key]).toEqual(baseline[key])
  expect((await page.evaluate(() => window.ledger.info())).version).toBe('1.0.1')
  await page.screenshot({ path: join(output, 'upgrade-preserved.png') })
} finally {
  await app.close()
}

const dataDir = mkdtempSync(join(tmpdir(), 'classledger-release-'))
app = await launch(dataDir)
try {
  const page = await app.firstWindow(),
    errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await expect(page.getByRole('heading', { name: 'ClassLedger', exact: true })).toBeVisible()
  const result = await page.evaluate(async () => {
    const api = window.ledger,
      s = await api.state()
    await api.mutate({
      type: 'settings',
      value: {
        ...s.settings,
        teacherName: 'Alex Morgan',
        email: 'alex@example.com',
        notifications: false,
        paymentInstructions: 'E-transfer to alex@example.com. Include the invoice number.',
        taxPercent: 5,
        taxName: 'GST',
      },
    })
    await api.mutate({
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
    await api.mutate({
      type: 'student',
      value: { id: 'student', familyId: 'family', name: 'Jordan Rivera', archived: false },
    })
    await api.mutate({
      type: 'student',
      value: { id: 'other', familyId: 'family', name: 'Élodie Rivera', archived: false },
    })
    const topics = [
      'Genetic algorithms',
      'Fitness functions',
      'Debugging a simulation',
      'Data structures',
      'Neural networks',
      'Training and evaluation',
      'Independent project',
      'Review and next steps',
    ]
    for (let i = 0; i < 26; i++)
      await api.mutate({
        type: 'lesson',
        value: {
          id: `lesson-${i}`,
          date: `2026-11-${String(i + 1).padStart(2, '0')}`,
          time: '16:00',
          duration: i % 2 ? 60 : 90,
          status: 'completed',
          seriesId: '',
          makeupFor: '',
          topic: topics[i % topics.length],
          work: 'Built a working Python simulation, compared the output against a prediction, and discussed why the results changed when a parameter was adjusted.',
          privateNotes: 'PRIVATE_CLASS_SENTINEL',
          participants: [
            {
              studentId: i < 8 ? 'student' : 'other',
              attendance: 'present',
              billable: true,
              rateCents: 4500,
              rateType: 'hour',
              progress:
                'Explained the main idea clearly and tested changes independently before asking for help.',
              challenges: 'Checking assumptions before changing the code.',
              nextSteps:
                'Keep a short log of predictions and observations for the next experiment.',
              privateNotes: 'PRIVATE_STUDENT_SENTINEL',
            },
          ],
        },
      })
    const message =
      'Hello Sam,\n\n' +
      Array.from(
        { length: 5 },
        (_, i) =>
          [
            'This month we focused on connecting the theory behind our algorithms to small projects that Jordan could run, inspect, and change. We spent time predicting what a program would do before pressing Run, then used the results to improve our understanding.',
            'I have been especially pleased with the growing independence in class. Jordan is increasingly comfortable breaking a problem into smaller pieces, checking an intermediate result, and explaining a choice in their own words. Those habits matter as much as completing the project.',
            'Some ideas still need practice, particularly keeping track of several changing values at once. We are approaching this through small examples and deliberate debugging. The aim is to build confidence without rushing past the foundations.',
            'Next month we will continue the independent project and add a short written explanation of the experiments. This will give Jordan a useful record of what worked and why, and will help us choose the next challenge together.',
            'Please let me know if you have any questions about the direction of the lessons or any interests you would like us to explore. Thank you for making room for this work each week.',
          ][i],
      ).join('\n\n')
    const reportState = await api.mutate({
      type: 'report',
      studentId: 'student',
      from: '2026-11-01',
      to: '2026-11-30',
      message,
    })
    const invoiceState = await api.mutate({
      type: 'invoice',
      familyId: 'family',
      from: '2026-11-01',
      to: '2026-11-30',
      dueDate: '2026-12-01',
      creditCents: 500,
      notes: 'Includes both students. Credit applied to the subtotal before tax.',
    })
    return { report: reportState.documents.at(-1).id, invoice: invoiceState.documents.at(-1).id }
  })
  for (const [kind, id] of Object.entries(result)) {
    const path = join(output, `${kind}-long.pdf`)
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
    }, path)
    await page.evaluate((id) => window.ledger.exportPdf(id), id)
    expect(readFileSync(path).subarray(0, 4).toString()).toBe('%PDF')
  }
  await page.getByLabel('Lesson month').fill('2026-11')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(920, 650))
  await expect(
    page.getByRole('button', { name: 'Record lesson', exact: true }).first(),
  ).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(
    false,
  )
  await page.screenshot({ path: join(output, 'minimum-window.png') })
  await page
    .getByRole('button', { name: 'Jordan Rivera Nov 1, 2026 – Nov 30, 2026 Not sent', exact: true })
    .click()
  expect(await page.locator('dialog').evaluate((d) => d.scrollWidth > d.clientWidth)).toBe(false)
  const frame = page.frames().find((f) => f.parentFrame())
  await frame.evaluate(() => document.fonts.ready)
  expect(await frame.evaluate(() => [...document.fonts].every((f) => f.status === 'loaded'))).toBe(
    true,
  )
  expect(await page.locator('dialog').evaluate((d) => d.scrollHeight > d.clientHeight + 2)).toBe(
    false,
  )
  await page.screenshot({ path: join(output, 'minimum-report-preview.png') })
  await page.getByRole('button', { name: 'Close dialog' }).click()

  // Observe native delivery events without replacing Notification.show.
  await app.evaluate(({ Notification }) => {
    globalThis.notificationEvents = []
    const original = Notification.prototype.show
    Notification.prototype.show = function () {
      this.once('show', () => globalThis.notificationEvents.push('show'))
      this.once('failed', (_event, error) => globalThis.notificationEvents.push(`failed: ${error}`))
      return original.call(this)
    }
  })
  await page.evaluate(async () => {
    const s = await window.ledger.state()
    await window.ledger.mutate({
      type: 'settings',
      value: { ...s.settings, notifications: true, launchAtLogin: true },
    })
  })
  const login = await app.evaluate(({ app }) =>
    app.getLoginItemSettings({ path: process.execPath, args: ['--hidden'] }),
  )
  expect(login.openAtLogin).toBe(true)
  await app.evaluate(({ powerMonitor }) => powerMonitor.emit('resume'))
  await expect
    .poll(() => app.evaluate(() => globalThis.notificationEvents), { timeout: 15000 })
    .toContain('show')
  const notificationEvents = await app.evaluate(() => globalThis.notificationEvents)
  const remembered = await page.evaluate(() => window.ledger.state())
  expect(Object.keys(remembered.notified).length).toBeGreaterThan(0)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  expect(
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()),
  ).toBe(false)
  await app.evaluate(({ app }) => app.emit('second-instance'))
  expect(
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()),
  ).toBe(true)
  await page.evaluate(async () => {
    const s = await window.ledger.state()
    await window.ledger.mutate({
      type: 'settings',
      value: { ...s.settings, notifications: false, launchAtLogin: false },
    })
  })
  expect(
    (
      await app.evaluate(({ app }) =>
        app.getLoginItemSettings({ path: process.execPath, args: ['--hidden'] }),
      )
    ).openAtLogin,
  ).toBe(false)
  const security = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0]
    const p = w.webContents.getLastWebPreferences()
    return {
      sandbox: p.sandbox,
      contextIsolation: p.contextIsolation,
      nodeIntegration: p.nodeIntegration,
    }
  })
  expect(security).toEqual({ sandbox: true, contextIsolation: true, nodeIntegration: false })
  expect(await page.evaluate(() => typeof window.require)).toBe('undefined')
  expect(errors).toEqual([])
  writeFileSync(
    join(output, 'result.json'),
    JSON.stringify(
      {
        passed: true,
        executablePath,
        dataDir,
        checks: [
          'upgrade preserves records from 1.0.0',
          'long report and invoice exports',
          '920x650 layout',
          'native reminder show event',
          'resume catch-up',
          'reminder persistence',
          'launch at login enable and disable',
          'close to tray',
          'second-instance reopen',
          'renderer isolation',
        ],
        notificationEvents,
        security,
        errors,
      },
      null,
      2,
    ),
  )
  console.log(`Release verification passed. Artifacts: ${output}`)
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
