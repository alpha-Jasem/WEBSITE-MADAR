// Social studio brain. Admin only. Writes a varied batch of Madar marketing posts (X, Instagram, LinkedIn, TikTok, Snapchat)
// and stores them as drafts in social_posts. It never publishes anything.
// Honesty rules baked into the prompt: no invented customers, testimonials or statistics. A post that needs a real number or
// a real customer says so in `needs_real_data`, and a post that needs a picture says exactly what to shoot in `image_brief`.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const PLATFORMS = ['x', 'instagram', 'linkedin', 'tiktok', 'snapchat'] as const
type Platform = typeof PLATFORMS[number]

const PLATFORM_RULES: Record<Platform, string> = {
  x: 'X (تويتر): تغريدة واحدة حتى 270 حرفًا، أو سلسلة (thread) من 4 إلى 7 تغريدات مفصولة بسطر فارغ ويبدأ كل جزء برقمه. فكرة واحدة، جملة أولى قوية، بدون حشو. هاشتاقان كحد أقصى.',
  instagram: 'إنستغرام: صيغ ممكنة: صورة واحدة، كاروسيل (اكتب نص كل شريحة بعنوان «شريحة 1:» ...)، ريلز (اكتب سيناريو مشاهد مع النص المنطوق)، ستوري. كابشن قصير في أول سطرين ثم تفصيل. 5 إلى 8 هاشتاقات.',
  linkedin: 'لينكدإن: لهجة مهنية قريبة وغير جامدة. سطر أول يوقف التمرير، فقرات قصيرة، أو كاروسيل مستند، أو استطلاع رأي. من 600 إلى 1200 حرف. 3 هاشتاقات كحد أقصى.',
  tiktok: 'تيك توك: سيناريو فيديو من 15 إلى 40 ثانية: الخطاف في أول 3 ثوانٍ، ثم المشاهد، ثم دعوة للتصرف. اكتب النص المنطوق والمشاهد. هاشتاقات شائعة وقليلة.',
  snapchat: 'سناب شات: سلسلة سنابات قصيرة (3 إلى 5) بنص قصير على الشاشة وصيغة محادثة عفوية.',
}

const PILLARS: Record<string, string> = {
  educate: 'توعوي: معلومة أو نصيحة عملية عن أتمتة خدمة العملاء أو الحجز أو الرد السريع',
  pain: 'ألم العميل: مشهد واقعي من حياة صاحب النشاط (رسائل ما انردّ عليها، موعد فاتك، عميل راح لمنافس)',
  demo: 'عرض المنتج: كيف يشتغل وكيل مدار خطوة بخطوة، أو لقطة من لوحة التحكم',
  myth: 'تفنيد فكرة خاطئة: «الذكاء الاصطناعي بيستبدل موظفيني» وأمثالها',
  behind: 'خلف الكواليس: كيف نبني ونجرب ونحسّن (بدون ادعاءات عن عملاء حقيقيين)',
  engage: 'تفاعلي: سؤال أو استطلاع أو «اختر الأفضل» يستفز الرد',
  offer: 'عرض أو دعوة مباشرة لتجربة أو حجز عرض توضيحي',
  proof: 'إثبات: نتيجة أو شهادة عميل. لا تؤلّفها أبدًا؛ اترك مكانها واضحًا واكتب في needs_real_data ما يلزم من المالك',
  trend: 'ربط بمناسبة أو موسم أو خبر في السوق السعودي (رمضان، اليوم الوطني، موسم الصيف، إلخ)',
}

const BRAND = `مدار (madar.software): وكالة أتمتة بالذكاء الاصطناعي في السعودية. منتجنا الرئيسي وكلاء ذكاء اصطناعي يردون على عملاء النشاط في واتساب والمكالمات والموقع على مدار الساعة، يجاوبون الأسئلة المتكررة، يحجزون المواعيد، ويحوّلون العميل لموظف عند الحاجة، مع لوحة تحكم وCRM وتقارير. القطاعات: عيادات وأسنان، عقارات، مطاعم، متاجر إلكترونية. الباقات: ابتدائي 299 ر.س/شهر، نمو 799 ر.س/شهر، مؤسسي 1,999 ر.س/شهر. الجمهور: أصحاب الأنشطة ومديرو التسويق في السعودية. اللهجة: عربية بيضاء قريبة من اللهجة السعودية، واثقة وبسيطة، بدون مبالغة.`

const SYSTEM = `أنت مدير محتوى سوشيال ميديا لشركة سعودية. هدفك الوحيد جلب عملاء محتملين حقيقيين لها.
${BRAND}
قواعد صارمة:
- لا تؤلّف عملاء أو أسماء شركات أو شهادات أو أرقام أو نسب نجاح. أي رقم أو قصة لازم تكون مذكورة أعلاه أو يزوّدك بها المالك. إن احتجت دليلًا حقيقيًا فاكتب في needs_real_data بالضبط ما تحتاجه (مثل «نسبة الحجوزات من عميل حقيقي بموافقته»)، وضع في النص علامة [املأ: ...] مكانه.
- نوّع بشدة: كل منشور بزاوية وافتتاحية وصيغة مختلفة، ولا تكرر نفس الافتتاحية أو نفس الجملة الختامية. وزّع المحاور المطلوبة على المنشورات.
- كل منشور له خطاف قوي في أول سطر ودعوة واضحة للتصرف (cta) مناسبة للمنصة (رسالة خاصة، رابط في البايو، حجز عرض، تعليق بكلمة).
- حدد image_needed=true فقط حين تحتاج صورة أو فيديو فعليًا، وفي image_brief صف بالضبط ما يُصوَّر أو يُصمَّم (المشهد، النص على الصورة، المقاس)، بحيث ينفذه شخص بدون أسئلة. إن كان المنشور نصيًا فقط فاجعلها false.
- لا تكتب وعودًا طبية أو قانونية أو ضمانات أرباح.
أخرج JSON فقط بهذا الشكل: {"posts":[{"platform":"x|instagram|linkedin|tiktok|snapchat","format":"...","pillar":"...","title":"عنوان داخلي قصير","body":"النص الكامل جاهز للنسخ","hashtags":["..."],"cta":"...","image_needed":true|false,"image_brief":"...","needs_real_data":"..."}]}`

