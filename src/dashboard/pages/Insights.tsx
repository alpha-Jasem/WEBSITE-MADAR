import { useMemo, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { BookOpen, MessageCircle, PhoneCall, PlugZap, Sparkles, Users } from 'lucide-react'
import { useWorkspace } from '@/context/WorkspaceContext'
import { useVoiceRead, type VoiceAgent } from '@/lib/queries/voicePlatform'
import { Card, Select, Button } from '@/dashboard/components/primitives'
import { EmptyState, KpiCardSkeleton } from '@/dashboard/components/uiExtras'
import { NightPage, PageHead, CardTitle, Seg, Kpi, Meter, Chip, EmptyLine, fmtNum } from './shared/night'
import { BarChart } from './shared/charts'
import { AR_GREG, hourLabel } from './shared/periods'
import { Donut } from './HomeWidgets'

// «الرؤى»: how the company's agents served its customers, read from the voice platform's insights
// through nabrah-read (op insights / voice_insights). A company only ever sees its own agents.
// Four tabs share one filter (agent + period, kept in the address): overview, agents, calls, WhatsApp.
// «رؤى مدار» is built here from the company's own numbers, never from the whole platform.

type Days = 7 | 30 | 90
type Tab = 'overview' | 'agents' | 'voice' | 'whatsapp'

interface Overview {
  empty?: boolean
  conversations?: { calls?: number; whatsapp?: number; by_call_type?: { inbound?: number; outbound?: number; web?: number } }
  outcomes?: {
    calls?: { not_connected?: number; referred?: number; follow_up?: number; resolved?: number; not_analyzed?: number }
    whatsapp?: { referred?: number; resolved?: number; in_progress?: number; not_handled?: number }
  }
  repeat?: { contacts?: number; repeats?: number }
  analysis?: { analyzed?: number; follow_up?: number; negative?: number; sentiment_answered?: number; satisfaction_answered?: number; satisfied?: number; quality_avg?: number; quality_count?: number; goal_judged?: number; goal_achieved?: number }
  trend?: { date: string; calls?: number; whatsapp?: number }[]
  reasons?: { mode?: string; items?: { key: string; count: number }[]; tagged?: number; untagged?: number }
  knowledge_gaps?: { topic: string; count: number }[]
  tickets?: { open?: number; pending?: number; resolved?: number; snoozed?: number; all?: number }
  has_whatsapp?: boolean
}
interface AgentRow { agent_id: string; name: string; channels?: string[]; conversations?: number; calls?: number; whatsapp?: number; resolved?: number; referred?: number; analyzed?: number; quality_avg?: number; follow_up?: number; negative?: number; sentiment_answered?: number }
interface Voice {
  empty?: boolean
  totals?: { total?: number; inbound?: number; outbound?: number; web?: number }
  connected?: number
  not_connected?: { no_answer?: number; busy?: number; failed?: number }
  avg_duration_seconds?: number
  ended_by?: Record<string, number>
  hung_up_early?: { count?: number; recorded?: number }
  response_time?: { p50_seconds?: number; p95_seconds?: number; calls?: number }
  daily?: { date: string; inbound?: number; outbound?: number; web?: number }[]
  statuses?: Record<string, number>
  hourly?: { hour: number; inbound?: number; outbound?: number; web?: number }[]
  heatmap?: { weekday: number; hour: number; count: number }[]
}
interface WhatsApp {
  empty?: boolean
  total?: number; ai_handled?: number; referred?: number
  outcomes?: { referred?: number; resolved?: number; in_progress?: number; not_handled?: number }
  first_response_agent?: { median_seconds?: number; p90_seconds?: number; count?: number }
  first_response_team?: { median_seconds?: number; count?: number }
  numbers?: { inbox_id: string; name?: string; phone?: string; agent_name?: string; conversations?: number; resolved?: number; referred?: number }[]
  templates?: { template_name: string; language?: string; sent?: number; delivered?: number; read?: number; failed?: number }[]
}

const n = (v?: number) => Number(v) || 0
const pct = (a?: number, b?: number) => (n(b) ? Math.round((n(a) / n(b)) * 1000) / 10 : 0)
const fmtPct = (v: number) => `${v % 1 ? v.toFixed(1) : v}%`
const fmtSec = (sec: number) => { const s = Math.round(sec); if (!s) return '0 ث'; const m = Math.floor(s / 60); return m ? `${m} د ${s % 60} ث` : `${s} ث` }
const dayLabel = (date: string, days: number) => new Date(`${date}T12:00:00`).toLocaleDateString(AR_GREG, days <= 7 ? { weekday: 'short' } : { day: 'numeric', month: 'numeric' })
const TAB_TITLE: Record<Tab, [string, string]> = {
  overview: ['نظرة عامة', 'كيف تعامل وكلاؤك مع العملاء في المكالمات وواتساب، وما يحتاج انتباهك.'],
  agents: ['أداء الوكلاء', 'كل وكيل جنبًا إلى جنب: الحجم والنتائج وجودة الإجابات.'],
  voice: ['المكالمات', 'حجم المكالمات ونسب الاتصال، ومتى يتصل عملاؤك.'],
  whatsapp: ['واتساب', 'محادثات واتساب وأوقات الرد والقوالب التي أرسلتها.'],
}
const TAB_PATH: Record<Tab, string> = { overview: 'insights', agents: 'insights/agents', voice: 'insights/voice', whatsapp: 'insights/whatsapp' }
const STATUS: Record<string, { label: string; color: string }> = {
  completed: { label: 'مكتملة', color: 'var(--success-500)' },
  no_answer: { label: 'لم يتم الرد', color: 'var(--warning-500)' },
  busy: { label: 'مشغول', color: 'var(--ring-2, #8b5cf6)' },
  failed: { label: 'فشلت', color: 'var(--danger-500)' },
}
const ENDED: Record<string, string> = { customer: 'العميل أنهى المكالمة', agent: 'الوكيل أنهى المكالمة', no_response: 'بدون رد', time_limit: 'انتهى الوقت', voicemail: 'بريد صوتي', transfer: 'تحويل', not_recorded: 'غير مسجّل' }
const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']

/* ---------------- Tour numbers (shaped like the live answers) ---------------- */

function demoTrend(days: number) {
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (days - 1 - i))
    return { date: d.toISOString().slice(0, 10), calls: 3 + ((i * 7) % 6), whatsapp: 2 + ((i * 5) % 5) }
  })
}
function demoOverview(days: number): Overview {
  const trend = demoTrend(days)
  const calls = trend.reduce((s, d) => s + n(d.calls), 0)
  const whatsapp = trend.reduce((s, d) => s + n(d.whatsapp), 0)
  return {
    conversations: { calls, whatsapp, by_call_type: { inbound: Math.round(calls * 0.62), outbound: Math.round(calls * 0.18), web: calls - Math.round(calls * 0.62) - Math.round(calls * 0.18) } },
    outcomes: { calls: { resolved: Math.round(calls * 0.71), follow_up: Math.round(calls * 0.06), referred: Math.round(calls * 0.05), not_connected: Math.round(calls * 0.12), not_analyzed: Math.round(calls * 0.06) },
      whatsapp: { resolved: Math.round(whatsapp * 0.78), referred: Math.round(whatsapp * 0.08), in_progress: Math.round(whatsapp * 0.1), not_handled: Math.round(whatsapp * 0.04) } },
    repeat: { contacts: 46, repeats: 5 },
    analysis: { analyzed: Math.round(calls * 0.82), follow_up: Math.round(calls * 0.06), negative: 3, sentiment_answered: Math.round(calls * 0.8), satisfaction_answered: 40, satisfied: 31, quality_avg: 8.4, quality_count: Math.round(calls * 0.8), goal_judged: 52, goal_achieved: 43 },
    trend,
    reasons: { mode: 'tags', items: [['حجز موعد', 38], ['استفسار سعر', 24], ['تعديل موعد', 11], ['شكوى', 3]].map(([key, c]) => ({ key: String(key), count: Math.max(1, Math.round((Number(c) * days) / 30 * (key === 'استفسار سعر' && days <= 7 ? 2.2 : 1))) })), tagged: 76, untagged: 9 },
    knowledge_gaps: [{ topic: 'سياسة الاسترجاع', count: 3 }, { topic: 'مواقف السيارات', count: 2 }],
    tickets: { open: 3, pending: 2, snoozed: 0, resolved: 9, all: 14 },
    has_whatsapp: true,
  }
}
const DEMO_AGENTS: AgentRow[] = [
  { agent_id: 'demo-a1', name: 'وكيل الاستقبال', channels: ['voice', 'whatsapp'], conversations: 96, calls: 61, whatsapp: 35, resolved: 72, referred: 6, analyzed: 80, quality_avg: 8.6, follow_up: 5, negative: 2, sentiment_answered: 78 },
  { agent_id: 'demo-a2', name: 'وكيل المتابعة', channels: ['voice'], conversations: 41, calls: 41, whatsapp: 0, resolved: 30, referred: 2, analyzed: 36, quality_avg: 8.1, follow_up: 3, negative: 1, sentiment_answered: 34 },
]
function demoVoice(days: number): Voice {
  const daily = Array.from({ length: days }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (days - 1 - i)); return { date: d.toISOString().slice(0, 10), inbound: 3 + ((i * 7) % 6), outbound: (i * 3) % 4, web: i % 3 } })
  const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, inbound: h >= 9 && h <= 22 ? 2 + ((h * 5) % 7) : 0, outbound: h >= 10 && h <= 18 ? h % 3 : 0, web: h >= 18 ? 1 : 0 }))
  const t = daily.reduce((a, d) => ({ inbound: a.inbound + d.inbound, outbound: a.outbound + d.outbound, web: a.web + d.web }), { inbound: 0, outbound: 0, web: 0 })
  const total = t.inbound + t.outbound + t.web
  const noAnswer = Math.round(total * 0.12)
  const heatmap = Array.from({ length: 7 * 24 }, (_, i) => ({ weekday: Math.floor(i / 24), hour: i % 24, count: (i % 24) >= 9 && (i % 24) <= 22 ? ((i * 13) % 6) : 0 }))
  return { totals: { total, ...t }, connected: total - noAnswer, not_connected: { no_answer: noAnswer, busy: 0, failed: 0 }, avg_duration_seconds: 86,
    ended_by: { customer: Math.round(total * 0.6), agent: Math.round(total * 0.28) }, hung_up_early: { count: 4, recorded: total - noAnswer },
    response_time: { p50_seconds: 0.9, p95_seconds: 1.7, calls: total - noAnswer }, daily, statuses: { completed: total - noAnswer, no_answer: noAnswer }, hourly, heatmap }
}
const DEMO_WA: WhatsApp = { total: 168, ai_handled: 142, referred: 14, outcomes: { resolved: 131, referred: 14, in_progress: 17, not_handled: 6 },
  first_response_agent: { median_seconds: 4, p90_seconds: 9, count: 160 }, first_response_team: { median_seconds: 420, count: 14 },
  numbers: [{ inbox_id: 'demo-i1', name: 'الرقم الرئيسي', phone: '+966 5x xxx xxxx', agent_name: 'وكيل الاستقبال', conversations: 168, resolved: 131, referred: 14 }],
  templates: [{ template_name: 'visit_reminder', language: 'ar', sent: 120, delivered: 116, read: 98, failed: 4 }] }

