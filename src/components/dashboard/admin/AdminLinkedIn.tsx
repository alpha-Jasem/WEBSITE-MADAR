import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { CSS } from './AdminOutreach'

type Status = 'new' | 'contacted' | 'replied' | 'meeting' | 'won' | 'lost' | 'no_answer'

interface Contact {
  id: string
  full_name: string
  job_title: string
  company: string
  industry: string
  city: string
  email: string
  phone: string
  is_mobile: boolean
  linkedin_url: string
  company_website: string
  status: Status
  created_at: string
}

const STATUS_LABEL: Record<Status, string> = {
  new: 'جديد', contacted: 'تم التواصل', replied: 'رد علينا', meeting: 'اجتماع', won: 'أُغلق ✓', no_answer: 'لا يرد', lost: 'غير مهتم',
}

// LinkedIn search text must be English.
const QUICK_QUERIES = [
  { ar: 'عقارات', en: 'real estate owner' },
  { ar: 'عيادات', en: 'clinic owner' },
  { ar: 'مراكز طبية', en: 'medical center director' },
  { ar: 'أسنان', en: 'dental clinic owner' },
]
const CITIES = [
  { ar: 'كل السعودية', en: '' }, { ar: 'جدة', en: 'Jeddah' }, { ar: 'الرياض', en: 'Riyadh' }, { ar: 'الدمام', en: 'Dammam' },
  { ar: 'الخبر', en: 'Khobar' }, { ar: 'مكة المكرمة', en: 'Makkah' }, { ar: 'المدينة المنورة', en: 'Madinah' },
]
const COUNTS = [100, 200, 300]

const STEPS = ['أبحث في لينكدين عن أصحاب القرار…', 'أستخرج الإيميلات…', 'أبحث عن أرقام الشركات…', 'أرتّب النتائج…']

const ANIM = `
.ol .lk-load{display:flex;flex-direction:column;align-items:center;gap:12px;padding:18px;border:1px dashed var(--line-2,#5a4a36);border-radius:14px}
.ol .lk-orbit{position:relative;width:46px;height:46px;animation:lk-spin 2.4s linear infinite}
.ol .lk-orbit i{position:absolute;width:11px;height:11px;border-radius:50%;background:var(--ink,#f3ebdf);top:0;left:50%;margin-left:-5px;transform-origin:5px 23px}
.ol .lk-orbit i:nth-child(2){transform:rotate(120deg);opacity:.65}
.ol .lk-orbit i:nth-child(3){transform:rotate(240deg);opacity:.35}
.ol .lk-bar{width:100%;height:5px;border-radius:99px;background:var(--line,#3b3125);overflow:hidden}
.ol .lk-bar b{display:block;width:40%;height:100%;border-radius:99px;background:var(--ink,#f3ebdf);animation:lk-slide 1.6s ease-in-out infinite}
.ol .lk-step{font-weight:600;animation:lk-fade 1s ease-in-out infinite alternate}
@keyframes lk-spin{to{transform:rotate(360deg)}}
@keyframes lk-slide{0%{transform:translateX(150%)}100%{transform:translateX(-250%)}}
@keyframes lk-fade{from{opacity:.55}to{opacity:1}}
@media(prefers-reduced-motion:reduce){.ol .lk-orbit,.ol .lk-bar b,.ol .lk-step{animation:none}}
`

