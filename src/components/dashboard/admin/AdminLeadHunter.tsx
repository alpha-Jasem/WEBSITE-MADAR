import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { nf } from '../../../lib/format'

type Tab = 'real_estate' | 'health' | 'ai_interest'
type City = 'all' | 'Jeddah' | 'Riyadh'

interface Lead {
  id: string
  segment: 'sector' | 'ai_interest'
  sector: 'real_estate' | 'health' | 'other'
  city: string
  company_name: string
  website: string
  category: string
  company_phone: string | null
  contact_name: string | null
  contact_title: string | null
  contact_email: string | null
  contact_phone: string | null
  contact_linkedin: string | null
  is_decision_maker: boolean
  phone_type: 'management' | 'reception' | 'unknown'
  priority: 'high' | 'low'
  ai_signal: string | null
  ad_url: string | null
  status: string
  unsubscribed: boolean
  last_emailed_at: string | null
  created_at: string
}
interface Run { id: string; segment: string; sector: string | null; city: string; status: string; processed: number; total: number; added: number; high: number; competitors: number; error: string | null; phase?: string }
interface Status { keys: Record<string, boolean>; model: string; default_keywords: string[] }

const TABS: { key: Tab; label: string }[] = [
  { key: 'real_estate', label: 'قطاع العقار' },
  { key: 'health', label: 'قطاع الصحة والتجميل' },
  { key: 'ai_interest', label: 'مهتمين بـ AI Agent (من الإعلانات)' },
]
const CITY_AR: Record<string, string> = { Jeddah: 'جدة', Riyadh: 'الرياض' }
const KEY_LABELS: Record<string, string> = {
  apify: 'Apify (خرائط قوقل + مكتبة الإعلانات)', apollo: 'Apollo (أصحاب القرار)', hunter: 'Hunter (إيميلات بديلة)',
  anthropic: 'Claude Opus 5.5', email: 'إرسال الإيميل (Resend)', phone_reveal: 'كشف جوال صاحب القرار',
}
const ERRORS: Record<string, string> = {
  missing_apify_token: 'مفتاح Apify غير مضاف في أسرار Supabase.',
  missing_email_config: 'أضف RESEND_API_KEY و LEAD_HUNTER_FROM_EMAIL في أسرار Supabase.',
  missing_anthropic_key: 'أضف ANTHROPIC_API_KEY في أسرار Supabase.',
}

async function call<T = any>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('lead-hunter', { body })
  if (error || !data?.ok) {
    const code = data?.details || data?.error || error?.message || 'failed'
    throw new Error(ERRORS[code] || code)
  }
  return data as T
}