/* ---------------- Shared shell: title, tabs, filters ---------------- */

function useFilters() {
  const [sp, setSp] = useSearchParams()
  const days = ([7, 30, 90].includes(Number(sp.get('days'))) ? Number(sp.get('days')) : 30) as Days
  const agentId = sp.get('agent') ?? ''
  const set = (k: string, v: string) => { const next = new URLSearchParams(sp); if (v) next.set(k, v); else next.delete(k); setSp(next, { replace: true }) }
  return { days, agentId, setDays: (d: Days) => set('days', String(d)), setAgent: (a: string) => set('agent', a), query: sp.toString() }
}

function useAgents() {
  const { companyId, isDemo } = useWorkspace()
  const read = useVoiceRead<{ agents: VoiceAgent[] }>(isDemo ? null : companyId || 'admin', 'agents')
  return isDemo ? DEMO_AGENTS.map((a) => ({ agent_id: a.agent_id, name: a.name })) : read.data?.agents ?? []
}

function InsightsShell({ tab, children, showAgent = true }: { tab: Tab; children: ReactNode; showAgent?: boolean }) {
  const { isDemo } = useWorkspace()
  const navigate = useNavigate()
  const base = isDemo ? '/demo-review' : '/dashboard'
  const f = useFilters()
  const agents = useAgents()
  const [title, sub] = TAB_TITLE[tab]
  return (
    <NightPage>
      <style>{SHELL_CSS}</style>
      <div className="ins-eyebrow">الرؤى</div>
      <PageHead title={title} sub={sub} />
      <nav className="ins-tabs" aria-label="أقسام الرؤى">
        {(Object.keys(TAB_TITLE) as Tab[]).map((t) => (
          <button key={t} type="button" aria-current={t === tab ? 'page' : undefined} onClick={() => navigate(`${base}/${TAB_PATH[t]}${f.query ? `?${f.query}` : ''}`)}>{TAB_TITLE[t][0]}{t === tab && <motion.i className="ins-line" layoutId="ins-tab-line" transition={{ type: 'spring', stiffness: 520, damping: 42, mass: 0.8 }} />}</button>
        ))}
      </nav>
      <div className="np-filters">
        {showAgent && (
          <div style={{ minWidth: 220 }}>
            <Select label="الوكيل" value={f.agentId} onChange={(e) => f.setAgent(e.target.value)}
              options={[{ value: '', label: 'جميع الوكلاء' }, ...agents.map((a) => ({ value: a.agent_id, label: a.name }))]} />
          </div>
        )}
        <Seg label="الفترة" value={f.days} onChange={f.setDays} options={[[7, 'آخر 7 أيام'], [30, 'آخر 30 يومًا'], [90, 'آخر 90 يومًا']] as const} />
      </div>
      {children}
    </NightPage>
  )
}

