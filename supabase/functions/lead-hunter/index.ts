// Lead Hunter (استقطاب العملاء).
//   start   {segment:'sector', sector, city} -> Google Maps (Apify) for real estate / health companies.
//   start   {segment:'ai_interest', keywords?} -> public Facebook Ad Library (Apify), businesses whose ads show AI-agent interest.
//   poll    {run_id} -> imports the next chunk of results and finds a decision maker for each company (Apollo, else Hunter).
//   draft   {sector, segment} -> Claude writes a short Saudi-Arabic cold email.
//   send    {lead_ids, subject, body} -> one email per lead (never CC/BCC), with an unsubscribe link.
//   GET ?unsubscribe=<token>  -> public unsubscribe page (no login).
//   POST ?apollo_phone=<lead_id>&k=<secret> -> Apollo's async phone reveal webhook.
// Deploy with --no-verify-jwt: the unsubscribe link and the Apollo webhook have no user session; every admin action checks the JWT itself.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'
import { apify, normalizeSaudiPhone } from '../_shared/outreach.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const MAPS_ACTOR = 'compass~crawler-google-places'
const ADS_ACTOR = Deno.env.get('LEAD_HUNTER_ADS_ACTOR') || 'curious_coder~facebook-ads-library-scraper'
const MODEL = Deno.env.get('LEAD_HUNTER_MODEL') || 'claude-opus-5-5'
const CHUNK = 12

const CITIES: Record<string, string> = { Jeddah: 'جدة', Riyadh: 'الرياض' }
const SECTOR_TERMS: Record<string, string[]> = {
  real_estate: ['real estate developer', 'real estate company', 'property management company', 'real estate office'],
  health: ['medical center', 'dental clinic', 'cosmetic clinic', 'dermatology clinic', 'laser and beauty center'],
}
export const DEFAULT_AI_KEYWORDS = ['وكيل ذكاء اصطناعي', 'AI agent', 'موظف استقبال ذكي', 'رد آلي واتساب', 'شات بوت', 'حجز ذكي']

// Ranked: the earlier the match, the better the contact.
const DECISION_TITLES: RegExp[] = [
  /\b(ceo|chief executive|founder|co-?founder|owner|chairman|president)\b|الرئيس التنفيذي|مؤسس|مالك|رئيس مجلس/i,
  /\b(managing director|general manager|gm|partner|coo|cmo|chief)\b|مدير عام|المدير العام|شريك/i,
  /\b(medical director|clinic director|clinic manager|director|head of)\b|المدير الطبي|مدير العيادة|مدير المركز|مدير/i,
]
const titleRank = (t?: string | null) => {
  const i = DECISION_TITLES.findIndex(r => r.test(t || ''))
  return i < 0 ? 99 : i
}
const NOT_A_SITE = /(instagram|facebook|fb\.com|fb\.me|twitter|x\.com|tiktok|snapchat|linktr\.ee|wa\.me|whatsapp|t\.me|youtube|google\.|goo\.gl|maps\.app|business\.site|calendly|forms\.gle)/i

function domainOf(url?: string | null) {
  if (!url || NOT_A_SITE.test(url)) return null
  try { return new URL(url.startsWith('http') ? url : `https://${url}`).hostname.replace(/^www\./, '').toLowerCase() } catch { return null }
}

/* ---------------- Claude (Opus 5.5) ---------------- */
async function claude(system: string, user: string, maxTokens = 1500): Promise<string | null> {
  const key = Deno.env.get('ANTHROPIC_API_KEY')
  if (!key) return null
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`claude_${res.status}: ${body?.error?.message ?? ''}`)
  return (body.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('')
}
function parseJson<T>(text: string | null, fallback: T): T {
  if (!text) return fallback
  const m = text.match(/[\[{][\s\S]*[\]}]/)
  try { return m ? JSON.parse(m[0]) : fallback } catch { return fallback }
}

/* ---------------- Decision-maker enrichment ---------------- */
interface Contact { name?: string; title?: string; email?: string; phone?: string; linkedin?: string; apolloId?: string; source: string }

