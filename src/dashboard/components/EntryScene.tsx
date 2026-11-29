import { useEffect, useRef, useState } from 'react'

// «الدخول لعالم مدار»: the full-screen moment a new owner sees between signing in and the first setup. Aurora colours drift,
// the logo orb blooms with rings, a line of welcome fades up, then the whole scene zooms away into the onboarding page.

const MIN_MS = 2800
const EXIT_MS = 700

const CSS = `
.es { position: fixed; inset: 0; z-index: 9999; overflow: hidden; background: #05050B; color: #F2F3FA; display: grid; place-items: center; font-family: 'Readex Pro', 'Segoe UI', Tahoma, sans-serif;
  animation: es-in .5s ease .3s both; transition: opacity ${EXIT_MS}ms ease, transform ${EXIT_MS}ms cubic-bezier(.5,0,.2,1), filter ${EXIT_MS}ms ease; }
.es.out { opacity: 0; transform: scale(1.35); filter: blur(10px); pointer-events: none; }
@keyframes es-in { from { opacity: 0; } to { opacity: 1; } }
.es-b { position: absolute; border-radius: 50%; filter: blur(80px); mix-blend-mode: screen; opacity: .7; }
.es-b1 { width: 60vmax; height: 60vmax; background: #1F2EFF; top: -25vmax; right: -15vmax; animation: es-d1 9s ease-in-out infinite; }
.es-b2 { width: 50vmax; height: 50vmax; background: #8E42F9; bottom: -25vmax; left: -15vmax; animation: es-d2 11s ease-in-out infinite; }
.es-b3 { width: 34vmax; height: 34vmax; background: #3FB8FF; top: 35%; left: 35%; opacity: .45; animation: es-d3 8s ease-in-out infinite; }
@keyframes es-d1 { 50% { transform: translate(-12vmax, 10vmax) scale(1.2); } }
@keyframes es-d2 { 50% { transform: translate(14vmax, -10vmax) scale(.9); } }
@keyframes es-d3 { 50% { transform: translate(-8vmax, -8vmax) scale(1.3); } }
.es-core { position: relative; z-index: 2; display: grid; justify-items: center; gap: 22px; text-align: center; padding: 24px; }
.es-orb { position: relative; width: 120px; height: 120px; display: grid; place-items: center; animation: es-bloom 1.4s cubic-bezier(.2,.9,.2,1) .4s both; }
.es-orb img { width: 100%; height: 100%; object-fit: contain; position: relative; z-index: 2; filter: drop-shadow(0 0 28px rgba(79, 110, 255, .8)); animation: es-spin 18s linear infinite; }
.es-ring { position: absolute; inset: 0; border-radius: 50%; border: 1.5px solid rgba(143, 166, 255, .55); animation: es-ring 2.4s ease-out infinite; }
.es-ring:nth-child(2) { animation-delay: .8s; } .es-ring:nth-child(3) { animation-delay: 1.6s; }
@keyframes es-bloom { from { opacity: 0; transform: scale(.2) rotate(-90deg); filter: blur(12px); } to { opacity: 1; transform: none; filter: none; } }
@keyframes es-spin { to { transform: rotate(360deg); } }
@keyframes es-ring { from { transform: scale(1); opacity: .8; } to { transform: scale(3.4); opacity: 0; } }
.es-t { margin: 0; font-size: clamp(32px, 6vw, 58px); font-weight: 700; line-height: 1.25; display: flex; gap: .28em; flex-wrap: wrap; justify-content: center; }
.es-t span { display: inline-block; animation: es-word .9s cubic-bezier(.2,.9,.2,1) both; }
.es-t span:nth-child(1) { animation-delay: 1.1s; } .es-t span:nth-child(2) { animation-delay: 1.3s; } .es-t span:nth-child(3) { animation-delay: 1.5s; background: linear-gradient(90deg, #3FB8FF, #8E42F9); -webkit-background-clip: text; background-clip: text; color: transparent; }
@keyframes es-word { from { opacity: 0; transform: translateY(28px); filter: blur(8px); } to { opacity: 1; transform: none; filter: none; } }
.es-s { margin: 0; color: #A4A8C2; font-size: 15px; animation: es-word .9s ease 1.9s both; }
@media (prefers-reduced-motion: reduce) { .es, .es * { animation-duration: .01s !important; animation-delay: 0s !important; transition-duration: .01s !important; } }
`

/** `ready` says the next screen can be shown; the scene plays at least MIN_MS, then zooms away and calls `onDone`. */
export function EntryScene({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const [out, setOut] = useState(false)
  const start = useRef(performance.now())
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  useEffect(() => {
    if (!ready) return
    const wait = Math.max(0, (reduce ? 500 : MIN_MS) - (performance.now() - start.current))
    const t1 = window.setTimeout(() => setOut(true), wait)
    const t2 = window.setTimeout(onDone, wait + (reduce ? 20 : EXIT_MS))
    return () => { window.clearTimeout(t1); window.clearTimeout(t2) }
  }, [ready, onDone, reduce])
  return (
    <div className={`es${out ? ' out' : ''}`} dir="rtl" role="status" aria-label="جاري تجهيز مساحتك">
      <style>{CSS}</style>
      <i className="es-b es-b1" /><i className="es-b es-b2" /><i className="es-b es-b3" />
      <div className="es-core">
        <div className="es-orb"><i className="es-ring" /><i className="es-ring" /><i className="es-ring" /><img src="/logo-orbit.png" alt="" /></div>
        <h1 className="es-t"><span>أهلًا</span><span>بك</span><span>في مدار</span></h1>
        <p className="es-s">نجهّز لك عالمك الخاص</p>
      </div>
    </div>
  )
}