const SHELL_CSS = `
.ins-eyebrow { color: var(--text-tertiary); font-size: 12.5px; font-weight: 500; margin-bottom: -14px; }
.ins-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--line); overflow-x: auto; }
.ins-tabs button { background: none; border: 0; border-bottom: 2px solid transparent; padding: 10px 14px; color: var(--muted); font-weight: 500; font-size: 13.5px; cursor: pointer; white-space: nowrap; margin-bottom: -1px; }
.ins-tabs button:hover { color: var(--ink); }
.ins-tabs button[aria-current="page"] { color: var(--ink); }
.ins-tabs button { position: relative; transition: color 200ms; }
.ins-line { position: absolute; inset-inline: 0; bottom: -1px; height: 2px; background: var(--ink); border-radius: 2px; }
.ins-bars { display: flex; flex-direction: column; gap: 12px; }
.ins-bar-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; font-size: 13px; }
.ins-bar-row > span { color: var(--text-secondary); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ins-bar-row > b { font-variant-numeric: tabular-nums; color: var(--text-primary); font-weight: 600; }
.ins-bar-row > i { grid-column: 1 / -1; height: 6px; border-radius: 99px; background: var(--raise); overflow: hidden; }
.ins-bar-row > i > em { display: block; height: 100%; border-radius: 99px; }
.ins-heat { display: grid; grid-template-columns: 64px repeat(24, minmax(0, 1fr)); gap: 3px; font-size: 11px; color: var(--dim); }
.ins-heat > i { aspect-ratio: 1; border-radius: 3px; background: var(--raise); }
.ins-heat-wrap { overflow-x: auto; } .ins-heat-wrap > .ins-heat { min-width: 560px; }
.ins-agents { display: grid; gap: 12px; }
.ins-agent { display: grid; grid-template-columns: minmax(160px, 1.3fr) repeat(6, minmax(70px, 1fr)); gap: 10px; align-items: center; padding: 14px 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); }
.ins-agent small { display: block; color: var(--muted); font-size: 11.5px; }
.ins-agent b { font-variant-numeric: tabular-nums; font-weight: 600; color: var(--text-primary); }
.ins-steps { margin: 0; padding-inline-start: 20px; display: grid; gap: 10px; font-size: 13.5px; color: var(--text-secondary); line-height: 1.8; }
@media (max-width: 900px) { .ins-agent { grid-template-columns: repeat(3, minmax(0, 1fr)); } .ins-agent > :first-child { grid-column: 1 / -1; } }
`

