// Agent management on the voice platform for the dashboard's agents page.
//   POST { op, ...args }  with the signed-in user's JWT. Deploy with JWT verification ON.
//   voices                         -> the voices an agent can use
//   create { fields }              -> new agent, linked to the caller's company in agent_links
//   update { agent_id, fields }    -> reads the agent, applies the edited fields, writes it back whole
//   copy   { agent_id }            -> a copy named «نسخة من …», linked to the same company
//   delete { agent_id }            -> deletes the agent and its link (irreversible; the page confirms first)
//   fields { agent_id }            -> the agent's variable names and analysis fields, for follow-ups
//   followup_hook { agent_id }     -> sets the agent's post-analysis callback to nabrah-followup
// Company users reach only agents linked to their company; admins reach every agent.
// The API key is the NABRAH_API_KEY function secret and never leaves the server.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { followupSecret } from '../_shared/followup.ts'

const API = 'https://api.nabrah.ai/api/ext'
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const ID = /^[A-Za-z0-9-]{8,64}$/

// Fields the editor may set. Anything else in the request is dropped.
const EDITABLE = new Set([
  'name', 'agent_type', 'voice_id', 'languages', 'language_mode', 'start_first', 'allow_interruptions',
  'first_sentence', 'who_are_you', 'goal', 'steps', 'stack', 'speech_speed', 'max_call_duration', 'support_data',
  'background_ambient', 'background_ambient_volume', 'thinking_sound', 'thinking_sound_volume',
  'enable_tags', 'tags', 'tags_prompt', 'enable_ticket_creation', 'ticket_prompt',
  'tool_ids', 'analysis_group_ids', 'knowledge_base_ids', 'variables',
  'pre_call_callback', 'post_call_callback', 'post_analysis_callback',
])
// Read-only fields the platform returns that must not be sent back.
const READ_ONLY = ['agent_id', 'project_id', 'created_by_email', 'created_at', 'last_update', 'tools', 'system_tools', 'analysis_groups', 'knowledge_bases', 'voice_object', 'version']

function pick(fields: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (fields && typeof fields === 'object') for (const [k, v] of Object.entries(fields as Record<string, unknown>)) if (EDITABLE.has(k)) out[k] = v
  return out
}

/** The agent as the platform returned it, turned into a body it accepts back: ids for links, no read-only fields. */
function toBody(agent: Record<string, unknown>): Record<string, unknown> {
  const body: Record<string, unknown> = { ...agent }
  const ids = (list: unknown) => Array.isArray(list) ? list.map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>).id ?? (x as Record<string, unknown>).tool_id ?? (x as Record<string, unknown>).analysis_group_id ?? (x as Record<string, unknown>).kb_id : x)).filter(Boolean) : undefined
  if (body.tool_ids === undefined) body.tool_ids = ids(agent.tools) ?? []
  if (body.analysis_group_ids === undefined) body.analysis_group_ids = ids(agent.analysis_groups) ?? []
  if (body.knowledge_base_ids === undefined && agent.knowledge_bases !== undefined) body.knowledge_base_ids = ids(agent.knowledge_bases) ?? []
  for (const k of READ_ONLY) delete body[k]
  return body
}

async function nabrah(path: string, key: string, init: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, { ...init, headers: { 'X-API-Key': key, 'Content-Type': 'application/json' } })
  const text = await res.text()
  if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : null
}

