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

test('updates require a click, download once, back up, and restart silently', async () => {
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