function Bars({ rows }: { rows: { label: string; value: number; color?: string; hint?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <div className="ins-bars">
      {rows.map((r) => (
        <div key={r.label} className="ins-bar-row">
          <span>{r.label}</span><b>{fmtNum(r.value)}{r.hint ? <small style={{ color: 'var(--dim)', fontWeight: 500, marginInlineStart: 6 }}>{r.hint}</small> : null}</b>
          <i><em style={{ width: `${(r.value / max) * 100}%`, background: r.color ?? 'var(--ink)' }} /></i>
        </div>
      ))}
    </div>
  )
}

function Loading({ error }: { error?: string | null }) {
  if (error) return <Card style={{ padding: 16 }}><div className="np-empty">ما قدرنا نجيب الرؤى الحين، حاول بعد شوي.</div></Card>
  return <KpiCardSkeleton count={4} />
}

function NoAgents() {
  const { isDemo } = useWorkspace()
  const navigate = useNavigate()
  return (
    <Card style={{ padding: 8 }}>
      <EmptyState icon={<Users size={18} />} title="لا يوجد وكلاء في مساحتك بعد" description="أنشئ وكيلك الأول، وستظهر هنا محادثاته ونتائجه."
        action={<Button size="sm" onClick={() => navigate(`${isDemo ? '/demo-review' : '/dashboard'}/agents`)}>إنشاء وكيل</Button>} />
    </Card>
  )
}

/** The company's minutes against its plan (the meter the dashboard already keeps per company). */
function MinutesCard({ delay = 0 }: { delay?: number }) {
  const { usageMetrics, isDemo } = useWorkspace()
  const m = isDemo ? { used: 182, limit: 300 } : usageMetrics.find((u) => u.key === 'smart_calls')
  return (
    <Card delay={delay}>
      <CardTitle aside="دورة الفوترة الحالية">الدقائق مقابل الباقة</CardTitle>
      {!m || !m.limit ? <EmptyLine>لم تُحدَّد دقائق باقتك بعد.</EmptyLine> : (
        <>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 600, marginBottom: 6 }}>{fmtPct(pct(m.used, m.limit))}</div>
          <Meter label="الدقائق المستخدمة" value={m.used} max={m.limit} display={`${fmtNum(m.used)} / ${fmtNum(m.limit)} دقيقة`} />
        </>
      )}
    </Card>
  )
}

/* ---------------- نظرة عامة ---------------- */

export function DashboardV2InsightsOverview() {
  const { companyId, isDemo } = useWorkspace()
  const navigate = useNavigate()
  const base = isDemo ? '/demo-review' : '/dashboard'
  const f = useFilters()
  const live = useVoiceRead<Overview>(isDemo ? null : `${companyId || 'admin'}-ov-${f.days}-${f.agentId}`, 'insights', { kind: 'overview', days: f.days, ...(f.agentId ? { agent_id: f.agentId } : {}) })
  const o = isDemo ? demoOverview(f.days) : live.data

  const body = (() => {
    if (!isDemo && !o) return <Loading error={live.error} />
    if (!o || o.empty) return <NoAgents />
    const calls = n(o.conversations?.calls), wa = n(o.conversations?.whatsapp), all = calls + wa
    const ct = o.conversations?.by_call_type ?? {}
    const resolved = n(o.outcomes?.calls?.resolved) + n(o.outcomes?.whatsapp?.resolved)
    const referred = n(o.outcomes?.calls?.referred) + n(o.outcomes?.whatsapp?.referred)
    const a = o.analysis ?? {}
    const trend = o.trend ?? []
    const outcomes = [
      { label: 'حُلّت بالذكاء الاصطناعي', value: resolved, color: 'var(--ok)' },
      { label: 'تحتاج متابعة', value: n(o.outcomes?.calls?.follow_up), color: 'var(--warn)' },
      { label: 'أُحيلت إلى موظف', value: referred, color: 'var(--info)' },
      { label: 'قيد المعالجة (واتساب)', value: n(o.outcomes?.whatsapp?.in_progress), color: 'var(--ai)' },
      { label: 'لم يتم الاتصال', value: n(o.outcomes?.calls?.not_connected), color: 'var(--bad)' },
      { label: 'لم تُحلَّل', value: n(o.outcomes?.calls?.not_analyzed), color: 'var(--dim)' },
    ].filter((r) => r.value > 0).map((r) => ({ ...r, hint: fmtPct(pct(r.value, all)) }))
    const t = o.tickets ?? {}
    return (
      <>
        <div className="np-kpis c3">
          <Kpi label="المحادثات" value={fmtNum(all)} hint={`واردة ${fmtNum(n(ct.inbound))} · صادرة ${fmtNum(n(ct.outbound))} · ويب ${fmtNum(n(ct.web))} · واتساب ${fmtNum(wa)}`} />
          <Kpi label="حُلّت بالذكاء الاصطناعي" value={fmtNum(resolved)} hint={`${fmtPct(pct(resolved, all))} من المحادثات`} trend="up" />
          <Kpi label="أُحيلت إلى موظف" value={fmtNum(referred)} hint={`${fmtPct(pct(referred, all))} من المحادثات`} />
          <Kpi label="تحتاج متابعة" value={fmtNum(n(a.follow_up))} hint={`${fmtPct(pct(a.follow_up, a.analyzed))} من ${fmtNum(n(a.analyzed))} محادثة محللة`} />
          <Kpi label="انطباع العميل السلبي" value={fmtPct(pct(a.negative, a.sentiment_answered))} hint={`${fmtNum(n(a.negative))} من ${fmtNum(n(a.sentiment_answered))}`} valueStyle={n(a.negative) ? { color: 'var(--bad)' } : undefined} />
          <Kpi label="رضا العميل" value={n(a.satisfaction_answered) ? fmtPct(pct(a.satisfied, a.satisfaction_answered)) : '—'} hint={n(a.satisfaction_answered) ? `قُيّم في ${fmtNum(n(a.satisfaction_answered))} محادثة` : 'لم يُقيَّم بعد'} />
        </div>

        <div className="np-grid-2">
          <Card delay={0.08}>
            <CardTitle aside="يوميًا">المحادثات عبر الوقت</CardTitle>
            {all === 0 ? <EmptyState icon={<PhoneCall size={18} />} title="لا توجد محادثات في هذه الفترة" /> : (
              <BarChart values={trend.map((d) => n(d.calls) + n(d.whatsapp))} labels={trend.map((d) => dayLabel(d.date, f.days))} ariaLabel="المحادثات حسب اليوم" />
            )}
          </Card>
          <MinutesCard delay={0.12} />
        </div>

        <div className="np-grid-2 even">
          <Card delay={0.16}>
            <CardTitle aside="تُحسب كل محادثة مرة واحدة">كيف انتهت المحادثات</CardTitle>
            {outcomes.length ? <Bars rows={outcomes} /> : <EmptyLine>لا توجد نتائج بعد.</EmptyLine>}
          </Card>
          <Card delay={0.2}>
            <CardTitle aside={o.reasons?.mode === 'tags' ? 'حسب الوسوم' : 'حسب هدف المكالمة'}>لماذا تواصل العملاء</CardTitle>
            {o.reasons?.items?.length ? <Bars rows={o.reasons.items.slice(0, 6).map((r) => ({ label: r.key, value: r.count }))} /> : <EmptyLine>لا توجد أسباب مسجّلة بعد.</EmptyLine>}
          </Card>
        </div>

        <div className="np-grid-3">
          <Card delay={0.24}>
            <CardTitle>الصحة</CardTitle>
            <Meter label="دقة الوكيل" value={n(a.quality_avg)} max={10} display={n(a.quality_count) ? `${n(a.quality_avg).toFixed(1)} / 10` : '—'} color="var(--ok)" />
            <Meter label="تحقيق الهدف" value={pct(a.goal_achieved, a.goal_judged)} display={n(a.goal_judged) ? `${fmtPct(pct(a.goal_achieved, a.goal_judged))} · ${fmtNum(n(a.goal_achieved))} من ${fmtNum(n(a.goal_judged))}` : '—'} color="var(--info)" />
            <Meter label="تواصل متكرر" value={pct(o.repeat?.repeats, o.repeat?.contacts)} display={`${fmtNum(n(o.repeat?.repeats))} من ${fmtNum(n(o.repeat?.contacts))} عميل`} color="var(--warn)" />
          </Card>
          <Card delay={0.28}>
            <CardTitle aside={<button type="button" className="np-link" onClick={() => navigate(`${base}/knowledge-base`)}><BookOpen size={13} /> قاعدة المعرفة</button>}>فجوات المعرفة</CardTitle>
            {o.knowledge_gaps?.length ? <Bars rows={o.knowledge_gaps.slice(0, 5).map((g) => ({ label: g.topic, value: g.count, color: 'var(--warn)' }))} /> : <EmptyLine>لم يُسجَّل سؤال بلا إجابة.</EmptyLine>}
          </Card>
          <Card delay={0.32}>
            <CardTitle aside={<button type="button" className="np-link" onClick={() => navigate(`${base}/tickets`)}>كل التذاكر</button>}>التذاكر التي فتحها الوكلاء</CardTitle>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 600 }}>{fmtNum(n(t.open) + n(t.pending))} <small style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 500 }}>ما زالت مفتوحة</small></div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              <Chip tone="info">مفتوحة {fmtNum(n(t.open))}</Chip><Chip tone="warn">معلّقة {fmtNum(n(t.pending))}</Chip>
              <Chip tone="muted">مؤجلة {fmtNum(n(t.snoozed))}</Chip><Chip tone="ok">محلولة {fmtNum(n(t.resolved))}</Chip>
            </div>
          </Card>
        </div>
      </>
    )
  })()
  return <InsightsShell tab="overview">{body}</InsightsShell>
}

