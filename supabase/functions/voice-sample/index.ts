// A short spoken sample of one of the platform's voices, so a customer can listen before choosing a voice for an agent.
//   GET ?voice=<voice id>  ->  audio/mpeg
// Only the voices listed below are served. A sample is generated once (a single TTS call), kept in the public
// «voice-samples» storage bucket, and every later listen reads the stored file: listening never costs more credit.
// Deploy with --no-verify-jwt: the dashboard plays it in an <audio> element.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// The voices customers can sample. Keep in step with src/dashboard/pages/Voices.tsx.
const VOICES = new Set([
  '01a1f524-aee2-7e2e-9a31-046fa34cc625', // سارة
  '01a1f523-277b-747f-804c-13f7f68f5735', // محمد
  '01a20121-e23f-7482-9418-3376514241d2', // نورة
  '01a1f524-16b2-7f18-9250-03de3b78bc30', // فهد
])
const TEXT = 'هلا والله، معك وكيلك من مدار. كيف أقدر أساعدك اليوم؟'
const BUCKET = 'voice-samples'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405)

  const voice = new URL(req.url).searchParams.get('voice') ?? ''
  if (!VOICES.has(voice)) return json({ error: 'not found' }, 404)

  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const apiKey = Deno.env.get('NABRAH_API_KEY')?.trim()
  if (!url || !serviceKey || !apiKey) return json({ error: 'server misconfigured' }, 500)
  const db = createClient(url, serviceKey, { auth: { persistSession: false } })

  const audio = (bytes: ArrayBuffer | Uint8Array) => new Response(bytes, {
    status: 200,
    headers: { ...cors, 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000, immutable' },
  })

  // 1) a stored sample
  const stored = await db.storage.from(BUCKET).download(`${voice}.mp3`)
  if (stored.data) return audio(await stored.data.arrayBuffer())

  // 2) generate once, store, return
  try {
    const res = await fetch('https://api.nabrah.ai/api/ext/tts/generations', {
      method: 'POST',
      headers: { 'X-API-Key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'nabrah_tts_v1', voice, input: TEXT, response_format: 'mp3' }),
    })
    if (!res.ok) return json({ error: 'could not generate' }, 502)
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.length < 1000) return json({ error: 'could not generate' }, 502)
    // The bucket may not exist the first time.
    await db.storage.createBucket(BUCKET, { public: false }).catch(() => undefined)
    await db.storage.from(BUCKET).upload(`${voice}.mp3`, bytes, { contentType: 'audio/mpeg', upsert: true })
    return audio(bytes)
  } catch {
    return json({ error: 'could not generate' }, 502)
  }
})
