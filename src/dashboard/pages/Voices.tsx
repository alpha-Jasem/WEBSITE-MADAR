import { useEffect, useRef, useState } from 'react'
import { Loader2, Pause, Play } from 'lucide-react'
import { NightPage } from './shared/night'
import { WorkspaceAvatar } from '@/dashboard/components/WorkspaceAvatar'
import { useToast } from '@/dashboard/components/uiExtras'

// الأصوات: the voices an agent can speak with, each with a short sample to listen to before choosing.
// Samples are made once on the server and stored, so listening is free. Keep the ids in step with supabase/functions/voice-sample.

interface Voice { id: string; name: string; en: string; gender: 'female' | 'male'; note: string }
const VOICES: Voice[] = [
  { id: '01a1f524-aee2-7e2e-9a31-046fa34cc625', name: 'سارة', en: 'Sara', gender: 'female', note: 'صوت نسائي سعودي، دافئ وواضح' },
  { id: '01a1f523-277b-747f-804c-13f7f68f5735', name: 'محمد', en: 'Mohammed', gender: 'male', note: 'صوت رجالي سعودي، ثابت وودود' },
  { id: '01a20121-e23f-7482-9418-3376514241d2', name: 'نورة', en: 'Norah', gender: 'female', note: 'صوت نسائي سعودي، هادئ ومهني' },
  { id: '01a1f524-16b2-7f18-9250-03de3b78bc30', name: 'فهد', en: 'Fahad', gender: 'male', note: 'صوت رجالي سعودي، رسمي وقريب' },
]

// On the live site the samples come through our own address; on a developer machine straight from the API.
const sampleUrl = (id: string) => `${import.meta.env.DEV ? `${import.meta.env.VITE_SUPABASE_URL}/functions/v1` : '/api'}/voice-sample?voice=${id}`

const CSS = `
.vc { display: grid; gap: 16px; max-width: 1100px; margin: 0 auto; width: 100%; }
.vc-head { border: 1px solid var(--line); border-radius: 18px; background: var(--panel); padding: 20px 22px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; }
.vc-head h1 { margin: 0; font-size: 26px; font-weight: 800; color: var(--ink); } .vc-head p { margin: 4px 0 0; color: var(--muted); font-size: 13.5px; }
.vc-count { min-width: 28px; height: 28px; border-radius: 99px; border: 1px solid var(--line); display: grid; place-items: center; font-size: 12.5px; color: var(--muted); padding: 0 8px; }
.vc-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 14px; }
.vc-card { border: 1px solid var(--line); border-radius: 16px; background: var(--panel); padding: 16px; display: grid; gap: 14px; transition: border-color 150ms; }
.vc-card.on { border-color: var(--border-focus); }
.vc-top { display: flex; gap: 14px; align-items: center; }
.vc-info { min-width: 0; display: grid; gap: 4px; } .vc-info h2 { margin: 0; font-size: 17px; font-weight: 800; color: var(--ink); } .vc-info small { color: var(--muted); font-size: 12.5px; line-height: 1.6; }
.vc-tags { display: flex; gap: 6px; flex-wrap: wrap; } .vc-tag { font-size: 11.5px; padding: 2px 10px; border-radius: 99px; border: 1px solid var(--line); color: var(--ink); background: var(--panel-2); }
.vc-play { height: 40px; border-radius: 11px; border: 1px solid var(--line-2); background: var(--panel-2); color: var(--ink); font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; display: inline-flex; gap: 8px; align-items: center; justify-content: center; }
.vc-play:hover { background: var(--hover-bg); } .vc-play.on { background: var(--ink); color: var(--panel); border-color: var(--ink); }
.vc-play:focus-visible { outline: 2px solid var(--border-focus); outline-offset: 2px; }
.vc-bars { display: inline-flex; gap: 2px; align-items: center; height: 14px; } .vc-bars i { width: 2px; border-radius: 2px; background: currentColor; animation: vc-eq 0.9s ease-in-out infinite; } .vc-bars i:nth-child(2) { animation-delay: -.3s; } .vc-bars i:nth-child(3) { animation-delay: -.6s; }
@keyframes vc-eq { 0%, 100% { height: 3px; } 50% { height: 13px; } }
@media (prefers-reduced-motion: reduce) { .vc-bars i { animation: none; height: 10px; } }
`

export function DashboardV2Voices() {
  const pushToast = useToast()
  const [playing, setPlaying] = useState<string | null>(null)
  const [loading, setLoading] = useState<string | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)
  const urls = useRef<Record<string, string>>({})

  const stop = () => { audio.current?.pause(); audio.current = null; setPlaying(null) }
  useEffect(() => stop, [])

  async function toggle(v: Voice) {
    if (playing === v.id) { stop(); return }
    stop()
    setLoading(v.id)
    try {
      // Fetched once per voice and kept as a blob, so replays are instant.
      if (!urls.current[v.id]) {
        const res = await fetch(sampleUrl(v.id))
        if (!res.ok) throw new Error(String(res.status))
        urls.current[v.id] = URL.createObjectURL(await res.blob())
      }
      const a = new Audio(urls.current[v.id])
      audio.current = a
      a.onended = () => { if (audio.current === a) { audio.current = null; setPlaying(null) } }
      await a.play()
      setPlaying(v.id)
    } catch {
      pushToast({ kind: 'danger', title: 'ما قدرنا نشغّل العينة', description: 'حاول مرة ثانية بعد قليل.' })
    } finally {
      setLoading(null)
    }
  }

  return (
    <NightPage>
      <style>{CSS}</style>
      <div className="vc">
        <section className="vc-head">
          <div><h1>الأصوات</h1><p>اسمع كل صوت قبل ما تختاره لوكيلك. اضغط «تجربة» لتشغيل عينة قصيرة.</p></div>
          <span className="vc-count" aria-label={`${VOICES.length} أصوات`}>{VOICES.length}</span>
        </section>
        <div className="vc-grid">
          {VOICES.map((v) => {
            const on = playing === v.id
            return (
              <article key={v.id} className={`vc-card${on ? ' on' : ''}`} aria-label={`صوت ${v.name}`}>
                <div className="vc-top">
                  <WorkspaceAvatar name={v.en} size={64} />
                  <div className="vc-info">
                    <h2>{v.name}</h2>
                    <div className="vc-tags"><span className="vc-tag">{v.gender === 'female' ? 'نسائي' : 'رجالي'}</span><span className="vc-tag">سعودي</span></div>
                    <small>{v.note}</small>
                  </div>
                </div>
                <button type="button" className={`vc-play${on ? ' on' : ''}`} onClick={() => void toggle(v)} disabled={loading !== null && loading !== v.id}>
                  {loading === v.id ? <><Loader2 size={15} className="animate-spin" /> جاري التحميل…</>
                    : on ? <><Pause size={15} /> إيقاف <span className="vc-bars" aria-hidden="true"><i /><i /><i /></span></>
                    : <><Play size={15} /> تجربة</>}
                </button>
              </article>
            )
          })}
        </div>
      </div>
    </NightPage>
  )
}
