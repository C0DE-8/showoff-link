import BrandLoader from '../../components/ui/BrandLoader'
import { useEffect, useState } from 'react'
import { FiCheck, FiSave, FiSearch, FiUser, FiUserPlus, FiX } from 'react-icons/fi'
import { useAuth } from '../../context/AuthContext'
import * as userApi from '../../api/user'

const normalizeTag = value => value.trim().replace(/^@/, '').trim().toLowerCase()

export default function Profile() {
  const { user } = useAuth()
  const [profile, setProfile] = useState(user)
  const [tag, setTag] = useState(user?.tagname || '')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loadingFriends, setLoadingFriends] = useState(true)
  const [friends, setFriends] = useState({ friends: [], incoming: [], outgoing: [] })
  const [friendQuery, setFriendQuery] = useState('')
  const [search, setSearch] = useState(null)
  const [feedback, setFeedback] = useState('')
  const query = normalizeTag(friendQuery)
  const results = search?.query === query ? search.users : null
  const [friendBusy, setFriendBusy] = useState(false)

  const loadFriends = () => userApi.getFriends().then(({ data }) => setFriends(data)).catch(() => setError('Could not load your friends.'))

  useEffect(() => {
    userApi.getProfile().then(({ data }) => { setProfile(data.profile); setTag(data.profile.tagname || '') }).catch(() => setError('Could not load your profile.'))
    loadFriends().finally(() => setLoadingFriends(false))
  }, [])

  const save = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    try { const { data } = await userApi.updateTagname(tag); setTag(data.tagname); setMessage(data.message || 'Your tag is updated.') }
    catch (err) { setError(err.response?.data?.error || 'Could not update your tag.') }
    finally { setBusy(false) }
  }

  useEffect(() => {
    if (query.length < 2) return
    let active = true
    const timer = setTimeout(async () => {
      try {
        const { data } = await userApi.searchUsers(query)
        if (active) setSearch({ query, users: data.users })
      } catch {
        if (active) setSearch({ query, users: [], failed: true })
      }
    }, 250)
    return () => { active = false; clearTimeout(timer) }
  }, [query])

  const runFriendAction = async (operation) => {
    setFriendBusy(true)
    setFeedback('')
    try {
      const { data } = await operation()
      setFeedback(data.message)
      setFriendQuery('')
      setSearch(null)
      await loadFriends()
    } catch (err) {
      setFeedback(err.response?.data?.error || 'Could not update the friend request.')
      if ([404, 409].includes(err.response?.status)) await loadFriends()
    } finally {
      setFriendBusy(false)
    }
  }

  const respondToRequest = (id, action) => runFriendAction(() => userApi.updateFriendRequest(id, action))

  const renderResult = (person) => {
    const matches = entry => entry.user_id === person.id
    const incoming = friends.incoming.find(matches)
    const status = friends.friends.some(matches) ? 'Friends'
      : friends.outgoing.some(matches) ? 'Request sent' : null
    return <button type="button" key={person.id} disabled={friendBusy || !!status}
      onClick={() => incoming ? respondToRequest(incoming.id, 'accept')
        : runFriendAction(() => userApi.sendFriendRequest(person.tagname, person.id))}>
      <span><strong>{person.full_name}</strong><small>@{person.tagname}</small></span>
      <b>{status || (incoming ? 'Accept request' : 'Add friend')}</b>
    </button>
  }

  return <section className="form-panel wide-panel">{loadingFriends && <BrandLoader label="Loading friends…" />}{busy && <BrandLoader modal label="Saving your profile…" />}
    <div className="form-page-heading"><span className="create-icon"><FiUser /></span><div><div className="section-kicker">YOUR ACCOUNT</div><h2>Profile & settings</h2><p>Make your public tag feel like you.</p></div></div>
    {message && <div className="success-message" role="status">{message}</div>}{error && <div className="form-error" role="alert">{error}</div>}
    <div className="profile-summary"><div className="avatar profile-avatar">{profile?.full_name?.[0] || 'S'}</div><div><strong>{profile?.full_name}</strong><span>{profile?.email}</span></div><span className="status-pill status-good"><i/>Verified</span></div>
    <form className="workspace-form narrow-form" onSubmit={save}><label>Public tag<input value={tag} onChange={e => setTag(e.target.value.replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, ''))} minLength="3" required/><small>Friends can use this tag to find you and send private moments.</small></label><button className="button button-dark" disabled={busy}><FiSave />{busy ? 'Saving…' : 'Save changes'}<FiCheck /></button></form>
    <section className="friends-section">
      <div className="friends-heading"><div><div className="section-kicker">YOUR CIRCLE</div><h3>Friends</h3><p>Find people by tagname and approve who can receive your private moments.</p></div><FiUserPlus /></div>
      <div className="friend-search">
        <FiSearch />
        <input value={friendQuery} disabled={friendBusy} onChange={e => {
          setFriendQuery(e.target.value)
          setFeedback('')
          if (normalizeTag(e.target.value) !== query) setSearch(null)
        }} onKeyDown={e => { if (e.key === 'Escape') setFriendQuery('') }}
          placeholder="Search by @tagname" aria-label="Search users by tagname" />
      </div>
      <div role="status">
        {(friendBusy || feedback) && <p className="friends-empty">{friendBusy ? <BrandLoader label="Updating…" /> : feedback}</p>}
        {query.length === 1 && <p className="friends-empty">Enter at least two characters.</p>}
        {query.length >= 2 && !results?.length && <p className="friends-empty">
          {!results ? 'Searching…' : search.failed ? 'Search failed. Try again.' : 'No matching tags.'}
        </p>}
      </div>
      {!!results?.length && <div className="friend-search-results">{results.map(renderResult)}</div>}
      {friends.outgoing.length > 0 && <div className="friend-list-block">
        <h4>Sent requests</h4>
        {friends.outgoing.map(request => <div className="friend-row" key={request.id}>
          <span><strong>{request.full_name}</strong><small>@{request.tagname}</small></span>
          <span className="friend-status">Pending</span>
        </div>)}
      </div>}
      {friends.incoming.length > 0 && <div className="friend-list-block"><h4>Friend requests</h4>{friends.incoming.map(request => <div className="friend-row" key={request.id}><span><strong>{request.full_name}</strong><small>@{request.tagname}</small></span><span className="friend-row-actions"><button type="button" className="icon-button friend-accept" onClick={() => respondToRequest(request.id, 'accept')} disabled={friendBusy} aria-label={`Accept @${request.tagname}`} title="Accept"><FiCheck /></button><button type="button" className="icon-button friend-reject" onClick={() => respondToRequest(request.id, 'reject')} disabled={friendBusy} aria-label={`Reject @${request.tagname}`} title="Reject"><FiX /></button></span></div>)}</div>}
      {friends.friends.length > 0 && <div className="friend-list-block"><h4>Accepted friends</h4>{friends.friends.map(friend => <div className="friend-row" key={friend.id}><span><strong>{friend.full_name}</strong><small>@{friend.tagname}</small></span><span className="friend-status">Ready to receive</span></div>)}</div>}
      {!query && !friends.outgoing.length && friends.friends.length === 0 && friends.incoming.length === 0 && <p className="friends-empty">Search for a tagname above to start building your circle.</p>}
    </section>
  </section>
}
