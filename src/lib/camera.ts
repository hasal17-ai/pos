const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39'] as const
export type Detect = (video: HTMLVideoElement) => Promise<string | undefined>

interface Detector { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> }
interface NativeCtor { new (o: { formats: readonly string[] }): Detector; getSupportedFormats(): Promise<string[]> }

/** Android Chrome reads barcodes by itself. Other browsers download a free reader (about 1 MB) once. */
export async function loadDetector(): Promise<Detect> {
  const Native = (globalThis as { BarcodeDetector?: NativeCtor }).BarcodeDetector
  let detector: Detector | undefined
  if (Native && (await Native.getSupportedFormats().catch(() => [] as string[])).includes('ean_13')) detector = new Native({ formats })
  if (!detector) {
    const [{ BarcodeDetector, prepareZXingModule }, { default: wasm }] = await Promise.all([
      import('barcode-detector/ponyfill'),
      import('zxing-wasm/reader/zxing_reader.wasm?url'),
    ])
    await prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasm : prefix + path) }, fireImmediately: true })
    detector = new BarcodeDetector({ formats: [...formats] })
  }
  const d = detector
  return async video => (await d.detect(video))[0]?.rawValue
}
