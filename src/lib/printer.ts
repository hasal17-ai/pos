import type { PosDb } from './db'
import { drawReceipt, toPng } from './drawReceipt'
import { dotsFor, encodeReceipt, openDrawer } from './escpos'
import type { Row } from './receipt'

export type Via = 'dialog' | 'usb' | 'bluetooth' | 'ble'
export interface PrinterSettings { paper: 58 | 80; via: Via; auto: boolean; drawer: boolean; device: { name: string; key: string } | null }
export const defaultPrinter: PrinterSettings = { paper: 58, via: 'dialog', auto: false, drawer: false, device: null }

export const loadPrinter = async (db: PosDb): Promise<PrinterSettings> => ({ ...defaultPrinter, ...((await db.meta.get('printer'))?.value as Partial<PrinterSettings> | undefined) })
export const savePrinter = (db: PosDb, p: PrinterSettings) => db.meta.put({ key: 'printer', value: p })

/** What this browser can talk to. Bluetooth "classic" (most cheap printers) goes through Web Serial. */
export const can = () => ({ usb: 'usb' in navigator, bluetooth: 'serial' in navigator, ble: 'bluetooth' in navigator })

export class PrintError extends Error {
  constructor(public reason: 'choose' | 'failed' | 'blocked', cause?: unknown) { super(reason, { cause }) }
}

/** A printer with no paper simply stops answering, so nothing here waits for ever. */
const within = <T>(ms: number, p: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([p, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('The printer stopped answering')), ms) })]).finally(() => clearTimeout(timer))
}
const WRITE = 8000, CONNECT = 15000

interface Link { name: string; key: string; write(data: Uint8Array<ArrayBuffer>): Promise<void>; close(): Promise<void> }
let open: { via: Via; link: Link } | null = null

// ── USB ──
const usbKey = (d: USBDevice) => `${d.vendorId}:${d.productId}:${d.serialNumber ?? ''}`
async function usbLink(d: USBDevice): Promise<Link> {
  await d.open()
  if (!d.configuration) await d.selectConfiguration(1)
  const faces = d.configuration!.interfaces.flatMap(i => i.alternates.map(a => ({ i, a })))
  const face = [...faces].sort((x, y) => Number(y.a.interfaceClass === 7) - Number(x.a.interfaceClass === 7)).find(f => f.a.endpoints.some(e => e.direction === 'out' && e.type === 'bulk'))
  if (!face) throw new Error('Not a printer')
  await d.claimInterface(face.i.interfaceNumber)
  const out = face.a.endpoints.find(e => e.direction === 'out' && e.type === 'bulk')!.endpointNumber
  return {
    name: d.productName || 'USB', key: usbKey(d), close: () => d.close(),
    async write(data) {
      for (let i = 0; i < data.length; i += 8192) {
        const r = await within(WRITE, d.transferOut(out, data.slice(i, i + 8192)))
        if (r.status !== 'ok') throw new Error(`USB ${r.status}`)
      }
    },
  }
}

// ── Bluetooth classic and USB-serial ──
const portKey = (p: SerialPort) => JSON.stringify(p.getInfo())
async function serialLink(p: SerialPort): Promise<Link> {
  if (!p.writable) await p.open({ baudRate: 9600, bufferSize: 4096 })
  return {
    name: p.getInfo().usbVendorId ? 'USB' : 'Bluetooth', key: portKey(p), close: () => p.close(),
    async write(data) {
      const w = p.writable!.getWriter()
      try { for (let i = 0; i < data.length; i += 1024) await within(WRITE, w.write(data.slice(i, i + 1024))) }
      catch (e) { w.abort().catch(() => {}); throw e } // or the port can never be closed and opened again
      finally { w.releaseLock() }
    },
  }
}

// ── Bluetooth Low Energy: the service ids used by common receipt printers ──
const BLE = ['000018f0-0000-1000-8000-00805f9b34fb', '0000ff00-0000-1000-8000-00805f9b34fb', '0000ffe0-0000-1000-8000-00805f9b34fb', '49535343-fe7d-4ae5-8fa9-9fafd205e455', 'e7810a71-73ae-499d-8c15-faa9aef0c3f2']
let bleDevice: BluetoothDevice | null = null
async function bleLink(d: BluetoothDevice): Promise<Link> {
  const server = await d.gatt!.connect()
  for (const s of await server.getPrimaryServices())
    for (const c of await s.getCharacteristics()) {
      const quick = c.properties.writeWithoutResponse
      if (!quick && !c.properties.write) continue
      bleDevice = d
      return {
        name: d.name || 'Bluetooth', key: d.id, close: async () => d.gatt?.disconnect(),
        async write(data) { for (let i = 0; i < data.length; i += 128) await within(WRITE, quick ? c.writeValueWithoutResponse(data.slice(i, i + 128)) : c.writeValueWithResponse(data.slice(i, i + 128))) },
      }
    }
  throw new Error('Not a printer')
}

