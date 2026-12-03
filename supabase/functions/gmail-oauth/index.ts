// Gmail linked to a company through Google's OAuth, and the mailbox operations the dashboard's email inbox needs.
//   GET  ?code=...&state=...        Google's redirect back: stores the tokens, then sends the browser to the dashboard.
//   POST { op: 'start', origin }    -> { url }  the Google consent address to open
//   POST { op: 'list', account_id, page_token? }            -> the latest inbox messages (sender, subject, date, snippet)
//   POST { op: 'message', account_id, id }                  -> one message with its text
//   POST { op: 'reply', account_id, id, text }              -> sends a reply inside the same thread
//   POST { op: 'disconnect', account_id }                   -> revokes the link and deletes the tokens
// Secrets: GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET. Redirect address to add in the Google app:
//   <SUPABASE_URL>/functions/v1/gmail-oauth
// Deploy with --no-verify-jwt: Google's redirect carries no Supabase JWT. The POST operations check the user themselves.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send']
const ORIGINS = ['https://madar.software', 'https://www.madar.software', 'http://localhost:5179', 'http://localhost:5173']
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me'

const b64u = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
async function hmac(secret: string, data: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64u(new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data))))
}
function same(a: string, b: string) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

async function google(path: string, token: string, init: RequestInit = {}) {
  const res = await fetch(`${GMAIL}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } })
  const text = await res.text()
  if (!res.ok) throw new Error(`gmail ${res.status}`)
  return text ? JSON.parse(text) : null
}

const header = (msg: { payload?: { headers?: { name: string; value: string }[] } }, name: string) =>
  msg?.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? ''

// deno-lint-ignore no-explicit-any
function bodyText(part: any): string {
  if (!part) return ''
  const decode = (d: string) => new TextDecoder().decode(unb64u(d))
  if (part.mimeType === 'text/plain' && part.body?.data) return decode(part.body.data)
  for (const p of part.parts ?? []) { const t = bodyText(p); if (t) return t }
  if (part.mimeType === 'text/html' && part.body?.data) return decode(part.body.data).replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim()
  return ''
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const clientId = Deno.env.get('GOOGLE_OAUTH_CLIENT_ID')?.trim()
  const clientSecret = Deno.env.get('GOOGLE_OAUTH_CLIENT_SECRET')?.trim()
  if (!url || !serviceKey || !anonKey) return json({ error: 'server misconfigured' }, 500)
  const redirectUri = `${url}/functions/v1/gmail-oauth`
  const db = createClient(url, serviceKey, { auth: { persistSession: false } })

  // ---- Google sends the browser back here with a code ----
  if (req.method === 'GET') {
    const q = new URL(req.url).searchParams
    const [payload, sig] = String(q.get('state') ?? '').split('.')
    let st: { c: string; u: string; o: string; t: number } | null = null
    try { if (payload && sig && same(sig, await hmac(serviceKey, payload))) st = JSON.parse(new TextDecoder().decode(unb64u(payload))) } catch { st = null }
    const back = (origin: string | undefined, query: string) => Response.redirect(`${origin && ORIGINS.includes(origin) ? origin : ORIGINS[0]}/dashboard/email-inbox?${query}`, 302)
    if (!st || Date.now() - st.t > 15 * 60_000) return back(undefined, 'error=expired')
    if (q.get('error') || !q.get('code')) return back(st.o, 'error=denied')
    if (!clientId || !clientSecret) return back(st.o, 'error=not_configured')
    const tok = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: String(q.get('code')), client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
    }).then((r) => r.json()).catch(() => null)
    if (!tok?.access_token) return back(st.o, 'error=token')
    if (!String(tok.scope ?? '').includes('gmail.readonly')) return back(st.o, 'error=scope')
    const info = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', { headers: { Authorization: `Bearer ${tok.access_token}` } }).then((r) => r.json()).catch(() => null)
    const email = String(info?.email ?? '').toLowerCase()
    if (!email) return back(st.o, 'error=token')
    const { data: acc, error } = await db.from('email_accounts')
      .upsert({ company_id: st.c, provider: 'google', email, status: 'connected', connected_by: st.u, updated_at: new Date().toISOString() }, { onConflict: 'company_id,provider,email' })
      .select('id').single()
    if (error || !acc) return back(st.o, 'error=save')
    // Google only returns a refresh token on the first consent; keep the one we already have otherwise.
    const { data: old } = await db.from('email_account_tokens').select('refresh_token').eq('account_id', acc.id).maybeSingle()
    const refresh = tok.refresh_token ?? old?.refresh_token
    if (!refresh) return back(st.o, 'error=no_refresh')
    await db.from('email_account_tokens').upsert({
      account_id: acc.id, access_token: tok.access_token, refresh_token: refresh,
      expires_at: new Date(Date.now() + (Number(tok.expires_in) || 3600) * 1000).toISOString(), scope: tok.scope, updated_at: new Date().toISOString(),
    })
    return back(st.o, 'connected=1')
  }

  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)

  // ---- The signed-in user: a member of a company with access to conversations ----
  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
  const { data: u } = await asUser.auth.getUser()
  const uid = u?.user?.id
  const { data: companyId } = await asUser.rpc('get_my_clinic_company_id')
  if (!uid || !companyId) return json({ error: 'unauthorized' }, 401)
  const { data: owned } = await db.from('companies').select('id').eq('id', companyId).eq('auth_user_id', uid).maybeSingle()
  if (!owned) {
    const { data: me } = await db.from('company_users').select('role, permissions').eq('company_id', companyId).eq('auth_user_id', uid).maybeSingle()
    const keys = (Array.isArray(me?.permissions) ? me.permissions as unknown[] : []).filter((p): p is string => typeof p === 'string' && p.includes('.'))
    if (!(keys.length > 0 ? keys.includes('conversations.view') : me?.role === 'manager')) return json({ error: 'forbidden' }, 403)
  }

  const body = await req.json().catch(() => ({}))
  const op = String(body?.op ?? '')
  const ID = /^[A-Za-z0-9_-]{6,64}$/

  if (op === 'start') {
    if (!clientId || !clientSecret) return json({ error: 'not_configured' }, 503)
    const origin = String(body?.origin ?? '')
    const payload = b64u(new TextEncoder().encode(JSON.stringify({ c: companyId, u: uid, o: ORIGINS.includes(origin) ? origin : ORIGINS[0], t: Date.now() })))
    const state = `${payload}.${await hmac(serviceKey, payload)}`
    const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth')
    auth.search = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state }).toString()
    return json({ url: auth.toString() })
  }

  // Every other operation works on one of this company's linked mailboxes.
  const accountId = String(body?.account_id ?? '')
  if (!ID.test(accountId) && !/^[0-9a-f-]{36}$/.test(accountId)) return json({ error: 'not found' }, 404)
  const { data: account } = await db.from('email_accounts').select('id, email').eq('id', accountId).eq('company_id', companyId).maybeSingle()
  if (!account) return json({ error: 'not found' }, 404)
  const { data: tk } = await db.from('email_account_tokens').select('access_token, refresh_token, expires_at').eq('account_id', account.id).maybeSingle()
  if (!tk) return json({ error: 'needs_reconnect' }, 409)

  if (op === 'disconnect') {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tk.refresh_token)}`, { method: 'POST' }).catch(() => null)
    await db.from('email_accounts').delete().eq('id', account.id)
    return json({ ok: true })
  }

  // A usable access token: the stored one while it lasts, otherwise a fresh one from the refresh token.
  let access = tk.access_token as string | null
  if (!access || !tk.expires_at || new Date(tk.expires_at).getTime() < Date.now() + 60_000) {
    if (!clientId || !clientSecret) return json({ error: 'not_configured' }, 503)
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: tk.refresh_token, grant_type: 'refresh_token' }),
    }).then((x) => x.json()).catch(() => null)
    if (!r?.access_token) {
      await db.from('email_accounts').update({ status: 'needs_reconnect', updated_at: new Date().toISOString() }).eq('id', account.id)
      return json({ error: 'needs_reconnect' }, 409)
    }
    access = r.access_token
    await db.from('email_account_tokens').update({ access_token: access, expires_at: new Date(Date.now() + (Number(r.expires_in) || 3600) * 1000).toISOString(), updated_at: new Date().toISOString() }).eq('account_id', account.id)
  }

  try {
    if (op === 'list') {
      const pt = String(body?.page_token ?? '')
      const page = await google(`/messages?labelIds=INBOX&maxResults=25${/^[A-Za-z0-9_-]+$/.test(pt) ? `&pageToken=${pt}` : ''}`, access as string)
      const items = await Promise.all(((page?.messages ?? []) as { id: string }[]).map(async (m) => {
        const g = await google(`/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`, access as string)
        return { id: m.id, thread_id: g.threadId, from: header(g, 'From'), subject: header(g, 'Subject'), date: header(g, 'Date'), snippet: g.snippet ?? '', unread: (g.labelIds ?? []).includes('UNREAD') }
      }))
      return json({ email: account.email, messages: items, next_page_token: page?.nextPageToken ?? null })
    }
    if (op === 'message') {
      const id = String(body?.id ?? '')
      if (!ID.test(id)) return json({ error: 'not found' }, 404)
      const g = await google(`/messages/${id}?format=full`, access as string)
      return json({ id, thread_id: g.threadId, from: header(g, 'From'), to: header(g, 'To'), subject: header(g, 'Subject'), date: header(g, 'Date'), text: bodyText(g.payload).slice(0, 20_000) })
    }
    if (op === 'reply') {
      const id = String(body?.id ?? '')
      const text = String(body?.text ?? '').trim()
      if (!ID.test(id) || !text || text.length > 10_000) return json({ error: 'bad request' }, 400)
      const g = await google(`/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Reply-To&metadataHeaders=Subject&metadataHeaders=Message-ID&metadataHeaders=References`, access as string)
      const to = (header(g, 'Reply-To') || header(g, 'From')).replace(/[\r\n]/g, ' ')
      const subject = header(g, 'Subject').replace(/[\r\n]/g, ' ')
      const mid = header(g, 'Message-ID').replace(/[\r\n]/g, ' ')
      const refs = `${header(g, 'References')} ${mid}`.trim().replace(/[\r\n]/g, ' ')
      const encSubject = `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(/^re:/i.test(subject) ? subject : `Re: ${subject}`)))}?=`
      const mime = [`To: ${to}`, `Subject: ${encSubject}`, ...(mid ? [`In-Reply-To: ${mid}`, `References: ${refs}`] : []), 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
        btoa(String.fromCharCode(...new TextEncoder().encode(text)))].join('\r\n')
      await google('/messages/send', access as string, { method: 'POST', body: JSON.stringify({ raw: b64u(new TextEncoder().encode(mime)), threadId: g.threadId }) })
      return json({ ok: true })
    }
    return json({ error: 'unknown op' }, 400)
  } catch (e) {
    return json({ error: 'upstream error', status: e instanceof Error ? e.message : '' }, 502)
  }
})
