/*
 * ESC/POS, the language nearly every cheap thermal printer understands. The receipt goes as a
 * picture, because these printers have no Sinhala or Tamil letters inside.
 */
const ESC = 0x1b, GS = 0x1d
const BAND = 128 // rows per block: small enough for the tiny memory of a 58mm printer

export interface Bitmap { width: number; height: number; data: Uint8ClampedArray }

export const dotsFor = (paper: 58 | 80) => (paper === 58 ? 384 : 576)
export const openDrawer = () => new Uint8Array([ESC, 0x70, 0, 25, 250])

/** One bit per dot, black where the picture is dark. */
function pack(img: Bitmap): { bytes: Uint8Array; rowBytes: number } {
  const rowBytes = Math.ceil(img.width / 8), bytes = new Uint8Array(rowBytes * img.height)
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      const i = (y * img.width + x) * 4
      const light = img.data[i]! * 0.299 + img.data[i + 1]! * 0.587 + img.data[i + 2]! * 0.114
      if (img.data[i + 3]! > 127 && light < 150) bytes[y * rowBytes + (x >> 3)]! |= 0x80 >> (x & 7)
    }
  return { bytes, rowBytes }
}

export function encodeReceipt(img: Bitmap, o: { cut: boolean; drawer: boolean }): Uint8Array {
  const { bytes, rowBytes } = pack(img)
  const out: number[] = [ESC, 0x40]
  if (o.drawer) out.push(...openDrawer())
  const blank = (y: number) => { for (let i = y * rowBytes; i < (y + 1) * rowBytes; i++) if (bytes[i]) return false; return true }
  let y = 0
  while (y < img.height) {
    let end = y
    while (end < img.height && blank(end)) end++
    // White space is sent as paper feed, which is much quicker over Bluetooth than sending empty rows.
    for (let gap = end - y; gap > 0; gap -= 255) out.push(ESC, 0x4a, Math.min(gap, 255))
    y = end
    while (end < img.height && end - y < BAND && !blank(end)) end++
    const rows = end - y
    if (rows) {
      out.push(GS, 0x76, 0x30, 0, rowBytes & 255, rowBytes >> 8, rows & 255, rows >> 8)
      for (let i = y * rowBytes; i < end * rowBytes; i++) out.push(bytes[i]!)
    }
    y = end
  }
  out.push(ESC, 0x64, 4) // clear the tear bar
  if (o.cut) out.push(GS, 0x56, 0x42, 0)
  return new Uint8Array(out)
}
