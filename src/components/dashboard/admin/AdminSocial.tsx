import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { dateShort } from '../../../lib/format'
import { useRealtimeRefetch } from '../../../lib/realtime'

type Platform = 'x' | 'instagram' | 'linkedin' | 'tiktok' | 'snapchat'
type Status = 'draft' | 'needs_image' | 'ready' | 'scheduled' | 'published'

interface Post {
  id: string; platform: Platform; format: string; pillar: string; title: string; body: string; hashtags: string[]; cta: string
  image_needed: boolean; image_brief: string; image_url: string | null; needs_real_data: string
  scheduled_at: string | null; status: Status; published_url: string | null; published_at: string | null; created_at: string
}

const PLATFORMS: Record<Platform, string> = { x: 'X (تويتر)', instagram: 'إنستغرام', linkedin: 'لينكدإن', tiktok: 'تيك توك', snapchat: 'سناب شات' }
const STATUS: Record<Status, { label: string; cls: string }> = {
  draft: { label: 'مسودة', cls: 'mc-n' }, needs_image: { label: 'ينتظر صورة', cls: 'mc-a' }, ready: { label: 'جاهز للنشر', cls: 'mc-b' },
  scheduled: { label: 'مجدول', cls: 'mc-b' }, published: { label: 'منشور', cls: 'mc-g' },
}
const PILLARS: Record<string, string> = {
  educate: 'توعوي', pain: 'ألم العميل', demo: 'عرض المنتج', myth: 'تفنيد فكرة', behind: 'خلف الكواليس',
  engage: 'تفاعلي', offer: 'عرض مباشر', proof: 'إثبات / شهادة', trend: 'مناسبة وموسم',
}
const TABS = [['all', 'الكل'], ['images', 'صور مطلوبة'], ['ready', 'جاهز'], ['published', 'منشور']] as const

const fullText = (p: Post) => [p.body, p.cta && !p.body.includes(p.cta) ? p.cta : '', p.hashtags.length ? p.hashtags.map(h => `#${h}`).join(' ') : ''].filter(Boolean).join('\n\n')
const toLocalInput = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16) }

