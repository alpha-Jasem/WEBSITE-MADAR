import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useReducedMotion } from 'framer-motion'
import './madar-login.css'

/** Types the headline lines one after another, erasing between them; shows the first line still when motion is reduced. */
function useTyped(lines: string[], reduce: boolean | null) {
  const [text, setText] = useState(reduce ? lines[0] : '')
  useEffect(() => {
    if (reduce) { setText(lines[0]); return }
    let li = 0, ci = 0, del = false, timer = 0
    const step = () => {
      const line = lines[li]
      if (!del) { ci++; setText(line.slice(0, ci)); if (ci === line.length) { del = true; timer = window.setTimeout(step, 1800); return } }
      else { ci--; setText(line.slice(0, ci)); if (ci === 0) { del = false; li = (li + 1) % lines.length } }
      timer = window.setTimeout(step, del ? 28 : 62)
    }
    step()
    return () => window.clearTimeout(timer)
  }, [reduce, lines])
  return text
}

/** The «شفق حيّ» auth screen: drifting logo colours behind glass, a typing headline with a live-call badge, and the form card as children. */
export function AuthScene({ lines, badge, children }: { lines: string[]; badge: string; children: ReactNode }) {
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const typed = useTyped(lines, reduce)
  return (
    <main className="ml" dir="rtl">
      <i className="ml-blob ml-b1" aria-hidden="true" /><i className="ml-blob ml-b2" aria-hidden="true" /><i className="ml-blob ml-b3" aria-hidden="true" /><i className="ml-grain" aria-hidden="true" />
      <div className="ml-split">
        <section className="ml-pitch">
          <button type="button" className="ml-home" onClick={() => navigate('/')}><img src="/logo-orbit.png" alt="" /><span dir="ltr">Madar software</span></button>
          <h1 aria-label={lines[0]}><span aria-hidden="true">{typed}</span><span className="ml-caret" aria-hidden="true" /></h1>
          <div className="ml-live" aria-hidden="true">
            <span className="ml-dot" />
            <span className="ml-bars">{[-0.2, -0.5, -0.1, -0.7, -0.35, -0.9, -0.15].map((d) => <i key={d} style={{ animationDelay: `${d}s` }} />)}</span>
            <span>{badge}</span>
          </div>
        </section>
        {children}
      </div>
    </main>
  )
}
