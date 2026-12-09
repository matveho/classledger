import { useEffect, useState } from 'react'
import type { UpdateStatus } from '../../shared/model'

export function useUpdates() {
  const [update, setUpdate] = useState<UpdateStatus>({
    status: 'idle',
    startup: true,
    version: '',
    percent: 0,
    error: '',
  })
  useEffect(() => {
    let received = false
    let active = true
    const apply = (status: UpdateStatus) => {
      received = true
      if (active) setUpdate(status)
    }
    const unsubscribe = window.ledger.onUpdate(apply)
    window.ledger
      .updateStatus()
      .then((status) => {
        if (active && !received) setUpdate(status)
      })
      .catch(() => {
        if (active && !received)
          setUpdate({
            status: 'error',
            startup: false,
            version: '',
            percent: 0,
            error: 'Could not check for updates.',
          })
      })
    return () => {
      active = false
      unsubscribe()
    }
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