async function apolloContact(domain: string): Promise<Contact | null> {
  const key = Deno.env.get('APOLLO_API_KEY')
  if (!key) return null
  const h = { 'x-api-key': key, 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }
  const s = await fetch('https://api.apollo.io/api/v1/mixed_people/api_search', {
    method: 'POST', headers: h,
    body: JSON.stringify({ q_organization_domains_list: [domain], person_seniorities: ['owner', 'founder', 'c_suite', 'partner', 'director'], per_page: 10 }),
  })
  if (!s.ok) throw new Error(`apollo_search_${s.status}`)
  const people = ((await s.json()).people ?? []) as any[]
  if (!people.length) return null
  const best = [...people].sort((a, b) => titleRank(a.title) - titleRank(b.title))[0]
  const secret = Deno.env.get('LEAD_HUNTER_WEBHOOK_SECRET')
  const m = await fetch('https://api.apollo.io/api/v1/people/match', {
    method: 'POST', headers: h,
    body: JSON.stringify({ id: best.id, reveal_personal_emails: false, reveal_phone_number: false }),
  })
  if (!m.ok) return { name: [best.first_name, best.last_name].filter(Boolean).join(' '), title: best.title, apolloId: best.id, source: 'apollo' }
  const p = (await m.json()).person ?? {}
  const phone = (p.phone_numbers ?? []).map((x: any) => x.sanitized_number || x.raw_number).find(Boolean)
  return {
    name: p.name || [p.first_name, p.last_name].filter(Boolean).join(' '), title: p.title || best.title,
    email: p.email && !/email_not_unlocked/i.test(p.email) ? p.email : undefined,
    phone, linkedin: p.linkedin_url, apolloId: secret ? best.id : undefined, source: 'apollo',
  }
}

async function hunterContact(domain: string): Promise<Contact | null> {
  const key = Deno.env.get('HUNTER_API_KEY')
  if (!key) return null
  const r = await fetch(`https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(domain)}&seniority=executive,senior&limit=10&api_key=${key}`)
  if (!r.ok) throw new Error(`hunter_${r.status}`)
  const emails = ((await r.json()).data?.emails ?? []) as any[]
  if (!emails.length) return null
  const best = [...emails].sort((a, b) => titleRank(a.position) - titleRank(b.position))[0]
  return {
    name: [best.first_name, best.last_name].filter(Boolean).join(' ') || undefined, title: best.position || undefined,
    email: best.value, phone: best.phone_number || undefined, linkedin: best.linkedin || undefined, source: 'hunter',
  }
}

async function findDecisionMaker(domain: string | null): Promise<Contact | null> {
  if (!domain) return null
  for (const fn of [apolloContact, hunterContact]) {
    try { const c = await fn(domain); if (c && (c.email || c.phone || c.name)) return c } catch (e) { console.error(fn.name, (e as Error).message) }
  }
  return null
}

// Apollo reveals mobile numbers asynchronously, to a webhook.
async function requestApolloPhone(apolloId: string, leadId: string) {
  const key = Deno.env.get('APOLLO_API_KEY'), secret = Deno.env.get('LEAD_HUNTER_WEBHOOK_SECRET'), base = Deno.env.get('SUPABASE_URL')
  if (!key || !secret || !base) return
  const webhook = `${base}/functions/v1/lead-hunter?apollo_phone=${leadId}&k=${encodeURIComponent(secret)}`
  await fetch('https://api.apollo.io/api/v1/people/match', {
    method: 'POST', headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: apolloId, reveal_phone_number: true, webhook_url: webhook }),
  }).catch(() => undefined)
}

/* ---------------- Lead building ---------------- */
function buildLead(base: Record<string, unknown>, companyPhone: string | null, c: Contact | null) {
  const decision = !!c && titleRank(c.title) < 99
  const personal = c?.phone ? normalizeSaudiPhone(c.phone)?.phone ?? c.phone.replace(/\D/g, '') : null
  const reachable = !!(c?.email || personal)
  return {
    ...base,
    company_phone: companyPhone,
    contact_name: c?.name || null,
    contact_title: c?.title || null,
    contact_email: c?.email || null,
    contact_phone: personal || companyPhone,
    contact_linkedin: c?.linkedin || null,
    is_decision_maker: decision,
    phone_type: personal && decision ? 'management' : companyPhone ? 'reception' : 'unknown',
    priority: decision && reachable ? 'high' : 'low',
    enrichment_source: c?.source || null,
  }
}

