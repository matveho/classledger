import type { UpdateStatus } from '../shared/model'

export interface Updater {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  allowPrerelease: boolean
  allowDowngrade: boolean
  on(event: string, listener: (...args: any[]) => void): unknown
  checkForUpdates(): Promise<unknown>
  downloadUpdate(): Promise<string[]>
  quitAndInstall(silent?: boolean, runAfter?: boolean): void
}

export class Updates {
  state: UpdateStatus
  private running = false
  constructor(
    private updater: Updater,
    enabled: boolean,
    private changed: (status: UpdateStatus) => void,
    private beforeInstall: () => void,
    private failed: () => void,
  ) {
    this.state = { status: enabled ? 'idle' : 'disabled', version: '', percent: 0, error: '' }
    updater.autoDownload = false
    updater.autoInstallOnAppQuit = false
    updater.allowPrerelease = false
    updater.allowDowngrade = false
    updater.on('update-available', (info: { version: string }) =>
      this.set({ status: 'available', version: info.version, error: '' }),
    )
    updater.on('update-not-available', () =>
      this.set({ status: 'current', version: '', error: '' }),
    )
    updater.on('download-progress', (progress: { percent: number }) =>
      this.set({ percent: Math.min(100, Math.max(0, Math.round(progress.percent))) }),
    )
    updater.on('error', () => this.error())
  }
  private set(patch: Partial<UpdateStatus>) {
    this.state = { ...this.state, ...patch }
    this.changed(this.state)
  }
  private error() {
    this.running = false
    this.failed()
    this.set({
      status: 'error',
      error: 'Update could not be completed. Check your connection and try again.',
    })
  }
  async check() {
    if (this.state.status === 'disabled' || this.running) return this.state
    this.running = true
    this.set({ status: 'checking', error: '' })
    try {
      await this.updater.checkForUpdates()
    } catch {
      this.error()
    } finally {
      this.running = false
    }
    return this.state
  }
  async install() {
    if (this.running || this.state.status !== 'available') return
    this.running = true
    this.set({ status: 'downloading', percent: 0, error: '' })
    try {
      await this.updater.downloadUpdate()
      if ((this.state as UpdateStatus).status === 'error') return
      this.beforeInstall()
      this.set({ status: 'installing', percent: 100 })
      this.updater.quitAndInstall(true, true)
    } catch {
      this.error()
    } finally {
      this.running = (this.state as UpdateStatus).status === 'installing'
    }
  }
}
