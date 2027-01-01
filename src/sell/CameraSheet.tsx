import { useEffect, useRef, useState } from 'react'
import { loadDetector } from '../lib/camera'
import { useLang } from '../lib/i18n'
import { Sheet } from '../ui/Sheet'

type State = 'starting' | 'on' | 'denied' | 'none' | 'fail'

/** Stays open so several items can be scanned in a row. */
export function CameraSheet({ onCode, onClose, note }: { onCode: (code: string) => void; onClose: () => void; note: string | null }) {
  const { t } = useLang()
  const video = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState<State>('starting')
  const [attempt, setAttempt] = useState(0)
  const cb = useRef(onCode)
  cb.current = onCode

  useEffect(() => {
    let stop = false, stream: MediaStream | undefined, timer = 0
    setState('starting')
    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setState('none')
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } })
      } catch (e) {
        const name = (e as DOMException).name
        if (!stop) setState(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'none')
        return
      }
      const v = video.current
      if (stop || !v) return stream.getTracks().forEach(s => s.stop())
      v.srcObject = stream
      try {
        const [detect] = await Promise.all([loadDetector(), v.play()])
        if (stop) return
        setState('on')
        let seen = '', seenAt = 0
        const look = async () => {
          if (stop) return
          const code = await detect(v).catch(() => undefined)
          const now = performance.now()
          if (code && !stop) {
            // The same barcode must leave the picture for a moment before it counts again.
            if (code !== seen || now - seenAt > 1500) cb.current(code)
            seen = code
            seenAt = now
          }
          if (!stop) timer = window.setTimeout(look, 140)
        }
        void look()
      } catch {
        if (!stop) setState('fail')
      }
    })()
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach(s => s.stop()) }
  }, [attempt])

  const problem = { denied: ['camDenied', 'camDeniedHint'], none: ['camNone', 'camNoneHint'], fail: ['camFail', 'camFailHint'] } as const
  const bad = state === 'denied' || state === 'none' || state === 'fail' ? problem[state] : null
  return (
    <Sheet title={t('camera')} onClose={onClose}>
      {bad ? (
        <div className="py-6">
          <h3 className="text-price">{t(bad[0])}</h3>
          <p className="text-ink-soft mt-1 mb-4">{t(bad[1])}</p>
          <button className="btn" onClick={() => setAttempt(a => a + 1)}>{t('retry')}</button>
        </div>
      ) : (
        <>
          <div className="relative rounded-control overflow-hidden" style={{ background: '#1f1a14' }}>
            <video ref={video} muted playsInline className="block w-full object-cover" style={{ aspectRatio: '4 / 3', maxHeight: '52vh' }} />
            <div className="absolute inset-x-8 top-1/2 h-24 -mt-12 border-2 rounded-control" style={{ borderColor: '#fffbf3' }} />
          </div>
          <p className="mt-3 min-h-tap flex items-center font-semibold" role="status">{state === 'starting' ? t('camStarting') : note ?? t('camPoint')}</p>
        </>
      )}
      <button className="btn btn-main w-full mt-1" onClick={onClose}>{t('done')}</button>
    </Sheet>
  )
}