const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`

export function AdminLeadHunter() {
  const [tab, setTab] = useState<Tab>('health')
  const [city, setCity] = useState<City>('all')
  const [prio, setPrio] = useState<'all' | 'high' | 'low'>('all')
  const [q, setQ] = useState('')
  const [leads, setLeads] = useState<Lead[]>([])
  const [status, setStatus] = useState<Status | null>(null)
  const [runs, setRuns] = useState<Run[]>([])
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [keywords, setKeywords] = useState('')
  const [perTerm, setPerTerm] = useState(20)
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null)
  const [mailOpen, setMailOpen] = useState(false)
  const pollers = useRef(new Set<string>())

  const load = useCallback(async () => {
    const { data } = await supabase.from('lead_hunter_leads').select('*').order('created_at', { ascending: false }).limit(5000)
    setLeads((data ?? []) as Lead[])
  }, [])

  useEffect(() => {
    load()
    call<Status & { ok: true }>({ action: 'status' })
      .then(s => { setStatus(s); setKeywords(s.default_keywords.join('، ')) })
      .catch(e => setToast({ ok: false, text: `تعذّر الاتصال بالخدمة: ${e.message}` }))
    supabase.from('lead_hunter_runs').select('*').eq('status', 'running').then(({ data }) => (data ?? []).forEach(r => poll(r.id)))
  }, [load])

  const poll = useCallback((runId: string) => {
    if (pollers.current.has(runId)) return
    pollers.current.add(runId)
    const tick = async () => {
      try {
        const { run } = await call<{ run: Run }>({ action: 'poll', run_id: runId })
        setRuns(rs => [run, ...rs.filter(r => r.id !== runId)])
        if (run.status === 'running') { if (run.phase === 'enriching') load(); setTimeout(tick, run.phase === 'enriching' ? 1500 : 6000); return }
        pollers.current.delete(runId)
        load()
        setToast(run.status === 'done'
          ? { ok: true, text: `انتهى الجلب: ${nf(run.added)} عميل جديد، منهم ${nf(run.high)} أولوية عالية${run.competitors ? ` · ${nf(run.competitors)} منافس استُبعد` : ''}.` }
          : { ok: false, text: `فشل الجلب: ${run.error ?? ''}` })
      } catch (e) {
        pollers.current.delete(runId)
        setToast({ ok: false, text: (e as Error).message })
      }
    }
    tick()
  }, [load])

  const fetchSector = async () => {
    if (tab === 'ai_interest') return
    const cities = city === 'all' ? ['Jeddah', 'Riyadh'] : [city]
    try {
      for (const c of cities) poll((await call<{ run_id: string }>({ action: 'start', segment: 'sector', sector: tab, city: c, per_term: perTerm })).run_id)
      setToast({ ok: true, text: `بدأ جلب ${TABS.find(t => t.key === tab)!.label} في ${cities.map(c => CITY_AR[c]).join(' و')}. يأخذ من دقيقتين إلى خمس.` })
    } catch (e) { setToast({ ok: false, text: (e as Error).message }) }
  }

  const fetchAi = async () => {
    try {
      const kw = keywords.split(/[,،\n]/).map(s => s.trim()).filter(Boolean)
      poll((await call<{ run_id: string }>({ action: 'start', segment: 'ai_interest', keywords: kw })).run_id)
      setTab('ai_interest')
      setToast({ ok: true, text: 'بدأ البحث في مكتبة إعلانات فيسبوك (السعودية). Claude يفرز المنافسين عن العملاء المحتملين.' })
    } catch (e) { setToast({ ok: false, text: (e as Error).message }) }
  }

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return leads
      .filter(l => tab === 'ai_interest' ? l.segment === 'ai_interest' : l.segment === 'sector' && l.sector === tab)
      .filter(l => city === 'all' || l.city === city)
      .filter(l => prio === 'all' || l.priority === prio)
      .filter(l => !s || [l.company_name, l.contact_name, l.contact_email, l.contact_phone, l.category].some(v => (v ?? '').toLowerCase().includes(s)))
      .sort((a, b) => (a.priority === b.priority ? 0 : a.priority === 'high' ? -1 : 1))
  }, [leads, tab, city, prio, q])

  const counts = useMemo(() => ({
    high: shown.filter(l => l.priority === 'high').length,
    low: shown.filter(l => l.priority === 'low').length,
    emails: shown.filter(l => l.contact_email && !l.unsubscribed).length,
  }), [shown])

  const pickedLeads = leads.filter(l => picked.has(l.id))
  const toggle = (id: string) => setPicked(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n })
  const allPicked = shown.length > 0 && shown.every(l => picked.has(l.id))

  const exportCsv = () => {
    const head = ['الشركة', 'القطاع', 'المدينة', 'الأولوية', 'الاسم', 'المنصب', 'الإيميل', 'الجوال', 'نوع الرقم', 'رقم الشركة', 'الموقع', 'لينكدإن', 'إشارة الاهتمام']
    const rows = shown.map(l => [l.company_name, l.sector, CITY_AR[l.city] ?? l.city, l.priority === 'high' ? 'عالية' : 'منخفضة', l.contact_name, l.contact_title,
      l.contact_email, l.contact_phone ? `+${l.contact_phone}` : '', l.phone_type === 'management' ? 'رقم الإدارة' : l.phone_type === 'reception' ? 'رقم الاستقبال - ليس رقم الإدارة' : '',
      l.company_phone ? `+${l.company_phone}` : '', l.website, l.contact_linkedin, l.ai_signal])
    const blob = new Blob(['﻿' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `leads-${tab}-${new Date().toISOString().slice(0, 10)}.csv`; a.click()
  }

  const active = runs.filter(r => r.status === 'running')

  return (
    <div className="lh" dir="rtl">
      <style>{CSS}</style>
      <header className="lh-head">
        <div>
          <h1>استقطاب العملاء</h1>
          <p>شركات العقار والصحة في جدة والرياض، وأصحاب القرار فيها أولاً. ومن يبدي اهتمامًا بـ AI Agent في إعلاناته.</p>
        </div>
        <div className="lh-actions">
          <button className="lh-btn primary" disabled={tab === 'ai_interest'} onClick={fetchSector}>⬇ جلب عملاء القطاع</button>
          <button className="lh-btn accent" onClick={fetchAi}>⬇ جلب مهتمين AI Agent</button>
        </div>
      </header>

      {status && (
        <div className="lh-keys">
          {Object.entries(KEY_LABELS).map(([k, label]) => (
            <span key={k} className={status.keys[k] ? 'on' : 'off'} title={status.keys[k] ? 'متصل' : 'غير مضاف'}>{status.keys[k] ? '●' : '○'} {label}</span>
          ))}
        </div>
      )}

      <nav className="lh-tabs" role="tablist">
        {TABS.map(t => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => { setTab(t.key); setPicked(new Set()) }}>{t.label}</button>
        ))}
      </nav>

      <div className="lh-bar">
        <select value={city} onChange={e => setCity(e.target.value as City)} aria-label="المدينة">
          <option value="all">جدة والرياض</option><option value="Jeddah">جدة</option><option value="Riyadh">الرياض</option>
        </select>
        <select value={prio} onChange={e => setPrio(e.target.value as typeof prio)} aria-label="الأولوية">
          <option value="all">كل الأولويات</option><option value="high">أولوية عالية (الإدارة)</option><option value="low">أولوية منخفضة</option>
        </select>
        {tab !== 'ai_interest'
          ? <label className="lh-inline">لكل كلمة بحث <input type="number" min={5} max={60} value={perTerm} onChange={e => setPerTerm(Number(e.target.value))} dir="ltr" /></label>
          : <input className="lh-kw" value={keywords} onChange={e => setKeywords(e.target.value)} placeholder="كلمات البحث في الإعلانات، مفصولة بفاصلة" />}
        <input className="lh-search" value={q} onChange={e => setQ(e.target.value)} placeholder="ابحث بالاسم أو الإيميل أو الرقم" />
      </div>

      {active.map(r => (
        <div key={r.id} className="lh-run">
          <span className="spin" /> {r.segment === 'ai_interest' ? 'مكتبة الإعلانات' : `${r.sector === 'real_estate' ? 'العقار' : 'الصحة'} · ${CITY_AR[r.city] ?? ''}`}:{' '}
          {r.phase === 'enriching' ? `نبحث عن أصحاب القرار ${nf(r.processed)} / ${nf(r.total)} · أُضيف ${nf(r.added)} (عالية ${nf(r.high)})` : 'نجمع النتائج...'}
        </div>
      ))}

      <div className="lh-stats">
        <div><b>{nf(shown.length)}</b>عميل</div>
        <div className="hi"><b>{nf(counts.high)}</b>أولوية عالية</div>
        <div><b>{nf(counts.low)}</b>أولوية منخفضة</div>
        <div><b>{nf(counts.emails)}</b>لديه إيميل</div>
        <div className="lh-stats-act">
          <button className="lh-btn" onClick={exportCsv} disabled={!shown.length}>تصدير Excel (CSV)</button>
          <button className="lh-btn primary" disabled={!pickedLeads.some(l => l.contact_email && !l.unsubscribed)} onClick={() => setMailOpen(true)}>
            ✉ إرسال إيميل جماعي ({nf(pickedLeads.filter(l => l.contact_email && !l.unsubscribed).length)})
          </button>
        </div>
      </div>

      <div className="lh-table-wrap">
        <table className="lh-table">
          <thead>
            <tr>
              <th><input type="checkbox" aria-label="تحديد الكل" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(shown.map(l => l.id)))} /></th>
              <th>الأولوية</th><th>الشركة</th><th>صاحب القرار</th><th>الإيميل</th><th>الجوال</th><th>تواصل</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(l => (
              <tr key={l.id} className={l.priority === 'high' ? 'row-hi' : ''}>
                <td><input type="checkbox" aria-label={`تحديد ${l.company_name}`} checked={picked.has(l.id)} onChange={() => toggle(l.id)} /></td>
                <td><span className={`pill ${l.priority}`}>{l.priority === 'high' ? 'عالية' : 'منخفضة'}</span></td>
                <td>
                  <div className="co">{l.company_name}</div>
                  <div className="sub">{[CITY_AR[l.city], l.category].filter(Boolean).join(' · ')}{l.website && <> · <a href={l.website} target="_blank" rel="noreferrer">الموقع</a></>}</div>
                  {l.ai_signal && <div className="signal">💡 {l.ai_signal}{l.ad_url && <> · <a href={l.ad_url} target="_blank" rel="noreferrer">الإعلان</a></>}</div>}
                </td>
                <td>
                  {l.contact_name ? <><div>{l.contact_name}</div><div className="sub">{l.contact_title}{l.is_decision_maker ? '' : ' (ليس صاحب قرار)'}</div></> : <span className="muted">ما لقينا صاحب القرار</span>}
                  {l.contact_linkedin && <a className="sub" href={l.contact_linkedin} target="_blank" rel="noreferrer">LinkedIn</a>}
                </td>
                <td dir="ltr" className="mono">{l.contact_email ?? <span className="muted">—</span>}{l.unsubscribed && <div className="warn">ألغى الاشتراك</div>}{l.last_emailed_at && <div className="sub">أُرسل له</div>}</td>
                <td>
                  {l.contact_phone ? <div dir="ltr" className="mono">+{l.contact_phone}</div> : <span className="muted">—</span>}
                  {l.phone_type === 'management' && <span className="tag mgmt">رقم الإدارة</span>}
                  {l.phone_type === 'reception' && <span className="tag rec">رقم الاستقبال · ليس رقم الإدارة</span>}
                </td>
                <td className="acts">
                  {l.contact_phone && <a href={`tel:+${l.contact_phone}`}>📞</a>}
                  {l.contact_phone && <a href={`https://wa.me/${l.contact_phone}`} target="_blank" rel="noreferrer">💬</a>}
                  {l.contact_email && <a href={`mailto:${l.contact_email}`}>✉</a>}
                </td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={7} className="empty">ما فيه عملاء هنا بعد. اضغط زر الجلب فوق.</td></tr>}
          </tbody>
        </table>
      </div>

      {mailOpen && <BulkMail leads={pickedLeads} tab={tab} onClose={() => setMailOpen(false)} onDone={(t) => { setMailOpen(false); setPicked(new Set()); setToast(t); load() }} />}
      {toast && <div className={`lh-toast ${toast.ok ? 'ok' : 'bad'}`} onClick={() => setToast(null)}>{toast.text}</div>}
    </div>
  )
}

