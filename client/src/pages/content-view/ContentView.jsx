import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { FiAlertCircle, FiArrowLeft } from 'react-icons/fi'
import * as noteApi from '../../api/note'
import * as imageApi from '../../api/image'
import * as audioApi from '../../api/audio'
import * as skinApi from '../../api/skin'
import AudioPlayer from '../../components/media/AudioPlayer'
import { useAuth } from '../../context/AuthContext'

function preloadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve()
    image.onerror = () => reject(new Error('This image could not be loaded.'))
    image.src = src

    if (image.complete) {
      if (image.naturalWidth > 0) resolve()
      else reject(new Error('This image could not be loaded.'))
    }
  })
}

export default function ContentView({ type }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [content, setContent] = useState(null)
  const [error, setError] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [skinImage, setSkinImage] = useState('')
  const [imagePrompt, setImagePrompt] = useState('')
  const skinObjectUrlRef = useRef('')

  useEffect(() => {
    let contentObjectUrl = ''
    let skinObjectUrl = ''
    let cancelled = false

    const loadSkin = async (skinId) => {
      if (!skinId) return ''
      try {
        const response = await skinApi.getPublicSkin(skinId)
        const objectUrl = URL.createObjectURL(response.data)
        if (cancelled) {
          URL.revokeObjectURL(objectUrl)
          return ''
        }
        skinObjectUrl = objectUrl
        skinObjectUrlRef.current = objectUrl
        setSkinImage(objectUrl)
        return objectUrl
      } catch {
        return ''
      }
    }

    const load = async () => {
      setContent(null)
      setError('')
      setImageUrl('')
      setSkinImage('')
      setImagePrompt('')
      try {
        if (type === 'note') {
          const { data } = await noteApi.readNote(id)
          if (!cancelled) {
            setContent(data)
            setSkinImage(data.skin_image || '')
          }
        } else if (type === 'image') {
          const response = await imageApi.viewImage(id)
          contentObjectUrl = URL.createObjectURL(response.data)
          await preloadImage(contentObjectUrl)
          if (!cancelled) {
            setImageUrl(contentObjectUrl)
            setContent({})
            const promptHeader = response.headers['x-image-prompt']
            if (promptHeader) setImagePrompt(decodeURIComponent(promptHeader))
          }
          await loadSkin(response.headers['x-skin-id'])
        } else {
          try {
            const { data } = await audioApi.getVoiceSkin(id)
            await loadSkin(data.skin_id)
          } catch (err) {
            if ([401, 403].includes(err.response?.status)) throw err
            // Voice playback remains available when the optional skin is missing.
          }
          if (!cancelled) setContent({ audioId: id })
        }
      } catch (loadError) {
        if (!cancelled) {
          const status = loadError.response?.status
          const messages = {
            401: 'Sign in with the account that sent or received this moment.',
            403: 'Only the sender and tagged friend can open this moment. Check which account you’re using.',
            404: 'This moment could not be found.',
            410: 'This moment has reached its view limit.',
          }
          setError({ status, message: messages[status] || loadError.response?.data?.error || 'Could not load this moment. Please try again.' })
        }
      }
    }

    // Skip the discarded Strict Mode mount before spending a view.
    const timer = setTimeout(load, 0)
    return () => {
      clearTimeout(timer)
      cancelled = true
      if (contentObjectUrl) URL.revokeObjectURL(contentObjectUrl)
      if (skinObjectUrl) URL.revokeObjectURL(skinObjectUrl)
      if (skinObjectUrlRef.current === skinObjectUrl) skinObjectUrlRef.current = ''
    }
  }, [id, type])

  const loadVoice = async () => {
    const result = await audioApi.fetchVoice(content.audioId)
    if (result.skinId && !skinObjectUrlRef.current) {
      loadSkinAfterPlayback(result.skinId)
    }
    return result.url
  }

  const loadSkinAfterPlayback = async (skinId) => {
    try {
      const response = await skinApi.getPublicSkin(skinId)
      const nextSkinUrl = URL.createObjectURL(response.data)
      if (skinObjectUrlRef.current) URL.revokeObjectURL(skinObjectUrlRef.current)
      skinObjectUrlRef.current = nextSkinUrl
      setSkinImage(nextSkinUrl)
    } catch {
      // Voice playback remains available when the optional skin is missing.
    }
  }

  const stageStyle = skinImage && type !== 'image' ? {
    backgroundImage: `linear-gradient(rgba(12, 11, 17, .18), rgba(12, 11, 17, .32)), url("${skinImage}")`
  } : undefined

  return (
    <main className={`share-view share-view-${type} ${skinImage && type !== 'image' ? 'has-share-skin' : ''}`} style={stageStyle}>
      <button
        type="button"
        className="share-back-button"
        aria-label={user ? 'Back to dashboard' : 'Back to login'}
        title={user ? 'Back to dashboard' : 'Back to login'}
        onClick={() => navigate(user ? '/dashboard' : '/login')}
      >
        <FiArrowLeft />
      </button>
      <div className="share-vignette" aria-hidden="true" />
      <section className={`share-stage share-stage-${type}`} aria-live="polite">
        {error ? (
          <div className="share-error">
            <FiAlertCircle />
            <h1>{[401, 403].includes(error.status) ? 'Private moment' : 'Moment unavailable'}</h1>
            <p>{error.message}</p>
            {[401, 403].includes(error.status) && (
              <button className="button button-dark" onClick={() => {
                if (user) logout()
                navigate('/login', { state: { moment: window.location.pathname }, replace: true })
              }}>{user ? 'Switch account' : 'Sign in'}</button>
            )}
          </div>
        ) : !content ? (
          type === 'image' ? (
            <div className="share-image-loading" role="status" aria-label="Loading image">
              <span className="share-image-skeleton" aria-hidden="true" />
              <span className="share-image-loading-text">Loading image…</span>
            </div>
          ) : <div className="share-loading"><span className="spinner" /><p>Opening something made for you…</p></div>
        ) : (
          <>
            {type === 'note' && <blockquote className="share-quote">“{content.note_content}”</blockquote>}
            {type === 'image' && <>
              <img className="share-image" src={imageUrl} alt="A photo shared just for you" />
              {imagePrompt && <div className="share-image-prompt" aria-label="Image prompt">#{imagePrompt.replace(/^#+/, '').trim()}</div>}
            </>}
            {type === 'voice' && <>
              <AudioPlayer className="share-audio" loadSource={loadVoice} label="A voice hello" showLabel={false} />
            </>}
          </>
        )}
      </section>
    </main>
  )
}
