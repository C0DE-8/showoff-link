import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { FiAlertCircle, FiCheckCircle, FiInfo, FiX } from 'react-icons/fi'

const ToastContext = createContext(null)
const icons = { success: FiCheckCircle, error: FiAlertCircle, info: FiInfo }

function Toast({ toast, dismiss }) {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const duration = toast.type === 'error' ? 7000 : 4500
  const remaining = useRef(duration)
  const paused = hovered || focused
  const Icon = icons[toast.type] || icons.info

  useEffect(() => {
    if (leaving) {
      const exit = setTimeout(() => dismiss(toast.id), 180)
      return () => clearTimeout(exit)
    }
    if (paused) return
    const start = performance.now()
    const timer = setTimeout(() => setLeaving(true), remaining.current)
    return () => {
      clearTimeout(timer)
      remaining.current -= performance.now() - start
    }
  }, [dismiss, leaving, paused, toast.id])

  return <div className={`glass-toast toast-${toast.type}${leaving ? ' leaving' : ''}`}
    role={toast.type === 'error' ? 'alert' : 'status'}
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    onKeyDown={event => { if (event.key === 'Escape') setLeaving(true) }}
    style={{ '--lifetime': duration + 'ms', '--play': paused ? 'paused' : 'running' }}>
    <Icon className="toast-icon" aria-hidden="true" />
    <span>{toast.message}</span>
    <button type="button" onClick={() => setLeaving(true)} aria-label="Dismiss notification"><FiX /></button>
  </div>
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const nextId = useRef(0)
  const dismiss = useCallback(id => {
    setToasts(items => items.filter(item => item.id !== id))
  }, [])
  const showToast = useCallback((message, type = 'info') => {
    const id = ++nextId.current
    setToasts(items => [...items.filter(item => item.message !== message || item.type !== type),
      { id, message, type }].slice(-4))
  }, [])
  return <ToastContext.Provider value={{ showToast }}>
    {children}
    <div className="toast-stack">
      {toasts.map(toast => <Toast key={toast.id} toast={toast} dismiss={dismiss} />)}
    </div>
  </ToastContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => useContext(ToastContext)
