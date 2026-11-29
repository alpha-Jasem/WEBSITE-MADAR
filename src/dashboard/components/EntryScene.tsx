import { useEffect, useRef, useState } from 'react'

// «صحوة الصوت»: the full-screen moment a new owner sees between signing in and the first setup. A silent line wakes into
// a voice waveform in the logo's colours, the welcome types itself, then the whole scene lifts away like a curtain onto onboarding.

const MIN_MS = 3600
const EXIT_MS = 800
const MSG = 'أهلًا بك في مدار'
const COLS = [[63, 184, 255], [31, 46, 255], [142, 66, 249], [214, 220, 255]]

const CSS = `
.es { position: fixed; inset: 0; z-index: 9999; overflow: hidden; background: #040409; color: #F2F3FA; display: grid; place-items: center; font-family: 'Readex Pro', 'Segoe UI', Tahoma, sans-serif;
  transition: transform ${EXIT_MS}ms cubic-bezier(.6,0,.2,1), opacity ${EXIT_MS}ms ease; }
.es.out { transform: translateY(-100%); opacity: .2; pointer-events: none; }
.es canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.es-cap { position: relative; z-index: 2; display: grid; justify-items: center; gap: 16px; text-align: center; padding: 24px; margin-top: 34vh; }
.es-cap h1 { margin: 0; font-size: clamp(28px, 5vw, 52px); font-weight: 700; line-height: 1.25; min-height: 1.3em; }
.es-caret { display: inline-block; width: 3px; height: .85em; background: #fff; margin-inline-start: 4px; vertical-align: -.08em; animation: es-blink 1s steps(1) infinite; }
@keyframes es-blink { 50% { opacity: 0; } }
.es-cap p { margin: 0; color: #A4A8C2; font-size: 15px; opacity: 0; animation: es-p .8s ease 2.6s forwards; }
@keyframes es-p { to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .es, .es * { animation-duration: .01s !important; animation-delay: 0s !important; transition-duration: .01s !important; } }
`

/** `ready` says the next screen can be shown; the scene plays at least MIN_MS, then lifts away and calls `onDone`. */
export function EntryScene({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const [out, setOut] = useState(false)
  const [typed, setTyped] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const start = useRef(performance.now())
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  // The welcome line types itself after the wave has woken.
  useEffect(() => {
    if (reduce) { setTyped(MSG); return }
    const timers = Array.from({ length: MSG.length }, (_, i) => window.setTimeout(() => setTyped(MSG.slice(0, i + 1)), 1100 + (i + 1) * 70))
    return () => timers.forEach(window.clearTimeout)
  }, [reduce])

  // The waveform: one flat line that grows into nine coloured waves, then calms down.
  useEffect(() => {
    const c = canvas.current
    const x = c?.getContext('2d')
    if (!c || !x) return
    const d = Math.min(2, window.devicePixelRatio || 1)
    const fit = () => { c.width = Math.max(1, window.innerWidth * d); c.height = Math.max(1, window.innerHeight * d) }
    fit(); window.addEventListener('resize', fit)
    let raf = 0
    const t0 = performance.now()
    const frame = (now: number) => {
      const t = (now - t0) / 1000, w = c.width, h = c.height, y0 = h * 0.42
      x.clearRect(0, 0, w, h)
      const wake = reduce ? 0.6 : Math.min(1, Math.max(0, (t - 0.4) / 1.2))
      const calm = Math.max(0.35, 1 - Math.max(0, t - 2.4) * 0.4)
      const lines = wake < 0.02 ? 1 : 9
      for (let n = 0; n < lines; n++) {
        const col = COLS[n % 4]
        x.beginPath()
        for (let X = 0; X <= w; X += 4 * d) {
          const u = X / w, env = Math.pow(Math.sin(Math.PI * u), 1.6)
          const amp = h * 0.16 * wake * calm * (1 - n * 0.07)
          const Y = y0 + Math.sin(u * (10 + n) + t * (3 + n * 0.4) + n) * amp * env * Math.sin(t * 2.2 + n * 0.7) + Math.sin(u * 31 - t * 5) * amp * 0.18 * env
          if (X === 0) x.moveTo(X, Y); else x.lineTo(X, Y)
        }
        x.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${wake < 0.02 ? 0.6 : 0.22 + 0.06 * (n % 3)})`
        x.lineWidth = (wake < 0.02 ? 1.2 : 1.6) * d
        x.shadowColor = `rgba(${col[0]},${col[1]},${col[2]},.6)`
        x.shadowBlur = 8 * d
        x.stroke()
      }
      x.shadowBlur = 0
      if (!reduce) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', fit) }
  }, [reduce])

  useEffect(() => {
    if (!ready) return
    const wait = Math.max(0, (reduce ? 600 : MIN_MS) - (performance.now() - start.current))
    const t1 = window.setTimeout(() => setOut(true), wait)
    const t2 = window.setTimeout(onDone, wait + (reduce ? 20 : EXIT_MS))
    return () => { window.clearTimeout(t1); window.clearTimeout(t2) }
  }, [ready, onDone, reduce])

  return (
    <div className={`es${out ? ' out' : ''}`} dir="rtl" role="status" aria-label="جاري تجهيز مساحتك">
      <style>{CSS}</style>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="es-cap">
        <h1 aria-label={MSG}><span aria-hidden="true">{typed}</span><span className="es-caret" aria-hidden="true" /></h1>
        <p>وكيلك جاهز يسمعك ويرد عنك.</p>
      </div>
    </div>
  )
}
