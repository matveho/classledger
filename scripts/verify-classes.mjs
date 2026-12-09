import { _electron as electron, expect } from '@playwright/test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const output = resolve(process.env.CLASSLEDGER_VERIFY_OUTPUT || 'verification/classes')
mkdirSync(output, { recursive: true })
const dataDir = mkdtempSync(join(tmpdir(), 'classledger-classes-'))
const app = await electron.launch({
  ...(process.env.CLASSLEDGER_EXECUTABLE
    ? { executablePath: process.env.CLASSLEDGER_EXECUTABLE, args: [] }
    : { args: [resolve('.')] }),
  env: { ...process.env, CLASSLEDGER_DATA_DIR: dataDir },
})
const errors = []
try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  await expect(page.getByRole('heading', { name: 'Ready for class?', exact: true })).toBeVisible()
  await page.evaluate(async () => {
    const state = await window.ledger.state()
    await window.ledger.mutate({
      type: 'settings',
      value: { ...state.settings, teacherName: 'Alex', notifications: false },
    })
    for (const [id, name, rate] of [
      ['one', 'Jordan', 4500],
      ['two', 'Casey', 6000],
    ]) {
      await window.ledger.mutate({
        type: 'family',
        value: {
          id,
          name: `${name} family`,
          parentName: '',
          email: '',
          rateCents: rate,
          rateType: 'hour',
          billing: 'monthly',
          termsDays: 14,
        },
      })
      await window.ledger.mutate({
        type: 'student',
        value: { id, familyId: id, name, archived: false },
      })
    }
  })
  await page.getByRole('button', { name: 'Classes', exact: true }).click()
  await page.getByRole('button', { name: 'New class', exact: true }).click()
  await expect(page.getByLabel('Time', { exact: true })).toHaveCount(0)
  await page.getByLabel('Class name').fill('Python club')
  await page.getByLabel('Jordan', { exact: true }).check()
  await page.getByLabel('Casey', { exact: true }).check()
  await page.screenshot({ path: join(output, 'new-class.png') })
  await page.getByRole('button', { name: 'Save class' }).click()
  await expect(page.getByRole('heading', { name: 'Classes', exact: true })).toBeVisible()
  await page.screenshot({ path: join(output, 'classes.png') })
  let state = await page.evaluate(() => window.ledger.state())
  expect(state.classes).toHaveLength(1)
  expect(state.series).toHaveLength(0)
  const id = state.classes[0].id
  await page.getByRole('dialog').getByRole('button', { name: 'Record lesson', exact: true }).click()
  await expect(page.getByLabel('Class', { exact: true })).toHaveValue(id)
  await expect(page.getByLabel('Jordan', { exact: true })).toBeChecked()
  await expect(page.getByLabel('Casey', { exact: true })).toBeChecked()
  await page.getByLabel('Casey', { exact: true }).uncheck()
  await page.getByLabel('Topic / project').fill('Loops and lists')
  await page.getByRole('button', { name: 'Save lesson' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  state = await page.evaluate(() => window.ledger.state())
  expect(state.classes[0].studentIds).toEqual(['one', 'two'])
  expect(state.lessons[0].participants.map((p) => p.studentId)).toEqual(['one'])
  expect(state.lessons[0].participants[0].rateCents).toBe(4500)
  await page.getByRole('button', { name: 'Record lesson', exact: true }).first().click()
  await page.getByLabel('Class', { exact: true }).selectOption(id)
  await expect(page.getByLabel('Casey', { exact: true })).toBeChecked()
  await page.screenshot({ path: join(output, 'class-lesson.png') })
  await page.getByRole('button', { name: 'Save lesson' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  state = await page.evaluate(() => window.ledger.state())
  expect(state.lessons[1].participants.map((p) => p.rateCents)).toEqual([4500, 6000])

  await page.getByRole('button', { name: 'Classes', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Python club Jordan, Casey/ })
    .click()
  await page.getByLabel('Weekly schedule', { exact: true }).check()
  await page.getByLabel('Time', { exact: true }).fill('17:30')
  await page.getByLabel('Duration (minutes)').fill('90')
  await page.screenshot({ path: join(output, 'weekly-class.png') })
  await page.getByRole('button', { name: 'Save class' }).click()
  await expect(page.getByRole('heading', { name: 'Classes', exact: true })).toBeVisible()
  state = await page.evaluate(() => window.ledger.state())
  expect(state.series).toHaveLength(1)
  expect(state.lessons.filter((l) => l.status === 'scheduled')).toHaveLength(5)
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Python club Jordan, Casey/ })
    .click()
  await page.getByLabel('Casey', { exact: true }).uncheck()
  await page.getByRole('button', { name: 'Save class' }).click()
  await expect(page.getByRole('heading', { name: 'Classes', exact: true })).toBeVisible()
  state = await page.evaluate(() => window.ledger.state())
  expect(
    state.lessons.filter((l) => l.status === 'scheduled').every((l) => l.participants.length === 1),
  ).toBe(true)
  expect(state.lessons.filter((l) => l.status === 'completed')[1].participants).toHaveLength(2)
  const lessonCount = state.lessons.length
  await page.getByRole('dialog').getByRole('button', { name: 'Record lesson', exact: true }).click()
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('completed')
  await expect(page.getByLabel('Time', { exact: true })).toHaveValue('17:30')
  await page.getByRole('button', { name: 'Save lesson' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await page.evaluate(() => window.ledger.state())).lessons).toHaveLength(lessonCount)
  await page.getByRole('button', { name: 'Classes', exact: true }).click()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(920, 650))
  await page.screenshot({ path: join(output, 'classes-small.png') })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await app.evaluate(({ Menu }) => {
    Menu.prototype.popup = function (options) {
      globalThis.classMenu = this.items.map((i) => i.label)
      this.items.find((i) => i.label === 'Delete…').click()
      options.callback?.()
    }
  })
  await page.locator('.list-row').click({ button: 'right' })
  await expect(page.getByRole('button', { name: /Delete class:/ })).toHaveCount(0)
  expect(await app.evaluate(() => globalThis.classMenu)).toEqual([
    'Edit',
    'Record lesson',
    '',
    'Delete…',
  ])
  await page.getByRole('button', { name: 'Close dialog' }).click()
  state = await page.evaluate(() => window.ledger.state())
  expect(state.lessons).toHaveLength(3)
  expect(state.lessons.every((l) => l.classId === '' && l.seriesId === '')).toBe(true)
  expect(state.classes.length + state.series.length).toBe(0)

  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.send('ledger:update', {
      startup: true,
      status: 'downloading',
      version: '9.0.0',
      percent: 42,
      error: '',
    }),
  )
  await expect(page.locator('main')).toHaveAttribute('inert', '')
  await expect(page.locator('.update-banner')).toContainText('42%')
  await expect(page.getByRole('button', { name: 'Update & restart' })).toHaveCount(0)
  await page.screenshot({ path: join(output, 'startup-update.png') })
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.send('ledger:update', {
      startup: false,
      status: 'error',
      version: '',
      percent: 0,
      error: 'Update could not be completed.',
    }),
  )
  await expect(page.locator('main')).not.toHaveAttribute('inert')
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
  expect(errors).toEqual([])
  writeFileSync(
    join(output, 'result.json'),
    JSON.stringify({ passed: true, dataDir, errors }, null, 2),
  )
  console.log(`Class and startup UI verification passed: ${output}`)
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
