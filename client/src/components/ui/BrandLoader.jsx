import { useLayoutEffect, useRef } from 'react'
import mark from '../../assets/brand/mark.png'
import './BrandLoader.css'

export function AuthMark() {
  return <img className="auth-logo" src={mark} alt="Showoff Links" />
}

export default function BrandLoader({ label, modal = false }) {
  const dialog = useRef(null)
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    return () => element.close()
  }, [])

  const status = <span className="brand-loader" role="status">
    <span className="loader-orbit" aria-hidden="true"><img src={mark} alt="" /></span>
    <span>{label}</span>
  </span>

  if (!modal) return status
  return <dialog className="request-loader" ref={dialog} aria-label={label}
    onCancel={event => event.preventDefault()}>
    {status}
  </dialog>
}