async function chat(key: string, model: string, messages: Record<string, unknown>[]) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, response_format: { type: 'json_object' }, max_completion_tokens: 6000 }),
    signal: AbortSignal.timeout(110000),
  })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(String(out?.error?.message ?? res.status).slice(0, 200))
  return String(out?.choices?.[0]?.message?.content ?? '')
}

const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n)

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  const token = (req.headers.get('Authorization') || '').replace('Bearer ', '')
  if (!token) return json({ error: 'missing_auth' }, 401)
  const { data: u } = await service.auth.getUser(token)
  if (!u.user) return json({ error: 'invalid_auth' }, 401)
  const { data: me } = await service.from('users').select('role').eq('id', u.user.id).maybeSingle()
  if (me?.role !== 'admin') return json({ error: 'forbidden' }, 403)

  const key = Deno.env.get('OPENAI_API_KEY')
  if (!key) return json({ error: 'no_model_key' }, 200)
  const model = Deno.env.get('OPENAI_MODEL') || 'gpt-4o-mini'

  const body = await req.json().catch(() => ({}))
  const platforms: Platform[] = (Array.isArray(body.platforms) ? body.platforms : []).filter((p: string): p is Platform => (PLATFORMS as readonly string[]).includes(p))
  if (platforms.length === 0) return json({ error: 'no_platforms' }, 400)
  const perPlatform = Math.min(Math.max(Number(body.per_platform) || 3, 1), 7)
  const pillars: string[] = (Array.isArray(body.pillars) ? body.pillars : []).filter((p: string) => p in PILLARS)
  const usePillars = pillars.length ? pillars : Object.keys(PILLARS)
  const sector = clip(body.sector, 120)
  const focus = clip(body.focus, 400)

  // Recent posts so a new batch does not repeat what is already written.
  const { data: recent } = await service.from('social_posts').select('title').order('created_at', { ascending: false }).limit(30)
  const avoid = (recent ?? []).map(r => r.title).filter(Boolean).join(' | ')

  const brief = `اكتب ${perPlatform} منشورات لكل منصة من: ${platforms.join('، ')}. المجموع ${perPlatform * platforms.length}.
قواعد كل منصة:
${platforms.map(p => `- ${PLATFORM_RULES[p]}`).join('\n')}
المحاور المسموحة (وزّعها ولا تكرر محورًا في نفس المنصة إن أمكن): ${usePillars.map(p => `${p} = ${PILLARS[p]}`).join(' ؛ ')}
${sector ? `ركّز على قطاع: ${sector}.` : 'نوّع القطاعات (عيادات، عقارات، مطاعم، متاجر).'}
${focus ? `توجيه من المالك لهذه الدفعة: ${focus}` : ''}
${avoid ? `عناوين منشورات سابقة لا تكررها: ${avoid}` : ''}
قيمة pillar يجب أن تكون واحدة من: ${Object.keys(PILLARS).join(', ')}.`

  let raw = ''
  try {
    raw = await chat(key, model, [{ role: 'system', content: SYSTEM }, { role: 'user', content: brief }])
  } catch (e) {
    return json({ error: 'model_error', detail: (e as Error).message }, 200)
  }

  let parsed: { posts?: Record<string, unknown>[] } = {}
  try { parsed = JSON.parse(raw) } catch { return json({ error: 'bad_model_output' }, 200) }

  const batch = crypto.randomUUID()
  const rows = (parsed.posts ?? [])
    .filter(p => (PLATFORMS as readonly string[]).includes(String(p.platform)) && clip(p.body, 5000))
    .map(p => {
      const needsImage = p.image_needed === true && clip(p.image_brief, 1200).length > 0
      return {
        platform: String(p.platform),
        format: clip(p.format, 60) || 'post',
        pillar: String(p.pillar) in PILLARS ? String(p.pillar) : 'educate',
        title: clip(p.title, 200),
        body: clip(p.body, 5000),
        hashtags: (Array.isArray(p.hashtags) ? p.hashtags : []).map(h => clip(h, 60).replace(/^#/, '')).filter(Boolean).slice(0, 10),
        cta: clip(p.cta, 300),
        image_needed: needsImage,
        image_brief: needsImage ? clip(p.image_brief, 1200) : '',
        needs_real_data: clip(p.needs_real_data, 500),
        status: needsImage ? 'needs_image' : 'draft',
        batch_id: batch,
        created_by: u.user.id,
      }
    })
  if (rows.length === 0) return json({ error: 'empty_output' }, 200)

  const { data: saved, error } = await service.from('social_posts').insert(rows).select('id')
  if (error) return json({ error: 'save_failed' }, 200)
  return json({ ok: true, created: saved?.length ?? 0, batch_id: batch })
})
