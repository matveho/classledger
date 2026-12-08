import { useEffect, useState } from 'react'
import type { UpdateStatus } from '../../shared/model'

export function useUpdates() {
  const [update, setUpdate] = useState<UpdateStatus>({
    status: 'idle',
    version: '',
    percent: 0,
    error: '',
  })
  useEffect(() => {
    const off = window.ledger.onUpdate(setUpdate)
    window.ledger
      .updateStatus()
      .then(setUpdate)
      .catch(() => {})
    return off
  }, [])
  return update
}

export function UpdateControl() {
  const update = useUpdates()
  return (
    <div className="update-control">
      <button
        type="button"
        disabled={['checking', 'downloading', 'installing', 'disabled'].includes(update.status)}
        onClick={() => {
          void window.ledger.checkUpdate()
        }}
      >
        {update.status === 'checking' ? 'Checking…' : 'Check for updates'}
      </button>
      <span className="muted" role="status">
        {update.status === 'current'
          ? 'Up to date'
          : update.status === 'available'
            ? `Version ${update.version} available`
            : update.error}
      </span>
    </div>
  )
}