function BulkMail({ leads, tab, onClose, onDone }: { leads: Lead[]; tab: Tab; onClose: () => void; onDone: (t: { ok: boolean; text: string }) => void }) {
  const targets = leads.filter(l => l.contact_email && !l.unsubscribed)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState<'' | 'draft' | 'send'>('')
  const [progress, setProgress] = useState(0)
  const [err, setErr] = useState('')

  const draft = async () => {
    setBusy('draft'); setErr('')
    try {
      const d = await call<{ subject: string; body: string }>({ action: 'draft', segment: tab === 'ai_interest' ? 'ai_interest' : 'sector', sector: tab === 'ai_interest' ? 'other' : tab })
      setSubject(d.subject); setBody(d.body)
    } catch (e) { setErr((e as Error).message) } finally { setBusy('') }
  }

  const send = async () => {
    if (!confirm(`سيُرسل إيميل منفصل لكل واحد من ${targets.length} عميل (كل عميل يشوف إيميله فقط). متأكد؟`)) return
    setBusy('send'); setErr('')
    let sent = 0, failed = 0
    try {
      for (let i = 0; i < targets.length; i += 50) {
        const { results } = await call<{ results: { status: string }[] }>({ action: 'send', subject, body, lead_ids: targets.slice(i, i + 50).map(l => l.id) })
        sent += results.filter(r => r.status === 'sent').length
        failed += results.filter(r => r.status === 'failed').length
        setProgress(Math.min(targets.length, i + 50))
      }
      onDone({ ok: failed === 0, text: `أُرسل ${sent} إيميل${failed ? `، وفشل ${failed}` : ''}.` })
    } catch (e) { setErr((e as Error).message); setBusy('') }
  }

  return (
    <div className="lh-modal" role="dialog" aria-modal="true" aria-label="إرسال إيميل جماعي">
      <div className="lh-modal-box">
        <h2>إيميل جماعي إلى {targets.length} عميل</h2>
        <p className="sub">يوصل كل عميل إيميل باسمه لوحده، مع رابط إلغاء اشتراك. استخدم {'{name}'} لاسم الشخص و {'{company}'} لاسم الشركة.</p>
        <button className="lh-btn accent" onClick={draft} disabled={!!busy}>{busy === 'draft' ? 'Claude يكتب...' : '✨ اكتب لي الإيميل بـ Claude Opus 5.5'}</button>
        <label>العنوان<input value={subject} onChange={e => setSubject(e.target.value)} /></label>
        <label>النص<textarea rows={10} value={body} onChange={e => setBody(e.target.value)} /></label>
        {err && <div className="warn">{err}</div>}
        {busy === 'send' && <div className="sub">أُرسل {progress} من {targets.length}...</div>}
        <div className="row">
          <button className="lh-btn" onClick={onClose} disabled={busy === 'send'}>إلغاء</button>
          <button className="lh-btn primary" onClick={send} disabled={!!busy || !subject.trim() || !body.trim() || !targets.length}>إرسال للجميع</button>
        </div>
      </div>
    </div>
  )
}

