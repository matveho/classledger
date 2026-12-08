import { useEffect, useState } from 'react'
import type { Info } from '../../shared/model'
import { Check, Field, Footer, Modal, Select, Textarea, useUi } from './ui'
import { UpdateControl } from './Updates'

export default function Settings() {
  const { state, run, mutate, close, notice, busy } = useUi(),
    [value, setValue] = useState({ ...state.settings }),
    [info, setInfo] = useState<Info | null>(null)
  useEffect(() => {
    window.ledger
      .info()
      .then(setInfo)
      .catch(() => {})
  }, [])
  return (
    <Modal title="Settings">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => {
            await mutate({ type: 'settings', value })
            close()
          })
        }}
      >
        <div className="modal-body">
          <div className="form-grid">
            <Field
              label="Your name / business name"
              required
              value={value.teacherName}
              onChange={(e) => setValue({ ...value, teacherName: e.target.value })}
            />
            <Field
              label="Your email"
              type="email"
              value={value.email}
              onChange={(e) => setValue({ ...value, email: e.target.value })}
            />
          </div>
          <Textarea
            label="Address (optional, included on documents)"
            rows={2}
            value={value.address}
            onChange={(v) => setValue({ ...value, address: v })}
          />
          <Textarea
            label="Payment instructions"
            rows={3}
            value={value.paymentInstructions}
            onChange={(v) => setValue({ ...value, paymentInstructions: v })}
          />
          <div className="form-grid">
            <Select
              label="Currency"
              value={value.currency}
              onChange={(v) => setValue({ ...value, currency: v as typeof value.currency })}
            >
              {['CAD', 'USD', 'GBP', 'EUR', 'AUD'].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
            <Field
              label="Monthly report reminder day"
              type="number"
              min="1"
              max="28"
              required
              value={value.reportDay}
              onChange={(e) => setValue({ ...value, reportDay: Number(e.target.value) })}
            />
            <Field
              label="Tax rate (%)"
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={value.taxPercent}
              onChange={(e) => setValue({ ...value, taxPercent: Number(e.target.value) })}
            />
            {value.taxPercent > 0 ? (
              <Field
                label="Tax label"
                value={value.taxName}
                onChange={(e) => setValue({ ...value, taxName: e.target.value })}
              />
            ) : null}
          </div>
          <p className="hint">
            Report reminders cover the previous month. Tax is applied to lesson charges after
            credits.
          </p>
          <Check
            label="CC students on emails"
            checked={value.ccStudents}
            onChange={(v) => setValue({ ...value, ccStudents: v })}
          />
          <Check
            label="Desktop reminders"
            checked={value.notifications}
            onChange={(v) => setValue({ ...value, notifications: v })}
          />
          <Check
            label="Start ClassLedger when I sign in"
            checked={value.launchAtLogin}
            onChange={(v) => setValue({ ...value, launchAtLogin: v })}
          />
          <p className="hint">
            With reminders enabled, closing the window keeps ClassLedger in the system tray. Choose
            Quit in its tray menu to exit. Missed reminders return when the app runs again.
          </p>
          {info && !info.notificationsSupported ? (
            <p className="callout">
              Desktop notifications are unavailable on this system. Pending work still appears on
              the main screen.
            </p>
          ) : null}
          {info?.notificationError ? (
            <p className="error">Reminder could not be displayed: {info.notificationError}</p>
          ) : null}
          <section className="backup-section">
            <h3>Backups</h3>
            <p className="hint">
              A local backup is updated after every save. The most recent 30 daily backups are kept.
              Save another copy to a separate drive to protect against device failure.
            </p>
            {info?.backupError ? (
              <p className="error">Automatic backup failed: {info.backupError}</p>
            ) : info?.lastBackup ? (
              <p className="hint">Last backup: {new Date(info.lastBackup).toLocaleString()}</p>
            ) : null}
            <div className="toolbar">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const path = await window.ledger.backup()
                    if (path) notice(`Backup saved to ${path}`)
                  })
                }
              >
                Save backup
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const next = await window.ledger.restore()
                    if (next) {
                      setValue({ ...next.settings })
                      notice('Backup restored.')
                      setInfo(await window.ledger.info())
                    }
                  })
                }
              >
                Restore backup
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await window.ledger.openDataFolder()
                  })
                }
              >
                Open data folder
              </button>
            </div>
            <p className="hint">{info ? `ClassLedger ${info.version} · ${info.dataDir}` : ''}</p>
            <UpdateControl />
          </section>
        </div>
        <Footer label="Save settings" />
      </form>
    </Modal>
  )
}
