/** Longest side of the stored square, and the hard ceiling on the encoded text. */
const SIZE = 128
const MAX_CHARS = 48_000

/** Centre square of a w x h image, so portraits are not squashed. */
export function coverCrop(w: number, h: number): { sx: number; sy: number; size: number } {
  const size = Math.min(w, h)
  return { sx: (w - size) / 2, sy: (h - size) / 2, size }
}

/**
 * Shrinks a picked image to a 128px square JPEG data URL, stored inline in
 * profiles.avatar_url.
 * ponytail: data URL in the row, move to Supabase Storage if avatars ever need
 * to be bigger than a thumbnail or shared across many rows.
 */
export async function fileToAvatarDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.')
  if (file.size > 10 * 1024 * 1024) throw new Error('Choose an image under 10 MB.')

  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser cannot resize images.')

  const { sx, sy, size } = coverCrop(bitmap.width, bitmap.height)
  ctx.fillStyle = '#ffffff' // JPEG has no alpha; transparent PNGs would go black.
  ctx.fillRect(0, 0, SIZE, SIZE)
  ctx.drawImage(bitmap, sx, sy, size, size, 0, 0, SIZE, SIZE)
  bitmap.close()

  const url = canvas.toDataURL('image/jpeg', 0.82)
  if (url.length > MAX_CHARS) throw new Error('That image is too detailed to store. Try another.')
  return url
}