export const AdminSocial = () => {
  const [rows, setRows] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('all')
  const [platformFilter, setPlatformFilter] = useState<'all' | Platform>('all')
  const [gen, setGen] = useState(false)
  const [genBusy, setGenBusy] = useState(false)
  const [genPlatforms, setGenPlatforms] = useState<Platform[]>(['x', 'instagram', 'linkedin'])
  const [genPer, setGenPer] = useState(3)
  const [genPillars, setGenPillars] = useState<string[]>([])
  const [genSector, setGenSector] = useState('')
  const [genFocus, setGenFocus] = useState('')
  const [editing, setEditing] = useState<Post | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('social_posts').select('*').order('created_at', { ascending: false }).limit(400)
    setError(e ? 'تعذّر تحميل المنشورات.' : null)
    setRows((data ?? []) as Post[])
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])
  useRealtimeRefetch('admin_social', [{ table: 'social_posts' }], load, true)

  const imagesWaiting = useMemo(() => rows.filter(p => p.image_needed && !p.image_url && p.status !== 'published'), [rows])
  const dataWaiting = useMemo(() => rows.filter(p => p.needs_real_data && p.status !== 'published'), [rows])

  const shown = useMemo(() => rows.filter(p => {
    if (platformFilter !== 'all' && p.platform !== platformFilter) return false
    if (tab === 'images') return p.image_needed && !p.image_url && p.status !== 'published'
    if (tab === 'ready') return p.status === 'ready' || p.status === 'scheduled'
    if (tab === 'published') return p.status === 'published'
    return true
  }), [rows, tab, platformFilter])

  const generate = async () => {
    if (genPlatforms.length === 0) return
    setGenBusy(true); setError(null)
    const { data, error: e } = await supabase.functions.invoke('social-generate', {
      body: { platforms: genPlatforms, per_platform: genPer, pillars: genPillars, sector: genSector.trim(), focus: genFocus.trim() },
    })
    setGenBusy(false)
    if (e || data?.error) {
      const code = data?.error
      setError(code === 'no_model_key' ? 'مفتاح OPENAI_API_KEY غير مضبوط في Supabase، فلا يمكن التوليد بعد.' : code === 'model_error' ? `رفض النموذج الطلب: ${data?.detail ?? ''}` : 'تعذّر توليد المنشورات. حاول مرة أخرى.')
      return
    }
    setGen(false)
    setTab('all')
    load()
  }

  const patch = async (id: string, fields: Partial<Post>) => {
    const { error: e } = await supabase.from('social_posts').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', id)
    if (e) setError('تعذّر حفظ التغيير.')
    load()
  }
  const remove = async (p: Post) => {
    if (!window.confirm(`حذف المنشور «${p.title || PLATFORMS[p.platform]}»؟ لا يمكن التراجع.`)) return
    const { error: e } = await supabase.from('social_posts').delete().eq('id', p.id)
    if (e) setError('تعذّر الحذف.')
    load()
  }
  const copy = async (p: Post) => {
    try { await navigator.clipboard.writeText(fullText(p)); setCopied(p.id); setTimeout(() => setCopied(c => (c === p.id ? null : c)), 1800) }
    catch { setError('تعذّر النسخ. انسخ النص يدويًا من نافذة التعديل.') }
  }
  const markPublished = async (p: Post) => {
    const url = window.prompt('رابط المنشور بعد النشر (اختياري):', p.published_url ?? '')
    if (url === null) return
    await patch(p.id, { status: 'published', published_at: new Date().toISOString(), published_url: url.trim() || null })
  }
  const saveEdit = async () => {
    if (!editing) return
    const e = editing
    const status: Status = e.status === 'published' ? 'published' : e.image_needed && !e.image_url && e.status !== 'ready' && e.status !== 'scheduled' ? 'needs_image' : e.status
    await patch(e.id, { title: e.title, body: e.body, cta: e.cta, hashtags: e.hashtags, image_needed: e.image_needed, image_brief: e.image_brief, image_url: e.image_url?.trim() || null, scheduled_at: e.scheduled_at, status })
    setEditing(null)
  }

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v])

  return (
    <div>
      {error && <div className="mc-banner">{error}</div>}

      {(imagesWaiting.length > 0 || dataWaiting.length > 0) && (
        <article className="mc-card" style={{ marginBottom: 14 }}>
          <div className="mc-ph"><h3>مطلوب منك</h3></div>
          <div style={{ padding: '0 20px 16px', display: 'grid', gap: 8, fontSize: 13.5 }}>
            {imagesWaiting.length > 0 && <div>🖼️ <b>{imagesWaiting.length}</b> منشور ينتظر صورة أو فيديو. افتح تبويب «صور مطلوبة» لتجد الوصف الدقيق لكل واحدة.</div>}
            {dataWaiting.length > 0 && <div>📊 <b>{dataWaiting.length}</b> منشور يحتاج رقمًا أو شهادة حقيقية منك قبل النشر (لا نؤلّف أرقامًا ولا آراء عملاء).</div>}
          </div>
        </article>
      )}

      <article className="mc-card">
        <div className="mc-ph">
          <h3>استوديو السوشيال</h3>
          <button className="mc-btn2 p" onClick={() => setGen(true)}>توليد دفعة منشورات</button>
        </div>
        <div className="mc-delta" style={{ padding: '0 20px 10px' }}>المنشورات تُكتب هنا كمسودات متنوعة (محاور وصيغ مختلفة لكل منصة). انسخ المنشور وانشره على المنصة، ثم علّمه «منشور». النشر التلقائي يحتاج ربط حسابات المنصات.</div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', padding: '0 20px 12px', alignItems: 'center' }}>
          <div className="mc-tabs">
            {TABS.map(([id, label]) => <button key={id} className={tab === id ? 'mc-on' : ''} onClick={() => setTab(id)}>{label}{id === 'images' && imagesWaiting.length ? ` (${imagesWaiting.length})` : ''}</button>)}
          </div>
          <select value={platformFilter} onChange={e => setPlatformFilter(e.target.value as 'all' | Platform)} aria-label="المنصة" style={{ minHeight: 34 }}>
            <option value="all">كل المنصات</option>
            {Object.entries(PLATFORMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>

        {loading && <div className="mc-flat">جاري التحميل…</div>}
        {!loading && shown.length === 0 && <div className="mc-flat">{rows.length === 0 ? 'لا توجد منشورات بعد. اضغط «توليد دفعة منشورات» للبدء.' : 'لا توجد منشورات في هذا التبويب.'}</div>}

        <div style={{ display: 'grid', gap: 12, padding: '0 20px 20px', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))' }}>
          {shown.map(p => (
            <div key={p.id} className="mc-card" style={{ padding: 14, display: 'grid', gap: 8, alignContent: 'start', minWidth: 0 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="mc-st mc-b">{PLATFORMS[p.platform]}</span>
                <span className="mc-st mc-n">{PILLARS[p.pillar] ?? p.pillar}</span>
                <span className="mc-st mc-n">{p.format}</span>
                <span className={`mc-st ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span>
              </div>
              {p.title && <b>{p.title}</b>}
              <div style={{ whiteSpace: 'pre-wrap', fontSize: 13.5, lineHeight: 1.7, maxHeight: 220, overflow: 'auto', overflowWrap: 'anywhere' }}>{p.body}</div>
              {p.hashtags.length > 0 && <div style={{ color: 'var(--ink-3)', fontSize: 12.5, overflowWrap: 'anywhere' }}>{p.hashtags.map(h => `#${h}`).join(' ')}</div>}
              {p.cta && <div style={{ fontSize: 12.5 }}>الدعوة للتصرف: <b>{p.cta}</b></div>}
              {p.image_needed && !p.image_url && (
                <div className="mc-banner" style={{ margin: 0 }}>🖼️ <b>المطلوب تصويره/تصميمه:</b> {p.image_brief}</div>
              )}
              {p.image_url && <a href={p.image_url} target="_blank" rel="noreferrer" style={{ fontSize: 12.5 }}>عرض الصورة المرفقة</a>}
              {p.needs_real_data && p.status !== 'published' && <div className="mc-banner" style={{ margin: 0 }}>📊 يحتاج منك: {p.needs_real_data}</div>}
              <div style={{ color: 'var(--ink-3)', fontSize: 12 }}>
                {p.scheduled_at ? `موعد النشر: ${dateShort(p.scheduled_at)}` : `أُنشئ ${dateShort(p.created_at)}`}
                {p.published_url && <> · <a href={p.published_url} target="_blank" rel="noreferrer">الرابط</a></>}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button className="mc-btn2 p" onClick={() => copy(p)}>{copied === p.id ? 'تم النسخ ✓' : 'نسخ'}</button>
                <button className="mc-btn2" onClick={() => setEditing(p)}>تعديل</button>
                {p.status !== 'published' && p.status !== 'ready' && !(p.image_needed && !p.image_url) && <button className="mc-btn2" onClick={() => patch(p.id, { status: 'ready' })}>جاهز</button>}
                {p.status !== 'published' && <button className="mc-btn2" onClick={() => markPublished(p)}>تم النشر</button>}
                <button className="mc-btn2" onClick={() => remove(p)}>حذف</button>
              </div>
            </div>
          ))}
        </div>
      </article>

      {gen && (
        <div className="mc-modal-bg" onClick={() => !genBusy && setGen(false)}>
          <div className="mc-modal" onClick={e => e.stopPropagation()}>
            <h3>توليد دفعة منشورات</h3>
            <div className="mc-field">المنصات
              <div className="mc-chips">{(Object.keys(PLATFORMS) as Platform[]).map(k => <button key={k} type="button" className={`mc-chipbtn${genPlatforms.includes(k) ? ' mc-on' : ''}`} onClick={() => setGenPlatforms(toggle(genPlatforms, k))}>{PLATFORMS[k]}</button>)}</div>
            </div>
            <label className="mc-field">عدد المنشورات لكل منصة (1–7)<input type="number" min={1} max={7} value={genPer} onChange={e => setGenPer(Math.min(7, Math.max(1, Number(e.target.value) || 1)))} /></label>
            <div className="mc-field">المحاور (اتركها فارغة لتنويع كامل)
              <div className="mc-chips">{Object.entries(PILLARS).map(([k, v]) => <button key={k} type="button" className={`mc-chipbtn${genPillars.includes(k) ? ' mc-on' : ''}`} onClick={() => setGenPillars(toggle(genPillars, k))}>{v}</button>)}</div>
            </div>
            <label className="mc-field">قطاع محدد (اختياري)<input placeholder="مثال: عيادات الأسنان" value={genSector} onChange={e => setGenSector(e.target.value)} /></label>
            <label className="mc-field">توجيه لهذه الدفعة (اختياري)<input placeholder="مثال: ركّز على العرض الجديد وموسم الصيف" value={genFocus} onChange={e => setGenFocus(e.target.value)} /></label>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="mc-btn2" disabled={genBusy} onClick={() => setGen(false)}>إلغاء</button>
              <button className="mc-btn2 p" disabled={genBusy || genPlatforms.length === 0} onClick={generate}>{genBusy ? 'جاري الكتابة…' : `ولّد ${genPer * genPlatforms.length} منشور`}</button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <div className="mc-modal-bg" onClick={() => setEditing(null)}>
          <div className="mc-modal" onClick={e => e.stopPropagation()}>
            <h3>تعديل المنشور · {PLATFORMS[editing.platform]}</h3>
            <label className="mc-field">العنوان الداخلي<input value={editing.title} onChange={e => setEditing({ ...editing, title: e.target.value })} /></label>
            <label className="mc-field">النص<textarea rows={9} value={editing.body} onChange={e => setEditing({ ...editing, body: e.target.value })} /></label>
            <label className="mc-field">الدعوة للتصرف<input value={editing.cta} onChange={e => setEditing({ ...editing, cta: e.target.value })} /></label>
            <label className="mc-field">الهاشتاقات (مفصولة بمسافة)<input value={editing.hashtags.join(' ')} onChange={e => setEditing({ ...editing, hashtags: e.target.value.split(/\s+/).map(h => h.replace(/^#/, '')).filter(Boolean) })} /></label>
            <label className="mc-field" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={editing.image_needed} onChange={e => setEditing({ ...editing, image_needed: e.target.checked })} />يحتاج صورة أو فيديو</label>
            {editing.image_needed && <>
              <label className="mc-field">وصف المطلوب تصويره/تصميمه<textarea rows={3} value={editing.image_brief} onChange={e => setEditing({ ...editing, image_brief: e.target.value })} /></label>
              <label className="mc-field">رابط الصورة بعد تجهيزها<input dir="ltr" placeholder="https://…" value={editing.image_url ?? ''} onChange={e => setEditing({ ...editing, image_url: e.target.value })} /></label>
            </>}
            <label className="mc-field">موعد النشر<input type="datetime-local" value={toLocalInput(editing.scheduled_at)} onChange={e => setEditing({ ...editing, scheduled_at: e.target.value ? new Date(e.target.value).toISOString() : null, status: e.target.value && editing.status !== 'published' ? 'scheduled' : editing.status })} /></label>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="mc-btn2" onClick={() => setEditing(null)}>إلغاء</button>
              <button className="mc-btn2 p" onClick={saveEdit}>حفظ</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
