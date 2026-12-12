import { useEffect, useState } from 'react'
import { FiCheck, FiSave, FiSearch, FiUser, FiUserPlus, FiX } from 'react-icons/fi'
import { useAuth } from '../../context/AuthContext'
import * as userApi from '../../api/user'

export default function Profile() {
  const { user } = useAuth()
  const [profile, setProfile] = useState(user)
  const [tag, setTag] = useState(user?.tagname || '')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [friends, setFriends] = useState({ friends: [], incoming: [], outgoing: [] })
  const [friendQuery, setFriendQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [friendBusy, setFriendBusy] = useState(false)

  const loadFriends = () => userApi.getFriends().then(({ data }) => setFriends(data)).catch(() => setError('Could not load your friends.'))

  useEffect(() => {
    userApi.getProfile().then(({ data }) => { setProfile(data.profile); setTag(data.profile.tagname || '') }).catch(() => setError('Could not load your profile.'))
    loadFriends()
  }, [])

  const save = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    try { const { data } = await userApi.updateTagname(tag); setTag(data.tagname); setMessage(data.message || 'Your tag is updated.') }
    catch (err) { setError(err.response?.data?.error || 'Could not update your tag.') }
    finally { setBusy(false) }
  }

  const searchFriends = async (value) => {
    setFriendQuery(value)
    if (value.replace(/^@/, '').trim().length < 2) return setSearchResults([])
    try { const { data } = await userApi.searchUsers(value); setSearchResults(data.users || []) } catch { setSearchResults([]) }
  }

  const addFriend = async (tagname) => {
    setFriendBusy(true); setError('')
    try { const { data } = await userApi.sendFriendRequest(tagname); setMessage(data.message); setSearchResults([]); setFriendQuery(''); await loadFriends() }
    catch (err) { setError(err.response?.data?.error || 'Could not send the friend request.') }
    finally { setFriendBusy(false) }
  }

  const respondToRequest = async (id, action) => {
    setFriendBusy(true); setError('')
    try { const { data } = await userApi.updateFriendRequest(id, action); setMessage(data.message); await loadFriends() }
    catch (err) { setError(err.response?.data?.error || 'Could not update the friend request.') }
    finally { setFriendBusy(false) }
  }

  return <section className="form-panel wide-panel">
    <div className="form-page-heading"><span className="create-icon"><FiUser /></span><div><div className="section-kicker">YOUR ACCOUNT</div><h2>Profile & settings</h2><p>Make your public tag feel like you.</p></div></div>
    {message && <div className="success-message">{message}</div>}{error && <div className="form-error">{error}</div>}
    <div className="profile-summary"><div className="avatar profile-avatar">{profile?.full_name?.[0] || 'S'}</div><div><strong>{profile?.full_name}</strong><span>{profile?.email}</span></div><span className="status-pill status-good"><i/>Verified</span></div>
    <form className="workspace-form narrow-form" onSubmit={save}><label>Public tag<input value={tag} onChange={e => setTag(e.target.value.replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, ''))} minLength="3" required/><small>Friends can use this tag to find you and send private moments.</small></label><button className="button button-dark" disabled={busy}><FiSave />{busy ? 'Saving…' : 'Save changes'}<FiCheck /></button></form>
    <section className="friends-section">
      <div className="friends-heading"><div><div className="section-kicker">YOUR CIRCLE</div><h3>Friends</h3><p>Find people by tagname and approve who can receive your private moments.</p></div><FiUserPlus /></div>
      <div className="friend-search"><FiSearch /><input value={friendQuery} onChange={e => searchFriends(e.target.value)} placeholder="Search by @tagname" aria-label="Search users by tagname" />{searchResults.length > 0 && <div className="friend-search-results">{searchResults.map(result => <button type="button" key={result.id} onClick={() => addFriend(result.tagname)} disabled={friendBusy}><span><strong>{result.full_name}</strong><small>@{result.tagname}</small></span><FiUserPlus /></button>)}</div>}</div>
      {friends.incoming.length > 0 && <div className="friend-list-block"><h4>Friend requests</h4>{friends.incoming.map(request => <div className="friend-row" key={request.id}><span><strong>{request.full_name}</strong><small>@{request.tagname}</small></span><span className="friend-row-actions"><button type="button" className="icon-button friend-accept" onClick={() => respondToRequest(request.id, 'accept')} disabled={friendBusy} aria-label={`Accept @${request.tagname}`} title="Accept"><FiCheck /></button><button type="button" className="icon-button friend-reject" onClick={() => respondToRequest(request.id, 'reject')} disabled={friendBusy} aria-label={`Reject @${request.tagname}`} title="Reject"><FiX /></button></span></div>)}</div>}
      {friends.friends.length > 0 && <div className="friend-list-block"><h4>Accepted friends</h4>{friends.friends.map(friend => <div className="friend-row" key={friend.id}><span><strong>{friend.full_name}</strong><small>@{friend.tagname}</small></span><span className="friend-status">Ready to receive</span></div>)}</div>}
      {friends.friends.length === 0 && friends.incoming.length === 0 && <p className="friends-empty">Search for a tagname above to start building your circle.</p>}
    </section>
  </section>
}
