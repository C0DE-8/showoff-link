import http from './http'

export const getUsers = () => http.get('/api/admin/users')
export const getSignupTokenCampaign = () => http.get('/api/admin/signup-token-campaign')
export const saveSignupTokenCampaign = (campaign) => http.put('/api/admin/signup-token-campaign', campaign)
export const setUserVerification = (userId, isVerified) => http.patch(`/api/admin/users/${encodeURIComponent(userId)}/verification`, { isVerified })
export const setUserTokens = (userId, tokens) => http.patch(`/api/admin/users/${encodeURIComponent(userId)}/tokens`, { tokens })
export const resetUserPassword = (userId, newPassword) => http.patch(`/api/admin/users/${encodeURIComponent(userId)}/password`, { newPassword })
export const deleteUser = (userId) => http.delete(`/api/admin/users/${encodeURIComponent(userId)}`)
export const uploadSkin = (formData) => http.post('/api/admin/admin/upload-skin', formData)
export const updateSkin = (skinId, formData) => http.patch(`/api/admin/skins/${encodeURIComponent(skinId)}`, formData)
export const deleteSkin = (skinId) => http.delete(`/api/admin/skins/${encodeURIComponent(skinId)}`)