function exportCsv(rows: Contact[]) {
  const head = ['الاسم', 'المنصب', 'الشركة', 'المدينة', 'الإيميل', 'الجوال', 'لينكدين', 'الحالة']
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const lines = [head.map(esc).join(',')].concat(rows.map(c =>
    [c.full_name, c.job_title, c.company, c.city, c.email, c.phone ? `+${c.phone}` : '', c.linkedin_url, STATUS_LABEL[c.status]].map(esc).join(',')))
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `linkedin-leads-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

export const AdminLinkedIn = () => {
  const [contacts, setContacts] = useState<Contact[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState(QUICK_QUERIES[0].en)
  const [city, setCity] = useState('Jeddah')
  const [count, setCount] = useState(100)
  const [fetching, setFetching] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [search, setSearch] = useState('')
  const [withPhone, setWithPhone] = useState(false)
  const timer = useRef<number | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase.from('linkedin_contacts').select('*').order('created_at', { ascending: false }).limit(5000)
    setContacts((data ?? []) as Contact[])
    setLoading(false)
  }, [])

  const [stepIdx, setStepIdx] = useState(0)
  useEffect(() => {
    if (!fetching) { setStepIdx(0); return }
    const t = window.setInterval(() => setStepIdx(i => Math.min(i + 1, STEPS.length - 1)), 45000)
    return () => window.clearInterval(t)
  }, [fetching])

  useEffect(() => { load() }, [load])
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current) }, [])

  const invoke = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke('outreach-leads', { body })
    if (error) throw new Error(data?.details || data?.error || error.message)
    return data as Record<string, any>
  }

  const poll = (runId: string) => {
    timer.current = window.setTimeout(async () => {
      try {
        const r = await invoke({ action: 'poll', run_id: runId })
        if (r.status === 'running') poll(runId)
        else if (r.status === 'done') {
          setFetching(false)
          setMessage({ ok: true, text: `تمت إضافة ${r.added} شخص بإيميلاتهم` })
          load()
        } else {
          setFetching(false)
          setMessage({ ok: false, text: `فشل الجلب: ${r.error || 'خطأ غير معروف'}` })
        }
      } catch (e) {
        setFetching(false)
        setMessage({ ok: false, text: (e as Error).message })
      }
    }, 6000)
  }

  const fetchPeople = async () => {
    if (!query.trim() || fetching) return
    setFetching(true)
    setMessage(null)
    try {
      const r = await invoke({ action: 'start', source: 'linkedin_people', query: query.trim(), city, count })
      poll(r.run_id)
    } catch (e) {
      setFetching(false)
      setMessage({ ok: false, text: (e as Error).message })
    }
  }

  const setStatus = async (id: string, status: Status) => {
    setContacts(c => c.map(x => (x.id === id ? { ...x, status } : x)))
    await supabase.from('linkedin_contacts').update({ status, updated_at: new Date().toISOString() }).eq('id', id)
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return contacts.filter(c =>
      (!withPhone || c.phone) &&
      (!q || [c.full_name, c.company, c.email, c.job_title, c.city].some(v => v.toLowerCase().includes(q))))
  }, [contacts, search, withPhone])

  const phones = contacts.filter(c => c.phone).length

  return (
    <div className="ol" dir="rtl">
      <style>{CSS + ANIM}</style>
      <header className="hd">
        <div>
          <h1>LinkedIn · أصحاب القرار</h1>
          <div className="sub">{contacts.length} شخص · {contacts.filter(c => c.email).length} منهم بإيميل · {phones} برقم</div>
        </div>
      </header>

      <aside className="slip">
        <div><div className="lbl">القطاع</div>
          <div className="chips">{QUICK_QUERIES.map(q => (
            <button key={q.en} className="chip" aria-pressed={query === q.en} disabled={fetching} onClick={() => setQuery(q.en)}>{q.ar}</button>
          ))}</div>
          <input style={{ marginTop: 8 }} dir="ltr" value={query} onChange={e => setQuery(e.target.value)} disabled={fetching} placeholder="clinic owner" />
        </div>
        <div className="two">
          <div><div className="lbl">المدينة</div>
            <select value={city} onChange={e => setCity(e.target.value)} disabled={fetching}>{CITIES.map(c => <option key={c.en} value={c.en}>{c.ar}</option>)}</select></div>
          <div><div className="lbl">العدد</div>
            <div className="seg">{COUNTS.map(c => <button key={c} aria-pressed={count === c} onClick={() => setCount(c)} disabled={fetching}>{c}</button>)}</div></div>
        </div>
        <button className="go" onClick={fetchPeople} disabled={fetching || !query.trim()}>{fetching ? 'جارٍ الجلب…' : `جيب ${count} شخص`}</button>
        {fetching && (
          <div className="lk-load" role="status" aria-live="polite">
            <div className="lk-orbit"><i /><i /><i /></div>
            <div className="lk-bar"><b /></div>
            <div className="lk-step">{STEPS[stepIdx]}</div>
            <div className="note">يأخذ من ٣ إلى ١٠ دقائق. تقدر تغلق الصفحة وترجع.</div>
          </div>
        )}
        {message && <div className={message.ok ? 'msg-ok' : 'note'} style={message.ok ? undefined : { color: '#e0705f' }}>{message.text}</div>}
        <div className="note">الإيميل من LinkedIn. الرقم رقم الشركة من خرائط قوقل، وما كل شخص له رقم.</div>
      </aside>

      <section className="panel">
        <div className="tools">
          <input placeholder="بحث بالاسم أو الشركة أو الإيميل" value={search} onChange={e => setSearch(e.target.value)} />
          <button className="chip" aria-pressed={withPhone} onClick={() => setWithPhone(p => !p)}>فيه رقم فقط</button>
          <button className="chip" aria-pressed="false" onClick={() => exportCsv(filtered)}>⬇ تصدير Excel</button>
        </div>
        {loading ? <div style={{ padding: 40, textAlign: 'center' }} className="note">جارٍ التحميل…</div>
          : filtered.length === 0 ? <div style={{ padding: 40, textAlign: 'center' }} className="note">ما فيه أشخاص بعد. اضغط «جيب».</div>
          : (
            <div className="scroll">
              <table>
                <thead><tr><th>الاسم</th><th>الشركة</th><th>الإيميل</th><th>الجوال</th><th>الحالة</th><th></th></tr></thead>
                <tbody>{filtered.slice(0, 200).map(c => (
                  <tr key={c.id}>
                    <td><div className="nm">{c.full_name}</div><div className="cat">{c.job_title}</div></td>
                    <td>{c.company}{c.city ? <div className="cat">{c.city}</div> : null}</td>
                    <td dir="ltr" style={{ textAlign: 'right' }}>{c.email || '—'}</td>
                    <td dir="ltr" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{c.phone ? `+${c.phone}` : '—'}</td>
                    <td>
                      <select aria-label="الحالة" value={c.status} onChange={e => setStatus(c.id, e.target.value as Status)} style={{ width: 'auto' }}>
                        {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </td>
                    <td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {c.email && <a className="btn" href={'mailto:' + c.email}>✉ إيميل</a>}
                      {c.phone && <a className="btn call" href={'tel:+' + c.phone}>📞</a>}
                      {c.phone && c.is_mobile && <a className="btn wa" href={'https://wa.me/' + c.phone} target="_blank" rel="noreferrer">واتساب</a>}
                      {c.linkedin_url && <a className="btn" href={c.linkedin_url} target="_blank" rel="noreferrer">in</a>}
                    </div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
      </section>
      <div className="note" style={{ textAlign: 'center' }}>{filtered.length} نتيجة</div>
    </div>
  )
}