async function saveLead(service: SupabaseClient, row: Record<string, unknown>, apolloId?: string) {
  const { data, error } = await service.from('lead_hunter_leads')
    .upsert(row, { onConflict: 'segment,company_key,city', ignoreDuplicates: true }).select('id, priority').maybeSingle()
  if (error) {
    console.error('save', error.message)
    return null
  }
  if (data && apolloId) await requestApolloPhone(apolloId, data.id)
  return data
}

async function importMaps(service: SupabaseClient, run: any, items: any[]) {
  let added = 0, high = 0
  await Promise.all(items.map(async it => {
    const name = String(it.title || '').trim()
    if (!name || it.permanentlyClosed) return
    const domain = domainOf(it.website)
    const companyPhone = normalizeSaudiPhone(it.phoneUnformatted || it.phone)?.phone ?? null
    const c = await findDecisionMaker(domain)
    const row = buildLead({
      run_id: run.id, segment: 'sector', sector: run.sector, city: run.city, company_name: name, domain,
      website: it.website || '', category: it.categoryName || '', address: it.address || '',
    }, companyPhone, c)
    // The Maps crawler's site emails (info@, reception@) are a company address: kept, but they never make a lead high priority.
    if (!row.contact_email && Array.isArray(it.emails) && it.emails[0]) row.contact_email = String(it.emails[0])
    const saved = await saveLead(service, row, c?.apolloId)
    if (saved) { added++; if (saved.priority === 'high') high++ }
  }))
  return { added, high }
}

async function importAds(service: SupabaseClient, run: any, items: any[]) {
  // One row per advertiser page.
  const pages = new Map<string, any>()
  for (const it of items) {
    const snap = it.snapshot ?? {}
    const name = String(it.page_name || snap.page_name || it.pageName || '').trim()
    if (!name || pages.has(name.toLowerCase())) continue
    pages.set(name.toLowerCase(), {
      name,
      text: String(snap.body?.text || it.ad_text || snap.title || '').slice(0, 600),
      link: snap.link_url || it.link_url || '',
      url: it.ad_library_url || it.url || (it.ad_archive_id ? `https://www.facebook.com/ads/library/?id=${it.ad_archive_id}` : ''),
      page: snap.page_profile_uri || '',
    })
  }
  const list = [...pages.values()]
  if (!list.length) return { added: 0, high: 0, competitors: 0 }

  // Claude separates businesses that buy AI (prospects) from companies that sell AI agents (competitors).
  const verdicts = parseJson<any[]>(await claude(
    'You classify Saudi advertisers from the Facebook Ad Library for an AI-automation agency that sells AI receptionists and WhatsApp agents. Reply with JSON only.',
    `For each advertiser decide:
- type: "vendor" if it sells AI agents/chatbots/automation itself (a competitor), else "prospect" (a business that wants or uses AI for its own customers).
- sector: "real_estate", "health" (clinics, dental, cosmetic, beauty, medical) or "other".
- city: "Jeddah", "Riyadh" or "" when unclear.
- signal: one short Arabic sentence on what in the ad shows interest in AI agents.
Return a JSON array: [{"i":0,"type":"prospect","sector":"health","city":"Jeddah","signal":"..."}].
Advertisers:
${JSON.stringify(list.map((p, i) => ({ i, name: p.name, ad: p.text, link: p.link })))}`, 4000,
  ).catch(e => { console.error(e.message); return null }), [])
  const byIndex = new Map(verdicts.map(v => [Number(v.i), v]))

  let added = 0, high = 0, competitors = 0
  await Promise.all(list.map(async (p, i) => {
    const v = byIndex.get(i) ?? { type: 'prospect', sector: 'other', city: '', signal: '' }
    if (v.type === 'vendor') { competitors++; return }
    const domain = domainOf(p.link)
    const c = await findDecisionMaker(domain)
    const row = buildLead({
      run_id: run.id, segment: 'ai_interest',
      sector: ['real_estate', 'health'].includes(v.sector) ? v.sector : 'other',
      city: v.city || '', company_name: p.name, domain, website: domain ? `https://${domain}` : p.page,
      ad_text: p.text, ad_url: p.url, ai_signal: v.signal || null,
    }, null, c)
    const saved = await saveLead(service, row, c?.apolloId)
    if (saved) { added++; if (saved.priority === 'high') high++ }
  }))
  return { added, high, competitors }
}

