import { withOwnerPreview } from './ownerPreview'
import http from './http'

export const uploadImage = (formData, onUploadProgress) => http.post('/api/image/upload-asset', formData, {
  timeout: 180000,
  onUploadProgress: (event) => {
    if (event.total) onUploadProgress?.(Math.round((event.loaded / event.total) * 100))
  },
})
export const viewImage = (id) => withOwnerPreview(
  () => http.get(`/api/image/view-asset/${encodeURIComponent(id)}`, { responseType: 'blob' }),
  () => previewImage(id),
)
export const previewImage = (id) => http.get(`/api/image/preview/${encodeURIComponent(id)}`, { responseType: 'blob' })
export const purgeImage = (id) => http.delete(`/api/image/purge-asset/${encodeURIComponent(id)}`)
