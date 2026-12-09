import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Updates } from '../src/main/updates'

class FakeUpdater extends EventEmitter {
  autoDownload = true
  autoInstallOnAppQuit = true
  allowPrerelease = true
  allowDowngrade = true
  events: string[] = []
  failDownload = false
  async checkForUpdates() {
    this.events.push('check')
    this.emit('update-available', { version: '1.2.0' })
  }
  async downloadUpdate() {
    this.events.push('download')
    if (this.failDownload) throw new Error('offline')
    this.emit('download-progress', { percent: 80.3 })
    return ['installer.exe']
  }
  quitAndInstall(silent: boolean, runAfter: boolean) {
    assert.equal(silent, true)
    assert.equal(runAfter, true)
    this.events.push('install')
  }
}

test('manual checks wait for a click, download once, back up, and restart silently', async () => {
  const updater = new FakeUpdater()
  const statuses: string[] = []
  const service = new Updates(
    updater,
    true,
    (s) => statuses.push(s.status),
    () => updater.events.push('backup'),
    () => {},
  )
  assert.equal(updater.autoDownload, false)
  assert.equal(updater.autoInstallOnAppQuit, false)
  assert.equal(updater.allowPrerelease, false)
  assert.equal(updater.allowDowngrade, false)
  await service.check()
  assert.deepEqual(updater.events, ['check'])
  await Promise.all([service.install(), service.install()])
  assert.deepEqual(updater.events, ['check', 'download', 'backup', 'install'])
  assert.equal(service.state.status, 'installing')
  assert.ok(statuses.includes('downloading'))
})

test('every launch checks, notifies, backs up, and updates automatically only once', async () => {
  for (let launch = 0; launch < 2; launch++) {
    const updater = new FakeUpdater()
    const service = new Updates(
      updater,
      true,
      () => {},
      () => updater.events.push('backup'),
      () => {},
      (version) => updater.events.push(`notify ${version}`),
    )
    await Promise.all([service.start(), service.start()])
    assert.deepEqual(updater.events, ['check', 'notify 1.2.0', 'download', 'backup', 'install'])
    assert.equal(service.state.startup, true)
    assert.equal(service.state.status, 'installing')
  }
})

test('current versions open normally and later checks never interrupt editing', async () => {
  const updater = new FakeUpdater()
  updater.checkForUpdates = async () => {
    updater.emit('update-not-available')
  }
  const service = new Updates(
    updater,
    true,
    () => {},
    () => {},
    () => {},
  )
  await service.start()
  assert.equal(service.state.startup, false)
  assert.equal(service.state.status, 'current')
  updater.checkForUpdates = async () => {
    updater.emit('update-available', { version: '1.3.0' })
  }
  await service.check()
  assert.equal(service.state.status, 'available')
  assert.equal(service.state.startup, false)
  assert.deepEqual(updater.events, [])
})

test('an offline startup times out, unlocks the app, and ignores late results', async () => {
  const updater = new FakeUpdater()
  updater.checkForUpdates = () => new Promise(() => {})
  const service = new Updates(
    updater,
    true,
    () => {},
    () => {},
    () => {},
    () => {},
    5,
  )
  await service.start()
  assert.equal(service.state.status, 'error')
  assert.equal(service.state.startup, false)
  updater.emit('update-available', { version: '1.3.0' })
  updater.emit('error', new Error('offline'))
  assert.equal(service.state.status, 'error')
  assert.deepEqual(updater.events, [])
})

test('suppressed notifications do not block updates and download failures unlock the app', async () => {
  const updater = new FakeUpdater()
  updater.failDownload = true
  const service = new Updates(
    updater,
    true,
    () => {},
    () => {},
    () => {},
    () => {
      throw new Error('suppressed')
    },
  )
  await service.start()
  assert.equal(service.state.startup, false)
  assert.equal(service.state.status, 'error')
  assert.deepEqual(updater.events, ['check', 'download'])
  updater.failDownload = false
  await service.check()
  await service.install()
  assert.equal(service.state.status, 'installing')
})

test('failed downloads never install and can be retried', async () => {
  const updater = new FakeUpdater()
  const service = new Updates(
    updater,
    true,
    () => {},
    () => updater.events.push('backup'),
    () => {},
  )
  await service.check()
  updater.failDownload = true
  await service.install()
  assert.equal(service.state.status, 'error')
  assert.ok(!updater.events.includes('install'))
  assert.ok(!updater.events.includes('backup'))
  updater.failDownload = false
  await service.check()
  await service.install()
  assert.equal(service.state.status, 'installing')
})

test('a backup failure stops installation and development builds do not check', async () => {
  const updater = new FakeUpdater()
  const disabled = new Updates(
    updater,
    false,
    () => {},
    () => {},
    () => {},
  )
  await disabled.check()
  await disabled.install()
  assert.deepEqual(updater.events, [])
  const service = new Updates(
    new FakeUpdater(),
    true,
    () => {},
    () => {
      throw new Error('disk full')
    },
    () => {},
  )
  await service.check()
  await service.install()
  assert.equal(service.state.status, 'error')
})
