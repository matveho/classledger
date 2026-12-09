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
  private operation: 'checking' | 'downloading' | 'installing' | null = null
  private started = false
  constructor(
    private updater: Updater,
    enabled: boolean,
    private changed: (status: UpdateStatus) => void,
    private beforeInstall: () => void,
    private failed: () => void,
    private notify: (version: string) => void = () => {},
    private checkTimeoutMs = 12_000,
  ) {
    this.state = {
      status: enabled ? 'idle' : 'disabled',
      startup: enabled,
      version: '',
      percent: 0,
      error: '',
    }
    updater.autoDownload = false
    updater.autoInstallOnAppQuit = false
    updater.allowPrerelease = false
    updater.allowDowngrade = false
    updater.on('update-available', (info: { version: string }) => {
      if (this.operation === 'checking')
        this.set({ status: 'available', version: info.version, error: '' })
    })
    updater.on('update-not-available', () => {
      if (this.operation === 'checking') this.set({ status: 'current', version: '', error: '' })
    })
    updater.on('download-progress', (progress: { percent: number }) => {
      if (this.operation === 'downloading')
        this.set({ percent: Math.min(100, Math.max(0, Math.round(progress.percent))) })
    })
    updater.on('error', () => {
      if (this.operation) this.error()
    })
  }
  private set(patch: Partial<UpdateStatus>) {
    this.state = { ...this.state, ...patch }
    this.changed(this.state)
  }
  private error() {
    this.failed()
    if (this.operation === 'installing') this.operation = null
    this.set({
      status: 'error',
      startup: false,
      error: 'Update could not be completed. Check your connection and try again.',
    })
  }
  async start() {
    if (this.started || this.state.status === 'disabled') return
    this.started = true
    this.set({ startup: true })
    try {
      await this.check()
      if (this.state.status === 'available') await this.install()
    } finally {
      if (this.state.status !== 'installing') this.set({ startup: false })
    }
  }
  async check() {
    if (this.state.status === 'disabled' || this.operation) return this.state
    this.operation = 'checking'
    this.set({ status: 'checking', error: '' })
    let timeout: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        this.updater.checkForUpdates(),
        new Promise((_, reject) => {
          timeout = setTimeout(
            () => reject(new Error('Update check timed out.')),
            this.checkTimeoutMs,
          )
        }),
      ])
      if (this.state.status === 'checking') throw new Error('No update information received.')
    } catch {
      this.error()
    } finally {
      clearTimeout(timeout)
      this.operation = null
    }
    return this.state
  }
  async install() {
    if (this.operation || this.state.status !== 'available') return
    this.operation = 'downloading'
    this.set({ status: 'downloading', percent: 0, error: '' })
    // Windows may suppress notifications; the visible progress banner is independent.
    try {
      this.notify(this.state.version)
    } catch {}
    try {
      await this.updater.downloadUpdate()
      if ((this.state as UpdateStatus).status === 'error') return
      this.beforeInstall()
      this.operation = 'installing'
      this.set({ status: 'installing', percent: 100 })
      this.updater.quitAndInstall(true, true)
    } catch {
      this.error()
    } finally {
      if ((this.state as UpdateStatus).status !== 'installing') this.operation = null
    }
  }
}
