import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  powerMonitor,
  shell,
  Tray,
  type MenuItemConstructorOptions,
} from 'electron'
import { join, resolve } from 'node:path'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Store } from './store'
import { documentHtml, emailText } from '../shared/documents'
import { fontFaces } from '../shared/fonts'
import {
  localDay,
  pendingTasks,
  linkedInvoice,
  studentCc,
  contextMenuSchema,
  type ContextAction,
} from '../shared/model'
import { ZodError } from 'zod'
import { autoUpdater } from 'electron-updater'
import { Updates } from './updates'

app.setName('ClassLedger')
app.setAppUserModelId('com.classledger.desktop')
if (process.env.CLASSLEDGER_DATA_DIR) {
  const dir = resolve(process.env.CLASSLEDGER_DATA_DIR)
  mkdirSync(dir, { recursive: true })
  app.setPath('userData', dir)
}
let window: BrowserWindow | null = null,
  tray: Tray | null = null,
  store: Store,
  quitting = false
let timer: ReturnType<typeof setInterval> | undefined
let updateTimer: ReturnType<typeof setInterval> | undefined
let notificationPending = false
let notificationError = ''
const resources = () => join(app.getAppPath(), 'resources')
const reportFonts = () =>
  fontFaces(
    ...(['mono-regular', 'mono-semibold'].map(
      (name) =>
        'data:font/woff2;base64,' +
        readFileSync(join(resources(), 'fonts', name + '.woff2')).toString('base64'),
    ) as [string, string]),
  )