/* ---------------- Runs ---------------- */
async function startRun(service: SupabaseClient, token: string, p: any, userId: string) {
  const segment = p.segment === 'ai_interest' ? 'ai_interest' : 'sector'
  if (segment === 'sector') {
    const sector = p.sector === 'real_estate' ? 'real_estate' : 'health'
    const city = CITIES[p.city] ? p.city : 'Jeddah'
    const perTerm = Math.min(60, Math.max(5, Number(p.per_term) || 20))
    const run = await apify(`/acts/${MAPS_ACTOR}/runs`, token, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        searchStringsArray: SECTOR_TERMS[sector], locationQuery: `${city}, Saudi Arabia`,
        maxCrawledPlacesPerSearch: perTerm, language: 'en', skipClosedPlaces: true, scrapeContacts: true,
      }),
    })
    const { data, error } = await service.from('lead_hunter_runs').insert({
      segment, sector, city, apify_run_id: run.data.id, dataset_id: run.data.defaultDatasetId, created_by: userId,
    }).select('id').single()
    if (error) throw error
    return data.id
  }
  const keywords = (Array.isArray(p.keywords) && p.keywords.length ? p.keywords : DEFAULT_AI_KEYWORDS)
    .map((k: unknown) => String(k).trim()).filter(Boolean).slice(0, 10)
  const urls = keywords.map((k: string) => ({
    url: `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=SA&q=${encodeURIComponent(k)}&search_type=keyword_unordered&media_type=all`,
  }))
  const run = await apify(`/acts/${ADS_ACTOR}/runs`, token, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ urls, count: Math.min(300, Math.max(20, Number(p.count) || 100)), 'scrapePageAds.activeStatus': 'active' }),
  })
  const { data, error } = await service.from('lead_hunter_runs').insert({
    segment, city: '', keywords, apify_run_id: run.data.id, dataset_id: run.data.defaultDatasetId, created_by: userId,
  }).select('id').single()
  if (error) throw error
  return data.id
}

async function pollRun(service: SupabaseClient, token: string, runId: string) {
  const { data: run } = await service.from('lead_hunter_runs').select('*').eq('id', runId).maybeSingle()
  if (!run) throw new Error('run_not_found')
  if (run.status !== 'running') return run
  const a = await apify(`/actor-runs/${run.apify_run_id}`, token)
  const st = a.data?.status
  if (['FAILED', 'ABORTED', 'TIMED-OUT'].includes(st)) {
    await service.from('lead_hunter_runs').update({ status: 'failed', error: `apify_${st}` }).eq('id', run.id)
    return { ...run, status: 'failed', error: `apify_${st}` }
  }
  if (st !== 'SUCCEEDED') return { ...run, phase: 'collecting' }

  const res = await fetch(`https://api.apify.com/v2/datasets/${run.dataset_id}/items?clean=1&offset=${run.processed}&limit=${run.segment === 'ai_interest' ? 300 : CHUNK}&token=${token}`)
  const total = Number(res.headers.get('x-apify-pagination-total') ?? run.total)
  const items = await res.json().catch(() => []) as any[]
  const r = run.segment === 'ai_interest'
    ? await importAds(service, run, items)
    : { ...(await importMaps(service, run, items)), competitors: 0 }
  const processed = run.segment === 'ai_interest' ? total : run.processed + items.length
  const patch = {
    processed, total, found: total,
    added: run.added + r.added, high: run.high + r.high, competitors: run.competitors + r.competitors,
    status: processed >= total || !items.length ? 'done' : 'running',
  }
  await service.from('lead_hunter_runs').update(patch).eq('id', run.id)
  return { ...run, ...patch, phase: 'enriching' }
}