/** Shows the browser's list so the person can pick a printer. Must run from a tap. */
export async function choosePrinter(via: Exclude<Via, 'dialog'>): Promise<{ name: string; key: string } | null> {
  let link: Link
  await closePrinter()
  try {
    if (via === 'usb') link = await usbLink(await navigator.usb.requestDevice({ filters: [{ classCode: 7 }, { classCode: 255 }] }))
    else if (via === 'bluetooth') link = await serialLink(await navigator.serial.requestPort())
    else link = await bleLink(await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BLE }))
  } catch (e) {
    if ((e as DOMException).name === 'NotFoundError') return null // closed the list without choosing
    throw new PrintError('failed', e)
  }
  open = { via, link }
  return { name: link.name, key: link.key }
}

export async function closePrinter() {
  const old = open
  open = null
  if (old) await within(2000, old.link.close()).catch(() => {})
}

/** Reconnects to the printer chosen earlier, without asking again. */
async function reconnect(s: PrinterSettings): Promise<Link> {
  if (open && open.via === s.via) return open.link
  await closePrinter()
  const key = s.device?.key
  let link: Link | undefined
  if (s.via === 'usb') { const d = (await navigator.usb?.getDevices())?.find(x => usbKey(x) === key); if (d) link = await usbLink(d) }
  else if (s.via === 'bluetooth') { const p = (await navigator.serial?.getPorts())?.find(x => portKey(x) === key); if (p) link = await serialLink(p) }
  else if (bleDevice) link = await bleLink(bleDevice)
  if (!link) throw new PrintError('choose')
  open = { via: s.via, link }
  return link
}

let queue: Promise<unknown> = Promise.resolve()
/** One job at a time, so two receipts never mix on the paper. */
function send(s: PrinterSettings, data: Uint8Array<ArrayBuffer>): Promise<void> {
  const job = queue.then(async () => {
    try { await (await within(CONNECT, reconnect(s))).write(data) }
    catch (e) {
      await closePrinter() // the next try starts with a fresh connection
      throw e instanceof PrintError ? e : new PrintError('failed', e)
    }
  })
  queue = job.catch(() => {})
  return job
}

export async function printRows(rows: Row[], s: PrinterSettings, kick = false): Promise<void> {
  const dots = dotsFor(s.paper)
  if (s.via === 'dialog') return printDialog(await drawReceipt(rows, dots, 3), s.paper)
  const c = await drawReceipt(rows, dots)
  const img = c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
  return send(s, encodeReceipt(img, { cut: s.paper === 80, drawer: kick && s.drawer }) as Uint8Array<ArrayBuffer>)
}

export const kickDrawer = (s: PrinterSettings) => send(s, openDrawer() as Uint8Array<ArrayBuffer>)

/** The device's own print window. Works with any installed printer, and with print-service apps on Android. */
async function printDialog(c: HTMLCanvasElement, paper: 58 | 80): Promise<void> {
  document.getElementById('print')?.remove()
  const width = dotsFor(paper) / 8, height = Math.ceil((width * c.height) / c.width) + 4 // 8 dots = 1 mm
  const box = document.createElement('div'), css = document.createElement('style'), img = document.createElement('img')
  box.id = 'print'
  css.textContent = `@page { size: ${paper}mm ${height}mm; margin: 0 } #print img { width: ${width}mm }`
  const url = URL.createObjectURL(await toPng(c))
  img.src = url
  img.alt = ''
  box.append(css, img)
  document.body.append(box)
  await img.decode()
  // Left in place, hidden: Android draws the page after print() has already returned.
  let started = false
  const on = () => { started = true }
  // Phones may show the print screen as another app, so leaving this page counts as opening it.
  const signs = [[window, 'beforeprint'], [window, 'blur'], [document, 'visibilitychange']] as const
  signs.forEach(([on_, name]) => on_.addEventListener(name, on))
  window.print()
  for (let i = 0; i < 30 && !started; i++) await new Promise(r => setTimeout(r, 100))
  signs.forEach(([on_, name]) => on_.removeEventListener(name, on))
  if (!started) throw new PrintError('blocked')
}
