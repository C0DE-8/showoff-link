import brandMark from '../../assets/brand/mark.png'
import { useEffect, useRef, useState } from 'react'

export default function AccountEditDialog({ edit, onClose, onSave }) {
  const dialog = useRef(null)
  const [error, setError] = useState('')
  const password = edit.password
  const title = password ? 'Reset password' : 'Set token balance'

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  function submit(event) {
    event.preventDefault()
    const value = event.currentTarget.elements.entry.value
    if (password && value.length < 8) return setError('Use at least 8 characters.')
    if (!password && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))) {
      return setError('Enter a non-negative whole number of tokens.')
    }
    onSave(edit.user, value)
    onClose()
  }

  return <dialog ref={dialog} className="account-edit" aria-labelledby="edit-title" onCancel={onClose}>
    <form onSubmit={submit} noValidate>
      <img width="44" src={brandMark} alt="" />
      <h2 id="edit-title">{title}</h2>
      <p>{edit.user.email}</p>
      <label>{password ? 'New password' : 'Token balance'}
        <input autoFocus name="entry" type={password ? 'password' : 'text'}
          inputMode={password ? 'text' : 'numeric'} autoComplete={password ? 'new-password' : 'off'}
          defaultValue={password ? '' : edit.user.tokens ?? 0}
          onChange={() => setError('')} aria-invalid={!!error} />
      </label>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="dialog-actions">
        <button type="button" className="button button-quiet" onClick={onClose}>Cancel</button>
        <button className="button button-dark">{password ? title : 'Save balance'}</button>
      </div>
    </form>
  </dialog>
}