const show = () => {
  if (window) {
    window.show()
    if (window.isMinimized()) window.restore()
    window.focus()
  }
}
const changed = () => window?.webContents.send('ledger:changed')
function applyLoginPreference() {
  if (app.isPackaged && process.platform === 'win32')
    app.setLoginItemSettings({
      openAtLogin: store.get().settings.launchAtLogin,
      path: process.execPath,
      args: ['--hidden'],
    })
}
function remind() {
  try {
    const state = store.materialize(),
      today = localDay(),
      tasks = pendingTasks(state)
    changed()
    if (!state.settings.notifications || !Notification.isSupported() || notificationPending) return
    const due = tasks.filter((t) => state.notified[t.key] !== today)
    if (!due.length) return
    const notification = new Notification({
      title: 'ClassLedger',
      body:
        due.length === 1
          ? `${due[0].label}: ${due[0].detail}`
          : `${due.length} items need your attention. Open ClassLedger to review them.`,
      icon: join(resources(), 'icon.png'),
    })
    notificationPending = true
    const timeout = setTimeout(() => {
      notificationPending = false
    }, 15_000)
    notification.on('click', show)
    notification.once('show', () => {
      clearTimeout(timeout)
      notificationPending = false
      notificationError = ''
      store.notified(
        due.map((t) => t.key),
        today,
      )
    })
    notification.once('failed', (_event, error) => {
      clearTimeout(timeout)
      notificationPending = false
      notificationError = error || 'Windows could not display the reminder.'
    })
    notification.show()
  } catch (e) {
    console.error('Reminder check failed:', e)
  }
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', show)
  app
    .whenReady()
    .then(async () => {
      try {
        store = new Store(app.getPath('userData'))
      } catch (e) {
        dialog.showErrorBox(
          'ClassLedger could not open your data',
          `${e instanceof Error ? e.message : String(e)}\n\nYour data has not been reset. Your database and backups are in:\n${app.getPath('userData')}`,
        )
        app.quit()
        return
      }
      Menu.setApplicationMenu(null)
      window = new BrowserWindow({
        width: 1280,
        height: 880,
        minWidth: 920,
        minHeight: 650,
        title: 'ClassLedger',
        backgroundColor: '#ffffff',
        icon: join(resources(), 'icon.png'),
        show: false,
        webPreferences: {
          preload: join(__dirname, '../preload/index.js'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      })
      window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      window.webContents.on('will-navigate', (e) => e.preventDefault())
      window.webContents.on('context-menu', (_event, params) => {
        if (params.frame && params.frame !== window?.webContents.mainFrame)
          window?.webContents.send('ledger:previewContextMenu')
      })
      window.on('close', (e) => {
        if (!quitting && store.get().settings.notifications && tray) {
          e.preventDefault()
          window?.hide()
        }
      })
      window.on('closed', () => {
        window = null
        if (!quitting) app.quit()
      })
      const handle = (name: string, fn: (...args: any[]) => any) =>
        ipcMain.handle(`ledger:${name}`, async (event, ...args) => {
          if (
            event.sender.id !== window?.webContents.id ||
            event.senderFrame !== window.webContents.mainFrame
          )
            throw new Error('Untrusted request.')
          try {
            return await fn(...args)
          } catch (e) {
            throw new Error(
              e instanceof ZodError
                ? e.issues
                    .map((i) => `${i.path.filter((p) => p !== 'value').join(' / ')}: ${i.message}`)
                    .join('\n')
                : e instanceof Error
                  ? e.message
                  : 'The action could not be completed.',
            )
          }
        })
      handle('state', () => store.materialize())
      handle('contextMenu', (request) => {
        const c = contextMenuSchema.parse(request),
          state = store.get()
        const list =
          c.kind === 'document'
            ? state.documents
            : c.kind === 'lesson'
              ? state.lessons
              : c.kind === 'student'
                ? state.students
                : c.kind === 'family'
                  ? state.families
                  : c.kind === 'class'
                    ? state.classes
                    : state.series
        if (!list.some((r) => r.id === c.id)) throw new Error('Record not found.')
        return new Promise<ContextAction | null>((resolve) => {
          let selected: ContextAction | null = null
          const item = (
            label: string,
            action: ContextAction,
            enabled = true,
          ): MenuItemConstructorOptions => ({
            label,
            enabled,
            click: () => {
              selected = action
            },
          })
          const items: MenuItemConstructorOptions[] = c.editable
            ? [
                { role: 'undo' },
                { role: 'redo' },
                { type: 'separator' },
                { role: 'cut' },
                { role: 'copy' },
                { role: 'paste' },
                { role: 'selectAll' },
                { type: 'separator' },
              ]
            : []
          if (!c.editing) items.push(item(c.kind === 'document' ? 'Open' : 'Edit', 'open'))
          if (c.kind === 'class' && !c.editing)
            items.push(
              item(
                'Record lesson',
                'record',
                !!state.classes.find((group) => group.id === c.id)?.studentIds.length,
              ),
            )
          if (c.kind === 'document') {
            const doc = state.documents.find((d) => d.id === c.id)!
            if (!doc.voidedAt) {
              const invoice = linkedInvoice(state, doc)
              const sent = !!doc.sentAt && (!invoice || !!invoice.sentAt)
              items.push(
                item('Export PDF…', 'export', !c.dirty),
                item('Copy email', 'copyEmail', !c.dirty),
                item(sent ? 'Undo sent' : 'Mark sent', 'sent', !c.dirty),
              )
              if (doc.kind === 'report') items.push(item('Void report', 'void'))
            }
          }
          if (items.length && items.at(-1)?.type !== 'separator') items.push({ type: 'separator' })
          items.push(item('Delete…', 'delete'))
          Menu.buildFromTemplate(items).popup({
            window: window!,
            callback: () => resolve(selected),
          })
        })
      })
      const updates = new Updates(
        autoUpdater,
        app.isPackaged &&
          (!process.env.CLASSLEDGER_DATA_DIR || process.env.CLASSLEDGER_ENABLE_UPDATES === '1'),
        (status) => window?.webContents.send('ledger:update', status),
        () => {
          store.backup(
            join(app.getPath('userData'), 'backups', `before-update-${Date.now()}.sqlite`),
          )
          quitting = true
        },
        () => {
          quitting = false
        },
        (version) => {
          if (!Notification.isSupported()) return
          const notification = new Notification({
            title: 'Updating ClassLedger',
            body: `Installing version ${version}. ClassLedger will restart automatically when it is ready.`,
            icon: join(resources(), 'icon.png'),
          })
          notification.on('click', show)
          notification.show()
        },
      )
      handle('updateStatus', () => updates.state)
      handle('checkUpdate', () => updates.check())
      handle('installUpdate', () => updates.install())
      handle('mutate', (command) => {
        const s = store.mutate(command)
        if (command.type === 'settings') applyLoginPreference()
        changed()
        return s
      })
      handle('info', () => ({
        version: app.getVersion(),
        dataDir: app.getPath('userData'),
        lastBackup: store.lastBackup,
        backupError: store.backupError,
        notificationsSupported: Notification.isSupported(),
        notificationError,
      }))
      handle('openDataFolder', async () => {
        const error = await shell.openPath(app.getPath('userData'))
        if (error) throw new Error(error)
      })
      handle('copyEmail', (id) => {
        const state = store.get()
        const d = state.documents.find((d) => d.id === id && !d.voidedAt)
        if (!d) throw new Error('Document not found.')
        const invoice = linkedInvoice(state, d)
        clipboard.writeText(emailText(d, studentCc(state, invoice ? [d, invoice] : [d]), invoice))
      })
      handle('exportPdf', async (id) => {
        const state = store.get()
        const d = state.documents.find((d) => d.id === id && !d.voidedAt)
        if (!d) throw new Error('Document not found.')
        const invoice = linkedInvoice(state, d)
        const filename =
          (d.kind === 'invoice'
            ? d.number
            : `${d.studentName}-report${invoice ? '-and-invoice' : ''}-${d.from}-${d.to}`
          ).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-') + '.pdf'
        const result = await dialog.showSaveDialog(window!, {
          title: 'Export PDF',
          defaultPath: join(app.getPath('documents'), filename),
          filters: [{ name: 'PDF', extensions: ['pdf'] }],
        })
        if (result.canceled || !result.filePath) return null
        const printWindow = new BrowserWindow({
          show: false,
          webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
        })
        try {
          await printWindow.loadURL(
            'data:text/html;charset=utf-8,' +
              encodeURIComponent(documentHtml(d, reportFonts(), invoice)),
          )
          await printWindow.webContents.executeJavaScript('document.fonts.ready.then(() => true)')
          const pdf = await printWindow.webContents.printToPDF({
            printBackground: true,
            preferCSSPageSize: true,
            displayHeaderFooter: true,
            headerTemplate: '<span></span>',
            footerTemplate:
              '<div style="font-size:8px;color:#68766f;width:100%;text-align:center"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
          })
          writeFileSync(result.filePath, pdf)
          store.exported(d.id)
          changed()
          return { path: result.filePath }
        } finally {
          printWindow.destroy()
        }
      })
      handle('backup', async () => {
        const result = await dialog.showSaveDialog(window!, {
          title: 'Save backup',
          defaultPath: join(app.getPath('documents'), `classledger-backup-${localDay()}.sqlite`),
          filters: [{ name: 'ClassLedger backup', extensions: ['sqlite'] }],
        })
        return result.canceled || !result.filePath ? null : store.backup(result.filePath)
      })
      handle('restore', async () => {
        const selected = await dialog.showOpenDialog(window!, {
          title: 'Restore ClassLedger backup',
          properties: ['openFile'],
          filters: [{ name: 'ClassLedger backup', extensions: ['sqlite'] }],
        })
        if (selected.canceled || !selected.filePaths[0]) return null
        const confirmation = await dialog.showMessageBox(window!, {
          type: 'warning',
          title: 'Restore backup?',
          message: 'Replace your current records with this backup?',
          detail:
            'A safety copy of your current data will be saved first. Documents sent or payments recorded after the backup will need to be entered again.',
          buttons: ['Cancel', 'Restore backup'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        })
        if (confirmation.response !== 1) return null
        const s = store.restore(selected.filePaths[0])
        applyLoginPreference()
        changed()
        return s
      })
      const icon = nativeImage
        .createFromPath(join(resources(), 'icon.png'))
        .resize({ width: 20, height: 20 })
      tray = new Tray(icon)
      tray.setToolTip('ClassLedger')
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: 'Open ClassLedger', click: show },
          { type: 'separator' },
          {
            label: 'Quit',
            click: () => {
              quitting = true
              app.quit()
            },
          },
        ]),
      )
      tray.on('click', show)
      if (process.env.ELECTRON_RENDERER_URL) await window.loadURL(process.env.ELECTRON_RENDERER_URL)
      else await window.loadFile(join(__dirname, '../renderer/index.html'))
      void updates.start()
      if (!process.argv.includes('--hidden') || !store.get().settings.notifications) show()
      applyLoginPreference()
      timer = setInterval(remind, 60_000)
      powerMonitor.on('resume', remind)
      setTimeout(remind, 2500)
      updateTimer = setInterval(
        () => {
          void updates.check()
        },
        6 * 60 * 60 * 1000,
      )
    })
    .catch((e) => {
      dialog.showErrorBox('ClassLedger could not start', String(e))
      app.quit()
    })
  app.on('activate', show)
  app.on('window-all-closed', () => {
    if (!tray) app.quit()
  })
  app.on('before-quit', () => {
    quitting = true
    if (timer) clearInterval(timer)
    if (updateTimer) clearInterval(updateTimer)
  })
  app.on('will-quit', () => {
    tray?.destroy()
    store?.close()
  })
}
