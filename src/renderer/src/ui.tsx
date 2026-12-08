import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react'
import { X } from 'lucide-react'
import type { Command, State } from '../../shared/model'

export type Controls = {
  state: State
  busy: boolean
  error: string
  message: string
  run: (work: () => Promise<void>) => void
  mutate: (c: Command) => Promise<State>
  close: () => void
  notice: (message: string) => void
}
export const UiContext = createContext<Controls>(null!)
export const useUi = () => useContext(UiContext)
export function Field({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input {...props} id={id} />
    </div>
  )
}
export function Textarea({
  label,
  value,
  onChange,
  rows = 3,
  disabled = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  rows?: number
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        maxLength={20000}
      />
    </div>
  )
}
export function Select({
  label,
  value,
  onChange,
  children,
  disabled = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        {children}
      </select>
    </div>
  )
}
export function Check({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string
  checked: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
      />
      <span>{label}</span>
    </label>
  )
}
export function Modal({
  title,
  children,
  wide = false,
  guard = true,
}: {
  title: string
  children: ReactNode
  wide?: boolean
  guard?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null),
    { close, busy, error, message } = useUi(),
    [dirty, setDirty] = useState(false)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const dismiss = () => {
    if (!busy && (!guard || !dirty || window.confirm('Discard unsaved changes?'))) close()
  }
  return (
    <dialog
      ref={ref}
      className={wide ? 'modal wide' : 'modal'}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      onChange={() => setDirty(true)}
    >
      <div className="modal-head">
        <h2 id="dialog-title">{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close dialog"
          onClick={dismiss}
          disabled={busy}
        >
          <X size={20} />
        </button>
      </div>
      {error ? (
        <div className="error" role="alert">
          {error}
        </div>
      ) : null}
      {message ? (
        <div className="success" role="status">
          {message}
        </div>
      ) : null}
      {children}
    </dialog>
  )
}
export function Footer({ label = 'Save', children }: { label?: string; children?: ReactNode }) {
  const { busy } = useUi()
  return (
    <div className="form-footer">
      {children}
      <button className="primary" type="submit" disabled={busy}>
        {busy ? 'Saving…' : label}
      </button>
    </div>
  )
}
export const uid = () => crypto.randomUUID()
export const centsFrom = (value: string) => Math.round(Number(value || 0) * 100)