const CSS = `
.lh{padding:24px;color:var(--text,#e8eaf0);font-family:inherit;max-width:1400px;margin:0 auto}
.lh h1{font-size:24px;margin:0 0 4px}.lh p{margin:0;opacity:.7;font-size:14px}
.lh-head{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:flex-end;margin-bottom:16px}
.lh-actions,.lh-stats-act,.lh-modal .row{display:flex;gap:8px;flex-wrap:wrap}
.lh-btn{border:1px solid rgba(255,255,255,.15);background:rgba(255,255,255,.05);color:inherit;padding:9px 16px;border-radius:10px;cursor:pointer;font:inherit;font-size:14px}
.lh-btn:disabled{opacity:.4;cursor:not-allowed}.lh-btn.primary{background:#2563eb;border-color:#2563eb;color:#fff}.lh-btn.accent{background:#7c3aed;border-color:#7c3aed;color:#fff}
.lh-keys{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;margin-bottom:14px}.lh-keys .on{color:#34d399}.lh-keys .off{color:#f87171}
.lh-tabs{display:flex;gap:4px;border-bottom:1px solid rgba(255,255,255,.1);margin-bottom:12px;overflow-x:auto}
.lh-tabs button{background:none;border:none;color:inherit;opacity:.6;padding:10px 14px;cursor:pointer;font:inherit;white-space:nowrap;border-bottom:2px solid transparent}
.lh-tabs button[aria-selected=true]{opacity:1;border-color:#2563eb}
.lh-bar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.lh select,.lh input:not([type=checkbox]),.lh textarea{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.15);color:inherit;border-radius:8px;padding:8px 10px;font:inherit;font-size:14px}
.lh select option{background:#111}.lh-kw,.lh-search{flex:1;min-width:200px}.lh-inline{display:flex;gap:6px;align-items:center;font-size:13px}.lh-inline input{width:70px}
.lh-run{background:rgba(37,99,235,.12);border:1px solid rgba(37,99,235,.3);padding:10px 14px;border-radius:10px;margin-bottom:8px;font-size:14px;display:flex;gap:8px;align-items:center}
.spin{width:12px;height:12px;border:2px solid currentColor;border-top-color:transparent;border-radius:50%;animation:lhs 1s linear infinite;display:inline-block}@keyframes lhs{to{transform:rotate(360deg)}}
.lh-stats{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:12px 0}
.lh-stats>div:not(.lh-stats-act){background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:8px 14px;font-size:13px}
.lh-stats b{font-size:18px;margin-left:6px}.lh-stats .hi b{color:#34d399}.lh-stats-act{margin-inline-start:auto}
.lh-table-wrap{overflow-x:auto;border:1px solid rgba(255,255,255,.08);border-radius:12px}
.lh-table{width:100%;border-collapse:collapse;font-size:14px;min-width:900px}
.lh-table th{text-align:right;font-weight:500;opacity:.6;padding:10px;border-bottom:1px solid rgba(255,255,255,.08);font-size:12px}
.lh-table td{padding:10px;border-bottom:1px solid rgba(255,255,255,.05);vertical-align:top}
.row-hi{background:rgba(52,211,153,.05)}.co{font-weight:600}.sub{font-size:12px;opacity:.6;display:block}.sub a,.signal a{color:#60a5fa}
.signal{font-size:12px;color:#c4b5fd;margin-top:4px}.muted{opacity:.4;font-size:13px}.mono{font-size:13px}.warn{color:#f87171;font-size:12px}
.pill{font-size:12px;padding:3px 10px;border-radius:99px}.pill.high{background:rgba(52,211,153,.18);color:#34d399}.pill.low{background:rgba(255,255,255,.08);opacity:.75}
.tag{font-size:11px;padding:2px 8px;border-radius:6px;display:inline-block;margin-top:4px}.tag.mgmt{background:rgba(52,211,153,.18);color:#34d399}.tag.rec{background:rgba(251,191,36,.15);color:#fbbf24}
.acts a{margin-left:8px;text-decoration:none;font-size:16px}.empty{text-align:center;padding:40px;opacity:.5}
.lh-toast{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);padding:12px 20px;border-radius:10px;font-size:14px;z-index:60;cursor:pointer;max-width:90vw}
.lh-toast.ok{background:#065f46;color:#fff}.lh-toast.bad{background:#7f1d1d;color:#fff}
.lh-modal{position:fixed;inset:0;background:rgba(0,0,0,.6);display:grid;place-items:center;z-index:50;padding:16px}
.lh-modal-box{background:#14161d;border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:20px;width:min(640px,100%);display:flex;flex-direction:column;gap:12px;max-height:90vh;overflow:auto}
.lh-modal h2{margin:0;font-size:18px}.lh-modal label{display:flex;flex-direction:column;gap:6px;font-size:13px}.lh-modal .row{justify-content:flex-end}
@media (max-width:640px){.lh{padding:16px}.lh-stats-act{margin:0;width:100%}}
`
