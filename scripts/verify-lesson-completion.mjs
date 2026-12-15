import { _electron as electron, expect } from '@playwright/test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const output = resolve(process.env.CLASSLEDGER_VERIFY_OUTPUT || 'verification/lesson-completion')
mkdirSync(output, { recursive: true })
const dataDir = mkdtempSync(join(tmpdir(), 'classledger-completion-'))
const launch = () =>
  electron.launch({
    ...(process.env.CLASSLEDGER_EXECUTABLE
      ? { executablePath: process.env.CLASSLEDGER_EXECUTABLE, args: [] }
      : { args: [resolve('.')] }),
    env: { ...process.env, CLASSLEDGER_DATA_DIR: dataDir },
  })
let app = await launch()
const errors = []
try {
  let page = await app.firstWindow()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  await page.evaluate(async () => {
    const state = await window.ledger.state()
    await window.ledger.mutate({
      type: 'settings',
      value: { ...state.settings, teacherName: 'Alex', notifications: false },
    })
    await window.ledger.mutate({
      type: 'family',
      value: {
        id: 'family',
        name: 'Example family',
        parentName: '',
        email: '',
        rateCents: 4500,
        rateType: 'hour',
        billing: 'monthly',
        termsDays: 14,
      },
    })
    await window.ledger.mutate({
      type: 'student',
      value: { id: 'student', familyId: 'family', name: 'Jordan', archived: false },
    })
    const date = new Date()
    date.setDate(date.getDate() - 1)
    const localDay = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const participant = {
      studentId: 'student',
      attendance: 'present',
      billable: true,
      rateCents: 4500,
      rateType: 'hour',
      progress: '',
      challenges: '',
      nextSteps: '',
      privateNotes: '',
    }
    for (const id of [
      'from-task',
      'from-list',
      'keep-scheduled',
      'cancelled',
      'future',
      'crosses-end',
    ]) {
      await window.ledger.mutate({
        type: 'lesson',
        value: {
          id,
          classId: '',
          seriesId: '',
          date: localDay(
            id === 'future' || id === 'crosses-end' ? new Date(Date.now() + 86400000) : date,
          ),
          time: '18:00',
          duration: 60,
          status: id === 'cancelled' ? 'cancelled' : 'scheduled',
          makeupFor: '',
          topic: id,
          work: id === 'from-list' ? 'Notes saved before the fix.' : '',
          privateNotes: 'Keep these notes.',
          participants: [participant],
        },
      })
    }
  })
  await expect(page.getByRole('heading', { name: 'Ready for class, Alex?' })).toBeVisible()
  const state = () => page.evaluate(() => window.ledger.state())
  const openLesson = async (id) => {
    const lesson = (await state()).lessons.find((l) => l.id === id)
    await page.getByLabel('Lesson month').fill(lesson.date.slice(0, 7))
    await page.locator('.lesson-row').filter({ hasText: id }).click()
  }
  const save = async () => {
    await page.getByRole('button', { name: 'Save lesson', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }

  // Exact reported path: To finish -> Record lesson -> type notes -> Save lesson.
  await page.locator('.task-action').filter({ hasText: 'Record lesson' }).first().click()
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('completed')
  await page
    .getByLabel('What we worked on', { exact: true })
    .fill('Built and tested a small Python program.')
  await save()
  expect((await state()).lessons.find((l) => l.id === 'from-task').status).toBe('completed')
  await expect(page.locator('.lesson-row').filter({ hasText: 'from-task' })).toContainText(
    'Completed',
  )

  // The lesson list also repairs a past lesson whose notes were previously saved.
  await openLesson('from-list')
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('completed')
  await expect(page.getByLabel('What we worked on', { exact: true })).toHaveValue(
    'Notes saved before the fix.',
  )
  await save()
  expect((await state()).lessons.find((l) => l.id === 'from-list').status).toBe('completed')

  // Explicit decisions remain authoritative.
  await openLesson('keep-scheduled')
  await page.getByLabel('Status', { exact: true }).selectOption('scheduled')
  await page
    .getByLabel('What we worked on', { exact: true })
    .fill('Prepared notes for a rescheduled lesson.')
  await save()
  expect((await state()).lessons.find((l) => l.id === 'keep-scheduled').status).toBe('scheduled')
  await openLesson('cancelled')
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('cancelled')
  await save()

  await openLesson('future')
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('scheduled')
  await page.getByLabel('What we worked on', { exact: true }).fill('Planning notes for next time.')
  await save()
  expect((await state()).lessons.find((l) => l.id === 'future').status).toBe('scheduled')

  // A form opened before the lesson ends still completes correctly when saved afterward.
  await openLesson('crosses-end')
  const crossing = (await state()).lessons.find((l) => l.id === 'crosses-end')
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('scheduled')
  await page.clock.setFixedTime(new Date(`${crossing.date}T19:01:00`))
  await page
    .getByLabel('What we worked on', { exact: true })
    .fill('Finished the exercise during class.')
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('completed')
  await save()
  expect((await state()).lessons.find((l) => l.id === 'crosses-end').status).toBe('completed')
  await expect(page.locator('.task-action').filter({ hasText: 'Record lesson' })).toHaveCount(1)
  await expect(page.locator('.task-action').filter({ hasText: 'Finish lesson notes' })).toHaveCount(
    0,
  )
  await page.screenshot({ path: join(output, 'completed-lessons.png') })
  const before = await state()
  await app.close()
  app = await launch()
  page = await app.firstWindow()
  await expect(page.getByRole('heading', { name: 'Ready for class, Alex?' })).toBeVisible()
  expect((await state()).lessons).toEqual(before.lessons)
  expect(errors).toEqual([])
  writeFileSync(
    join(output, 'result.json'),
    JSON.stringify({ passed: true, dataDir, errors }, null, 2),
  )
  console.log(`Lesson completion verification passed: ${output}`)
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