/** A paid plan that is still running (same rule as the dashboard and the call functions). */
async function isSubscribed(db: ReturnType<typeof createClient>, companyId: string | null): Promise<boolean> {
  if (!companyId) return false
  const { data } = await db.from('companies').select('status, subscription_status, subscription_start_date, subscription_end_date').eq('id', companyId).maybeSingle()
  return Boolean(data && data.status !== 'trial' && data.subscription_status === 'active' && data.subscription_start_date && data.subscription_end_date && data.subscription_end_date >= new Date().toISOString().slice(0, 10))
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)

  const key = Deno.env.get('NABRAH_API_KEY')?.trim()
  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!key || !url || !serviceKey || !anonKey) return json({ error: 'server misconfigured' }, 500)

  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
  const [{ data: companyId }, { data: isAdmin }] = await Promise.all([asUser.rpc('get_my_clinic_company_id'), asUser.rpc('is_admin')])
  const admin = isAdmin === true
  if (!companyId && !admin) return json({ error: 'unauthorized' }, 401)

  const body = await req.json().catch(() => ({}))
  const op = String(body?.op ?? '')
  const db = createClient(url, serviceKey, { auth: { persistSession: false } })

  // Same rule as the page: the account owner, or a member whose permissions include agent.settings
  // (saved keys win; with none saved, only the manager preset has it).
  if (!admin) {
    const { data: u } = await asUser.auth.getUser()
    const uid = u?.user?.id
    if (!uid) return json({ error: 'unauthorized' }, 401)
    const { data: owned } = await db.from('companies').select('id').eq('id', companyId).eq('auth_user_id', uid).maybeSingle()
    if (!owned) {
      const { data: me } = await db.from('company_users').select('role, permissions').eq('company_id', companyId).eq('auth_user_id', uid).maybeSingle()
      const keys = (Array.isArray(me?.permissions) ? me.permissions as unknown[] : []).filter((p): p is string => typeof p === 'string' && p.includes('.'))
      const allowed = keys.length > 0 ? keys.includes('agent.settings') : me?.role === 'manager'
      if (!allowed) return json({ error: 'forbidden' }, 403)
    }
  }

  async function linkedCompany(agentId: string): Promise<string | null> {
    const { data } = await db.from('agent_links').select('company_id').eq('provider', 'nabrah').eq('agent_id', agentId).maybeSingle()
    return data?.company_id ?? null
  }
  async function mayUse(agentId: string) {
    if (!ID.test(agentId)) return false
    if (admin) return true
    return (await linkedCompany(agentId)) === companyId
  }

  /** Points the agent's post-analysis callback at nabrah-followup (it counts live usage and sends follow-ups). */
  async function ensureHook(agentId: string, owner: string): Promise<boolean> {
    const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
    if (!secret) return false
    const value = await followupSecret(secret, owner)
    const current = await nabrah(`/agent/${agentId}`, key as string)
    const hook = `${url}/functions/v1/nabrah-followup`
    const cb = current?.post_analysis_callback
    if (cb?.url === hook && Array.isArray(cb.parameters) && cb.parameters.some((p: { value?: string }) => p?.value === value)) return true
    const next = { ...toBody(current ?? {}), post_analysis_callback: { url: hook, parameters: [{ name: 'X-Madar-Secret', location: 'header', data_type: 'string', value }] } }
    await nabrah(`/agent/${agentId}`, key as string, { method: 'PUT', body: JSON.stringify(next) })
    return true
  }

  try {
    if (op === 'voices') return json({ voices: await nabrah('/agent/voices', key) })

    if (op === 'create') {
      if (!admin && !(await isSubscribed(db, companyId))) return json({ error: 'subscription_required' }, 402)
      const fields = pick(body?.fields)
      if (!String(fields.name ?? '').trim()) return json({ error: 'name required' }, 400)
      const created = await nabrah('/agent', key, { method: 'POST', body: JSON.stringify({ agent_type: 'basic', stack: 'latest', languages: ['ar'], ...fields }) })
      if (companyId && created?.agent_id) {
        await db.from('agent_links').insert({ provider: 'nabrah', agent_id: String(created.agent_id), company_id: companyId, label: String(fields.name).slice(0, 80) })
        // So every call of a company's agent moves its usage the moment it is analysed.
        await ensureHook(String(created.agent_id), companyId).catch(() => null)
      }
      return json({ agent: created })
    }

    const agentId = String(body?.agent_id ?? '')
    if (!(await mayUse(agentId))) return json({ error: 'not found' }, 404)

    if (op === 'update') {
      const current = await nabrah(`/agent/${agentId}`, key)
      const next = { ...toBody(current ?? {}), ...pick(body?.fields) }
      const saved = await nabrah(`/agent/${agentId}`, key, { method: 'PUT', body: JSON.stringify(next) })
      if (typeof next.name === 'string') await db.from('agent_links').update({ label: next.name.slice(0, 80) }).eq('provider', 'nabrah').eq('agent_id', agentId)
      return json({ agent: saved })
    }

    if (op === 'fields') {
      // What a follow-up can use: the agent's variables and the fields of its linked analysis groups.
      const agent = await nabrah(`/agent/${agentId}`, key)
      const variables = (Array.isArray(agent?.variables) ? agent.variables : []).map((v: { name?: string }) => String(v?.name ?? '')).filter(Boolean)
      const groups = Array.isArray(agent?.analysis_groups) ? agent.analysis_groups as { id?: string; analysis_group_id?: string }[] : []
      const analysis: { name: string; type: string; group: string }[] = []
      for (const g of groups) {
        const gid = String(g?.id ?? g?.analysis_group_id ?? '')
        if (!ID.test(gid)) continue
        const full = await nabrah(`/analysis/${gid}`, key).catch(() => null)
        for (const c of Array.isArray(full?.data_collections) ? full.data_collections : []) analysis.push({ name: String(c?.name ?? ''), type: String(c?.type ?? ''), group: String(full?.name ?? '') })
      }
      return json({ variables, analysis: analysis.filter((f) => f.name) })
    }

    if (op === 'followup_hook') {
      // Points the agent's post-analysis callback at nabrah-followup. This replaces any callback set before.
      const owner = await linkedCompany(agentId)
      if (!owner) return json({ error: 'agent not linked' }, 409)
      if (!(await ensureHook(agentId, owner))) return json({ error: 'server misconfigured' }, 500)
      return json({ ok: true })
    }

    if (op === 'copy') {
      if (!admin && !(await isSubscribed(db, companyId))) return json({ error: 'subscription_required' }, 402)
      const current = await nabrah(`/agent/${agentId}`, key)
      const copyBody = { ...toBody(current ?? {}), name: `نسخة من ${String(current?.name ?? '')}`.slice(0, 120) }
      const created = await nabrah('/agent', key, { method: 'POST', body: JSON.stringify(copyBody) })
      const owner = (await linkedCompany(agentId)) ?? companyId
      if (owner && created?.agent_id) await db.from('agent_links').insert({ provider: 'nabrah', agent_id: String(created.agent_id), company_id: owner, label: String(copyBody.name).slice(0, 80) })
      return json({ agent: created })
    }

    if (op === 'delete') {
      if (body?.confirm !== true) return json({ error: 'confirm required' }, 400)
      await nabrah(`/agent/${agentId}`, key, { method: 'DELETE' })
      await db.from('agent_links').delete().eq('provider', 'nabrah').eq('agent_id', agentId)
      return json({ deleted: true })
    }

    return json({ error: 'unknown op' }, 400)
  } catch (e) {
    return json({ error: 'upstream error', status: e instanceof Error ? e.message.slice(0, 200) : '' }, 502)
  }
})
