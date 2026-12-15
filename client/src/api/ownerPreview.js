// Some servers only accept the tagged recipient on the shared photo route.
// The preview endpoint independently verifies the signed-in owner.
export async function withOwnerPreview(read, preview) {
  try {
    return await read()
  } catch (error) {
    if (error.response?.status !== 403 || !error.config?.headers?.Authorization) throw error
    try {
      return await preview()
    } catch (previewError) {
      // The owner-only query returns 404 when the viewer isn't the creator.
      if (previewError.response?.status === 404) throw error
      throw previewError
    }
  }
}