/* ---------------- Email ---------------- */
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const fill = (s: string, l: any) => s.split('{name}').join(l.contact_name || 'حياك الله').split('{company}').join(l.company_name)

async function sendBulk(service: SupabaseClient, p: any, userId: string) {
  const key = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('LEAD_HUNTER_FROM_EMAIL')
  if (!key || !from) throw new Error('missing_email_config')
  const subject = String(p.subject || '').trim(), body = String(p.body || '').trim()
  if (!subject || !body) throw new Error('subject_and_body_required')
  const ids = (Array.isArray(p.lead_ids) ? p.lead_ids : []).slice(0, 100)
  const { data: leads } = await service.from('lead_hunter_leads').select('*').in('id', ids)
  const base = Deno.env.get('SUPABASE_URL')
  const results: { id: string; status: string; error?: string }[] = []
  for (const l of leads ?? []) {
    if (l.unsubscribed || !l.contact_email) {
      results.push({ id: l.id, status: 'skipped', error: l.unsubscribed ? 'unsubscribed' : 'no_email' })
      continue
    }
    const unsub = `${base}/functions/v1/lead-hunter?unsubscribe=${l.unsubscribe_token}`
    const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.8;color:#111">${esc(fill(body, l)).replace(/\n/g, '<br>')}</div>
<hr style="border:none;border-top:1px solid #ddd;margin:24px 0 8px"><div dir="rtl" style="font-size:12px;color:#888">ما تبغى توصلك رسائلنا؟ <a href="${unsub}">إلغاء الاشتراك</a></div>`
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from, to: [l.contact_email], subject: fill(subject, l), html,
        reply_to: Deno.env.get('LEAD_HUNTER_REPLY_TO') || undefined,
        headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      }),
    })
    const out = await r.json().catch(() => ({}))
    const ok = r.ok
    results.push({ id: l.id, status: ok ? 'sent' : 'failed', error: ok ? undefined : out?.message })
    await service.from('lead_hunter_emails').insert({
      lead_id: l.id, to_email: l.contact_email, subject: fill(subject, l), status: ok ? 'sent' : 'failed',
      provider_id: out?.id ?? null, error: ok ? null : String(out?.message ?? r.status), sent_by: userId,
    })
    if (ok) await service.from('lead_hunter_leads').update({ status: l.status === 'new' ? 'emailed' : l.status, last_emailed_at: new Date().toISOString() }).eq('id', l.id)
    await new Promise(res => setTimeout(res, 150)) // stays under the provider's rate limit
  }
  return results
}

async function draftEmail(p: any) {
  const sector = p.sector === 'real_estate' ? 'شركات ومكاتب العقار' : p.sector === 'health' ? 'العيادات ومراكز التجميل والمراكز الطبية' : 'الشركات'
  const angle = p.segment === 'ai_interest' ? 'العميل أبدى اهتمامًا بوكلاء الذكاء الاصطناعي في إعلاناته.' : ''
  const text = await claude(
    'You write short B2B cold emails in natural Saudi Arabic (Hijazi/Najdi neutral, polite, not salesy) for مدار (Madar), an AI-automation agency in Saudi Arabia. Reply with JSON only.',
    `اكتب إيميل أول تواصل موجّه لصاحب القرار (CEO / المالك / المدير العام) في ${sector} في جدة والرياض. ${angle}
مدار تقدّم: موظفة استقبال ذكية بالصوت وواتساب ترد 24/7، تحجز المواعيد، تتابع العملاء، وتربط مع CRM.
الشروط: أقل من 110 كلمة، افتح بـ {name} وحط {company} مرة وحدة، فايدة واحدة واضحة بالأرقام إن أمكن، واختم بطلب مكالمة 15 دقيقة. بدون مبالغة ولا إيموجي.
أرجع: {"subject":"...","body":"..."}`, 800)
  if (!text) throw new Error('missing_anthropic_key')
  return parseJson(text, { subject: '', body: text })
}

/* ---------------- Server ---------------- */
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const url = new URL(req.url)
  const supabaseUrl = Deno.env.get('SUPABASE_URL'), serviceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRole) return json({ error: 'missing_server_config' }, 500)
  const service = createClient(supabaseUrl, serviceRole, { auth: { persistSession: false, autoRefreshToken: false } })

  // Public unsubscribe link.
  const unsub = url.searchParams.get('unsubscribe')
  if (unsub) {
    if (/^[0-9a-f-]{36}$/i.test(unsub)) await service.from('lead_hunter_leads').update({ unsubscribed: true }).eq('unsubscribe_token', unsub)
    return new Response('<!doctype html><meta charset="utf-8"><body dir="rtl" style="font-family:Tahoma;padding:40px;text-align:center"><h2>تم إلغاء اشتراكك</h2><p>ما راح توصلك رسائل منا بعد اليوم.</p></body>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
  }

  // Apollo phone-reveal webhook.
  const phoneLead = url.searchParams.get('apollo_phone')
  if (phoneLead) {
    const secret = Deno.env.get('LEAD_HUNTER_WEBHOOK_SECRET')
    if (!secret || url.searchParams.get('k') !== secret) return json({ error: 'forbidden' }, 403)
    const body = await req.json().catch(() => ({}))
    const nums = (body.people ?? [body.person ?? {}]).flatMap((p: any) => p.phone_numbers ?? [])
    const best = nums.map((n: any) => normalizeSaudiPhone(n.sanitized_number || n.raw_number)).find((n: any) => n?.isMobile)
      ?? nums.map((n: any) => normalizeSaudiPhone(n.sanitized_number || n.raw_number)).find(Boolean)
    if (best) await service.from('lead_hunter_leads').update({ contact_phone: best.phone, phone_type: 'management', priority: 'high' })
      .eq('id', phoneLead).eq('is_decision_maker', true)
    return json({ ok: true })
  }

  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const jwt = (req.headers.get('Authorization') || '').replace('Bearer ', '')
  const { data: u } = await service.auth.getUser(jwt)
  if (!u?.user) return json({ error: 'invalid_auth' }, 401)
  const { data: profile } = await service.from('users').select('role').eq('id', u.user.id).maybeSingle()
  if (profile?.role !== 'admin') return json({ error: 'forbidden' }, 403)

  const p = await req.json().catch(() => ({}))
  const apifyToken = Deno.env.get('APIFY_TOKEN') ?? ''
  try {
    switch (p.action) {
      case 'status':
        return json({
          ok: true, model: MODEL,
          keys: {
            apify: !!apifyToken, apollo: !!Deno.env.get('APOLLO_API_KEY'), hunter: !!Deno.env.get('HUNTER_API_KEY'),
            anthropic: !!Deno.env.get('ANTHROPIC_API_KEY'), email: !!(Deno.env.get('RESEND_API_KEY') && Deno.env.get('LEAD_HUNTER_FROM_EMAIL')),
            phone_reveal: !!Deno.env.get('LEAD_HUNTER_WEBHOOK_SECRET'),
          },
          default_keywords: DEFAULT_AI_KEYWORDS,
        })
      case 'start':
        if (!apifyToken) return json({ error: 'missing_apify_token' }, 500)
        return json({ ok: true, run_id: await startRun(service, apifyToken, p, u.user.id) })
      case 'poll':
        return json({ ok: true, run: await pollRun(service, apifyToken, String(p.run_id)) })
      case 'draft':
        return json({ ok: true, ...(await draftEmail(p)) })
      case 'send':
        return json({ ok: true, results: await sendBulk(service, p, u.user.id) })
      default:
        return json({ error: 'unknown_action' }, 400)
    }
  } catch (e) {
    return json({ error: 'lead_hunter_failed', details: (e as Error).message }, 500)
  }
})