/* ---------------- أداء الوكلاء ---------------- */

export function DashboardV2InsightsAgents() {
  const { companyId, isDemo } = useWorkspace()
  const f = useFilters()
  const live = useVoiceRead<{ agents?: AgentRow[] }>(isDemo ? null : `${companyId || 'admin'}-ag-${f.days}-${f.agentId}`, 'insights', { kind: 'agents', days: f.days, ...(f.agentId ? { agent_id: f.agentId } : {}) })
  const rows = (isDemo ? DEMO_AGENTS.filter((a) => !f.agentId || a.agent_id === f.agentId) : live.data?.agents ?? null)
  const sorted = rows ? [...rows].sort((a, b) => n(b.conversations) - n(a.conversations)) : null
  const CH: Record<string, string> = { voice: 'مكالمات', calls: 'مكالمات', whatsapp: 'واتساب', web: 'ويب' }
  return (
    <InsightsShell tab="agents">
      {!sorted ? <Loading error={live.error} /> : sorted.length === 0 ? <NoAgents /> : (
        <Card delay={0.06}>
          <CardTitle aside="الأكثر محادثات أولًا">الوكلاء</CardTitle>
          <div className="ins-agents">
            {sorted.map((r) => (
              <div key={r.agent_id} className="ins-agent">
                <div><b>{r.name}</b><small>{(r.channels ?? []).map((c) => CH[c] ?? c).join(' · ') || '—'}</small></div>
                <div><small>المحادثات</small><b>{fmtNum(n(r.conversations))}</b></div>
                <div><small>حُلّت بالذكاء الاصطناعي</small><b>{fmtPct(pct(r.resolved, r.conversations))}</b></div>
                <div><small>أُحيلت لموظف</small><b>{fmtNum(n(r.referred))}</b></div>
                <div><small>الدقة</small><b>{n(r.analyzed) ? `${n(r.quality_avg).toFixed(1)} / 10` : '—'}</b></div>
                <div><small>المتابعة</small><b>{fmtPct(pct(r.follow_up, r.analyzed))}</b></div>
                <div><small>السلبية</small><b style={n(r.negative) ? { color: 'var(--bad)' } : undefined}>{fmtPct(pct(r.negative, r.sentiment_answered))}</b></div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </InsightsShell>
  )
}

/* ---------------- المكالمات ---------------- */

export function DashboardV2InsightsVoice() {
  const { companyId, isDemo } = useWorkspace()
  const f = useFilters()
  const live = useVoiceRead<Voice>(isDemo ? null : `${companyId || 'admin'}-vo-${f.days}-${f.agentId}`, 'voice_insights', { days: f.days, ...(f.agentId ? { agent_id: f.agentId } : {}) })
  const v = isDemo ? demoVoice(f.days) : live.data

  const hours = useMemo(() => {
    const by = new Map((v?.hourly ?? []).map((h) => [Number(h.hour), h]))
    return Array.from({ length: 24 }, (_, h) => { const b = by.get(h); return n(b?.inbound) + n(b?.outbound) + n(b?.web) })
  }, [v])
  const heat = useMemo(() => {
    const m = new Map((v?.heatmap ?? []).map((c) => [`${c.weekday}-${c.hour}`, n(c.count)]))
    const max = Math.max(1, ...m.values())
    return { get: (d: number, h: number) => m.get(`${d}-${h}`) ?? 0, max }
  }, [v])

  const body = (() => {
    if (!isDemo && !v) return <Loading error={live.error} />
    if (!v || v.empty) return <NoAgents />
    const total = n(v.totals?.total) || n(v.totals?.inbound) + n(v.totals?.outbound) + n(v.totals?.web)
    const nc = v.not_connected ?? {}
    const notConn = n(nc.no_answer) + n(nc.busy) + n(nc.failed)
    const connected = n(v.connected) || total - notConn
    const daily = v.daily ?? []
    const statusEntries = Object.entries(v.statuses ?? {}).filter(([, c]) => c > 0)
    const sSum = statusEntries.reduce((s, [, c]) => s + c, 0)
    const sources = statusEntries.map(([k, c]) => ({ key: k, label: STATUS[k]?.label ?? k, color: STATUS[k]?.color ?? 'var(--slate-400)', count: c, pct: sSum ? Math.round((c / sSum) * 100) : 0 }))
    const ended = Object.entries(v.ended_by ?? {}).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1])
    const endedSum = ended.reduce((s, [, c]) => s + c, 0)
    return (
      <>
        <div className="np-kpis c3">
          <Kpi label="المكالمات" value={fmtNum(total)} hint={`واردة ${fmtNum(n(v.totals?.inbound))} · صادرة ${fmtNum(n(v.totals?.outbound))} · ويب ${fmtNum(n(v.totals?.web))}`} />
          <Kpi label="تم الاتصال" value={fmtNum(connected)} hint={`${fmtPct(pct(connected, total))} من المكالمات`} trend="up" />
          <Kpi label="لم يتم الاتصال" value={fmtNum(notConn)} hint={`لم يتم الرد ${fmtNum(n(nc.no_answer))} · مشغول ${fmtNum(n(nc.busy))} · فشلت ${fmtNum(n(nc.failed))}`} valueStyle={notConn ? { color: 'var(--bad)' } : undefined} />
          <Kpi label="متوسط المدة" value={fmtSec(n(v.avg_duration_seconds))} />
          <Kpi label="زمن استجابة الوكيل" value={`${n(v.response_time?.p50_seconds).toFixed(1)} ث`} hint={`95% من الردود خلال ${n(v.response_time?.p95_seconds).toFixed(1)} ث`} />
          <Kpi label="أنهى العميل مبكرًا" value={fmtPct(pct(v.hung_up_early?.count, v.hung_up_early?.recorded))} hint={`${fmtNum(n(v.hung_up_early?.count))} من ${fmtNum(n(v.hung_up_early?.recorded))} مكالمة`} />
        </div>

        <div className="np-grid-2">
          <Card delay={0.08}>
            <CardTitle aside="حسب اليوم">المكالمات يوميًا</CardTitle>
            {total === 0 ? <EmptyState icon={<PhoneCall size={18} />} title="لا توجد مكالمات في هذه الفترة" /> : (
              <BarChart values={daily.map((d) => n(d.inbound) + n(d.outbound) + n(d.web))} labels={daily.map((d) => dayLabel(d.date, f.days))} ariaLabel="المكالمات حسب اليوم" />
            )}
          </Card>
          <MinutesCard delay={0.12} />
        </div>

        <div className="np-grid-2 even">
          <Card delay={0.16}>
            <CardTitle aside="المكالمات التي جرى الاتصال بها">حالة المكالمات</CardTitle>
            {sources.length ? <Donut sources={sources} total={sSum} centerLabel="مكالمة" /> : <EmptyLine>لا توجد بيانات.</EmptyLine>}
          </Card>
          <Card delay={0.2}>
            <CardTitle aside="المكالمات المتصلة">من أنهى المكالمة</CardTitle>
            {ended.length ? <Bars rows={ended.map(([k, c]) => ({ label: ENDED[k] ?? k, value: c, hint: fmtPct(pct(c, endedSum)) }))} /> : <EmptyLine>لا توجد بيانات.</EmptyLine>}
          </Card>
        </div>

        <Card delay={0.24}>
          <CardTitle aside="بتوقيت السعودية">المكالمات حسب الساعة</CardTitle>
          {total === 0 ? <EmptyLine>لا توجد بيانات.</EmptyLine> : <BarChart values={hours} labels={hours.map((_, h) => hourLabel(h))} ariaLabel="المكالمات حسب الساعة" height={170} highlightLast={false} />}
        </Card>

        <Card delay={0.28}>
          <CardTitle aside="الأغمق هو الأكثر ازدحامًا">أوقات الذروة</CardTitle>
          <div className="ins-heat-wrap">
            <div className="ins-heat" role="img" aria-label="المكالمات حسب اليوم والساعة">
              <span />
              {Array.from({ length: 24 }, (_, h) => <span key={`h${h}`} style={{ textAlign: 'center' }}>{h % 3 === 0 ? h : ''}</span>)}
              {WEEKDAYS.map((d, wi) => [
                <span key={`d${wi}`}>{d}</span>,
                ...Array.from({ length: 24 }, (_, h) => {
                  const c = heat.get(wi, h)
                  return <i key={`${wi}-${h}`} title={`${d} ${hourLabel(h)}: ${c}`} style={c ? { background: `color-mix(in srgb, var(--brand-500, #5b7cff) ${15 + Math.round((c / heat.max) * 85)}%, transparent)` } : undefined} />
                }),
              ])}
            </div>
          </div>
        </Card>
      </>
    )
  })()
  return <InsightsShell tab="voice">{body}</InsightsShell>
}

/* ---------------- واتساب ---------------- */

export function DashboardV2InsightsWhatsApp() {
  const { companyId, isDemo } = useWorkspace()
  const navigate = useNavigate()
  const base = isDemo ? '/demo-review' : '/dashboard'
  const f = useFilters()
  const live = useVoiceRead<WhatsApp>(isDemo ? null : `${companyId || 'admin'}-wa-${f.days}-${f.agentId}`, 'insights', { kind: 'whatsapp', days: f.days, ...(f.agentId ? { agent_id: f.agentId } : {}) })
  const w = isDemo ? DEMO_WA : live.data
  const body = (() => {
    if (!isDemo && !w) return <Loading error={live.error} />
    if (!w || w.empty || (!n(w.total) && !(w.numbers ?? []).length)) {
      return (
        <Card style={{ padding: 8 }}>
          <EmptyState icon={<MessageCircle size={18} />} title="لا يوجد رقم واتساب متصل" description="اربط رقم واتساب الرسمي بمساحتك لتبدأ التحليلات."
            action={<Button size="sm" onClick={() => navigate(`${base}/whatsapp?connect=1`)}><PlugZap size={14} /> ربط واتساب</Button>} />
        </Card>
      )
    }
    const o = w.outcomes ?? {}
    const total = n(w.total)
    return (
      <>
        <div className="np-kpis">
          <Kpi label="المحادثات" value={fmtNum(total)} />
          <Kpi label="تولّاها الذكاء الاصطناعي" value={fmtNum(n(w.ai_handled))} hint={`${fmtPct(pct(w.ai_handled, total))} من المحادثات`} trend="up" />
          <Kpi label="أول رد من الوكيل" value={fmtSec(n(w.first_response_agent?.median_seconds))} hint={`90% خلال ${fmtSec(n(w.first_response_agent?.p90_seconds))}`} />
          <Kpi label="أول رد من فريقك" value={n(w.first_response_team?.count) ? fmtSec(n(w.first_response_team?.median_seconds)) : '—'} hint={`${fmtNum(n(w.first_response_team?.count))} محادثة`} />
        </div>
        <div className="np-grid-2 even">
          <Card delay={0.08}>
            <CardTitle>كيف انتهت المحادثات</CardTitle>
            <Bars rows={[
              { label: 'حُلّت', value: n(o.resolved), color: 'var(--ok)' },
              { label: 'أُحيلت إلى موظف', value: n(o.referred), color: 'var(--info)' },
              { label: 'قيد المعالجة', value: n(o.in_progress), color: 'var(--ai)' },
              { label: 'لم تُعالَج', value: n(o.not_handled), color: 'var(--bad)' },
            ].map((r) => ({ ...r, hint: fmtPct(pct(r.value, total)) }))} />
          </Card>
          <Card delay={0.12}>
            <CardTitle>الأرقام</CardTitle>
            {(w.numbers ?? []).length === 0 ? <EmptyLine>لا توجد أرقام.</EmptyLine> : (w.numbers ?? []).map((r) => (
              <div key={r.inbox_id} className="np-row">
                <div className="np-row-main"><b>{r.name || r.phone}</b><small dir="ltr" style={{ textAlign: 'end' }}>{r.phone}</small><small>{r.agent_name ? `الوكيل: ${r.agent_name}` : 'بدون وكيل'}</small></div>
                <span className="np-num" style={{ fontSize: 13 }}>{fmtNum(n(r.conversations))} محادثة</span>
              </div>
            ))}
          </Card>
        </div>
        <Card delay={0.16}>
          <CardTitle>القوالب المرسلة</CardTitle>
          {(w.templates ?? []).length === 0 ? <EmptyLine>لم تُرسَل قوالب في هذه الفترة.</EmptyLine> : (
            <div className="np-table-wrap">
              <table className="np-table">
                <thead><tr><th>القالب</th><th>اللغة</th><th>أُرسلت</th><th>وصلت</th><th>قُرئت</th><th>فشلت</th></tr></thead>
                <tbody>{(w.templates ?? []).map((t) => (
                  <tr key={`${t.template_name}-${t.language}`}><td className="strong" dir="ltr" style={{ textAlign: 'start' }}>{t.template_name}</td><td>{t.language}</td>
                    <td className="np-num">{fmtNum(n(t.sent))}</td><td className="np-num">{fmtNum(n(t.delivered))}</td><td className="np-num">{fmtNum(n(t.read))}</td>
                    <td className="np-num" style={n(t.failed) ? { color: 'var(--bad)' } : undefined}>{fmtNum(n(t.failed))}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Card>
      </>
    )
  })()
  return <InsightsShell tab="whatsapp">{body}</InsightsShell>
}

/* ---------------- رؤى مدار ---------------- */

/** Findings and next steps worked out from the company's own numbers: the last 7 days against the last 30. */
export function DashboardV2InsightsAI() {
  const { companyId, isDemo } = useWorkspace()
  const navigate = useNavigate()
  const base = isDemo ? '/demo-review' : '/dashboard'
  const key = companyId || 'admin'
  const r30 = useVoiceRead<Overview>(isDemo ? null : `${key}-ai30`, 'insights', { kind: 'overview', days: 30 })
  const r7 = useVoiceRead<Overview>(isDemo ? null : `${key}-ai7`, 'insights', { kind: 'overview', days: 7 })
  const ag = useVoiceRead<{ agents?: AgentRow[] }>(isDemo ? null : `${key}-ai-ag7`, 'insights', { kind: 'agents', days: 7 })
  const o30 = isDemo ? demoOverview(30) : r30.data
  const o7 = isDemo ? demoOverview(7) : r7.data
  const agents = isDemo ? DEMO_AGENTS : ag.data?.agents ?? []

  const body = (() => {
    if (!isDemo && (!o30 || !o7)) return <Loading error={r30.error || r7.error} />
    if (!o30 || o30.empty) return <NoAgents />
    const a = o30.analysis ?? {}
    const conv30 = n(o30.conversations?.calls) + n(o30.conversations?.whatsapp)
    const conv7 = n(o7?.conversations?.calls) + n(o7?.conversations?.whatsapp)
    const usual7 = (conv30 / 30) * 7
    const findings: string[] = []
    const steps: string[] = []
    if (conv30 && usual7 > 0) {
      const ratio = conv7 / usual7
      if (ratio >= 1.5) findings.push(`ارتفعت المحادثات في آخر 7 أيام إلى ${fmtNum(conv7)} محادثة، ${ratio.toFixed(1)} ضعف المعتاد (${usual7.toFixed(1)}).`)
      else if (ratio <= 0.5) { findings.push(`انخفضت المحادثات في آخر 7 أيام إلى ${fmtNum(conv7)} محادثة، أقل من نصف المعتاد (${usual7.toFixed(1)}).`); steps.push('تأكد أن أرقامك وودجة موقعك متصلة، فالمحادثات أقل من المعتاد.') }
    }
    const r7map = new Map((o7?.reasons?.items ?? []).map((r) => [r.key, r.count]))
    for (const r of (o30.reasons?.items ?? []).slice(0, 5)) {
      const week = r7map.get(r.key) ?? 0
      const usual = (r.count / 30) * 7
      if (week >= 3 && usual > 0 && week / usual >= 1.8) findings.push(`ارتفع «${r.key}»: ${fmtNum(week)} في آخر 7 أيام، ${(week / usual).toFixed(1)} ضعف المعتاد.`)
    }
    const gaps = o30.knowledge_gaps ?? []
    if (gaps.length) steps.push(`أضف إجابات لقاعدة المعرفة عن: ${gaps.slice(0, 3).map((g) => `«${g.topic}»`).join('، ')}.`)
    const fu = pct(a.follow_up, a.analyzed)
    if (fu >= 10) steps.push(`${fmtPct(fu)} من المحادثات تحتاج متابعة. راجعها في سجل المكالمات أو فعّل متابعات واتساب.`)
    const neg = pct(a.negative, a.sentiment_answered)
    if (neg >= 10) findings.push(`انطباع العملاء السلبي ${fmtPct(neg)} من المحادثات المقيّمة. راجع هذه المكالمات لمعرفة السبب.`)
    if (!findings.length) findings.push('لا توجد تغيّرات لافتة مقارنة بالمعتاد.')
    if (!steps.length) steps.push('لا توجد خطوات عاجلة. واصل مراجعة المحادثات أسبوعيًا.')
    return (
      <>
        <div className="np-kpis">
          <Kpi label="المحادثات · آخر 30 يومًا" value={fmtNum(conv30)} hint={`آخر 7 أيام: ${fmtNum(conv7)}`} />
          <Kpi label="تحتاج متابعة" value={fmtPct(fu)} />
          <Kpi label="مشاعر سلبية" value={fmtPct(neg)} valueStyle={neg >= 10 ? { color: 'var(--bad)' } : undefined} />
          <Kpi label="تحقّق الهدف" value={n(a.goal_judged) ? fmtPct(pct(a.goal_achieved, a.goal_judged)) : '—'} trend="up" />
        </div>
        <div className="np-grid-2 even">
          <Card delay={0.08}><CardTitle aside={<Sparkles size={14} />}>الخطوات التالية</CardTitle><ol className="ins-steps">{steps.map((s) => <li key={s}>{s}</li>)}</ol></Card>
          <Card delay={0.12}><CardTitle>النتائج</CardTitle><ul className="ins-steps">{findings.map((s) => <li key={s}>{s}</li>)}</ul></Card>
        </div>
        <div className="np-grid-2 even">
          <Card delay={0.16}>
            <CardTitle aside={<button type="button" className="np-link" onClick={() => navigate(`${base}/knowledge-base`)}><BookOpen size={13} /> قاعدة المعرفة</button>}>أسئلة لم يُجب عنها الوكيل</CardTitle>
            {gaps.length ? <Bars rows={gaps.slice(0, 6).map((g) => ({ label: g.topic, value: g.count, color: 'var(--warn)' }))} /> : <EmptyLine>لا توجد أسئلة بلا إجابة.</EmptyLine>}
          </Card>
          <Card delay={0.2}>
            <CardTitle aside="آخر 7 أيام">الوكلاء</CardTitle>
            {agents.length === 0 ? <EmptyLine>لا توجد محادثات في آخر 7 أيام.</EmptyLine> : agents.map((r) => (
              <div key={r.agent_id} className="np-row">
                <div className="np-row-main"><b>{r.name}</b><small>متابعة {fmtPct(pct(r.follow_up, r.analyzed))} · سلبية {fmtPct(pct(r.negative, r.sentiment_answered))}</small></div>
                <span className="np-num" style={{ fontSize: 13 }}>{fmtNum(n(r.conversations))} محادثة</span>
              </div>
            ))}
          </Card>
        </div>
      </>
    )
  })()
  return (
    <NightPage>
      <style>{SHELL_CSS}</style>
      <div className="ins-eyebrow">الرؤى</div>
      <PageHead title="رؤى مدار" sub="ما تغيّر في محادثات مساحتك هذا الأسبوع مقارنة بالمعتاد، وما ينبغي فعله." />
      {body}
    </NightPage>
  )
}
