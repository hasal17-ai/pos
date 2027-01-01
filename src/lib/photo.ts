import { useEffect, useState } from 'react'
import { db } from './db'

const SIDE = 400

/** Crops a photo to a square and shrinks it to about 30 KB, so thousands fit on a cheap tablet. */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const cut = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas')
    c.width = c.height = Math.min(SIDE, cut)
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, (img.naturalWidth - cut) / 2, (img.naturalHeight - cut) / 2, cut, cut, 0, 0, c.width, c.height)
    return await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('No picture'))), 'image/jpeg', 0.82))
  } finally { URL.revokeObjectURL(url) }
}

// A photo never changes under its id, so its address can be kept while the app is open.
const urls = new Map<string, string>()
export function useLocalPhoto(id: string): string | undefined {
  const [url, setUrl] = useState(urls.get(id))
  useEffect(() => {
    let stop = false
    const known = urls.get(id)
    if (known) { setUrl(known); return }
    setUrl(undefined)
    db.photos.get(id).then(p => {
      if (!p) return
      const made = urls.get(id) ?? URL.createObjectURL(p.blob)
      urls.set(id, made)
      if (!stop) setUrl(made)
    }, console.error)
    return () => { stop = true }
  }, [id])
  return url
}
