import http from './http'

export const getProfile = () => http.get('/api/user/profile')
export const getLinks = () => http.get('/api/user/links')
export const deleteExpiredLink = (type, id) => http.delete(`/api/user/links/${encodeURIComponent(type)}/${encodeURIComponent(id)}`)
export const updateTagname = (new_tagname) => http.put('/api/user/update-tagname', { new_tagname })
export const giftTokens = (data) => http.post('/api/user/gift-tokens', data)
export const getFriends = () => http.get('/api/user/friends')
export const searchUsers = (query) => http.get('/api/user/search', { params: { q: query } })
export const sendFriendRequest = (tagname, userId) => http.post('/api/user/friend-requests', { tagname, userId })
export const updateFriendRequest = (id, action) => http.patch(`/api/user/friend-requests/${encodeURIComponent(id)}`, { action })
export const removeFriend = (id) => http.delete(`/api/user/friends/${encodeURIComponent(id)}`)
