import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { motion, AnimatePresence } from 'framer-motion'
import { DURATION_MEDIUM, EASE_OUT } from './motionTokens'
import {
  LayoutDashboard, CalendarDays, Users, MessageSquare, Star, Camera, Mail, Headset, Inbox,
  Wallet, BellRing, Settings, AlertTriangle, Plus, Ticket,
  ClipboardList, BookOpen, MoreHorizontal, X, Wrench, Sparkles, Contact, Bot, Plug, Send, ShoppingBag, UsersRound, Zap, Layers, Megaphone, WandSparkles, FileInput, Radio, ChevronDown, Check, AudioLines, Globe, ListChecks, PhoneIncoming, PhoneOutgoing, Mic, Code2,
} from 'lucide-react'
import { useWorkspace } from '@/context/WorkspaceContext'
import { useSupportTickets } from '@/lib/dashboardQueries'
import { type ThemePref } from './AccountMenu'
import { SupportChat } from './SupportChat'
import { ProductTour } from './ProductTour'
import { EntryScene } from './EntryScene'
import { SubscribeDialog } from './SubscribeDialog'
import { WorkspaceAvatar } from './WorkspaceAvatar'
import { GlobalSearch } from './GlobalSearch'
import { TopBar, TOPBAR_CSS } from './TopBar'
import { WhatsNew } from './WhatsNew'
import { RELEASES } from '@/dashboard/whatsNew'
import {
  ToastProvider, requestOpenSearch, ShortcutsOverlay, Fab, Tooltip,
} from './uiExtras'
import { bookingsLabel, type ModuleId } from '@/dashboard/modules'
import '@/styles/dashboardV2Tokens.css'
import { useAppManifest } from '@/hooks/useAppManifest'
import { useSystemChrome } from '@/hooks/useSystemChrome'

// New keys: the old ones were written on every mount, so every existing user has
// "light" / "collapsed" stored and would never see the Night defaults.
const THEME_KEY = 'dv2_theme_light_default'
const COLLAPSE_KEY = 'dv2_sidebar_collapsed_v2'

interface NavItem {
  label: string
  path: string
  icon: ReactNode
  badge?: number
  /** Shorter label for the phone tab bar. */
  short?: string
  /** Shown only when the company has this module; items without one are always shown. */
  module?: ModuleId
  perm?: string
}

/** The four areas of the platform, switched at the top of the sidebar. */
type Section = 'agents' | 'cx' | 'studio' | 'dev'
const SECTIONS: { id: Section; label: string; icon: ReactNode }[] = [
  { id: 'agents', label: 'الوكلاء', icon: <Bot size={20} /> },
  { id: 'studio', label: 'الاستوديو', icon: <AudioLines size={20} /> },
  { id: 'cx', label: 'تجربة العملاء', icon: <Inbox size={20} /> },
  { id: 'dev', label: 'المطورون', icon: <Code2 size={20} /> },
]

/** The spring the sliding pills share: quick, soft, no bounce. */
const PILL_SPRING = { type: 'spring', stiffness: 520, damping: 42, mass: 0.8 } as const

function readStored(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}
function writeStored(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* private mode: keep the in-memory value */ }
}

/** Lets env(safe-area-inset-*) resolve on notched phones while the dashboard is mounted, without changing the public site's viewport. */
function useViewportFitCover() {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
    if (!meta || meta.content.includes('viewport-fit')) return
    const original = meta.content
    meta.content = `${original}, viewport-fit=cover`
    return () => { meta.content = original }
  }, [])
}

export const SHELL_CSS = `
  .dv2-app { display: flex; height: 100vh; height: 100dvh; overflow: hidden; background: var(--surface-canvas);
    padding-inline: env(safe-area-inset-right, 0px) env(safe-area-inset-left, 0px); }

  /* sidebar — compact, a shade darker than the canvas, grouped rows */
  .dv2-side { flex: none; width: 252px; height: 100%; overflow-y: auto; background: var(--side);
    border-inline-end: 1px solid var(--line); padding: 14px 10px 10px; display: flex; flex-direction: column; gap: 1px;
    transition: width 200ms var(--ease-out); scrollbar-width: thin; scrollbar-color: var(--line-2) transparent; box-sizing: border-box; }
  .dv2-side.is-collapsed { width: 64px; padding-inline: 10px; }
  /* light page, dark sidebar: the sidebar keeps the dark palette while the content follows the chosen theme */
  .dv2-app[data-theme="light"] .dv2-side { --side:#121212; --panel:#1B1B1B; --raise:#2A2A2A; --line:#262626; --line-2:#383838;
    --ink:#F4F4F4; --muted:#B4B4B4; --dim:#8C8C8C; --hover-bg:rgba(255,255,255,.07); --nav-active-bg:rgba(255,255,255,.13); }
  .dv2-logo { display: flex; align-items: center; gap: 9px; padding: 2px 8px 12px; font-family: var(--font-display);
    font-weight: 600; font-size: 15px; color: var(--ink); }
  .dv2-logo img { width: 24px; height: 24px; object-fit: contain; flex: none; }
  /* area rail: a narrow dark column at the screen's edge, one icon per area */
  .dv2-rail { flex: none; width: 64px; height: 100%; display: flex; flex-direction: column; align-items: center; gap: 10px;
    padding: 14px 0; background: #0B0B0B; border-inline-end: 1px solid #1E1E1E; box-sizing: border-box; }
  .dv2-rail-logo { width: 28px; height: 28px; object-fit: contain; margin-bottom: 14px; }
  .dv2-rail button { width: 46px; height: 46px; display: grid; place-items: center; border: 0; border-radius: 13px; background: none;
    color: #9A9A9A; cursor: pointer; transition: background 150ms, color 150ms; }
  .dv2-rail button svg { width: 20px; height: 20px; }
  .dv2-rail button:hover { color: #F4F4F4; background: rgba(255,255,255,.06); }
  .dv2-rail button[aria-current="true"] { color: #F4F4F4; }
  .dv2-rail button { position: relative; }
  .dv2-rail button > svg { position: relative; z-index: 1; }
  .dv2-rail .dv2-pill { border-radius: 13px; background: #2A2A2A; }
  .dv2-rail button:focus-visible { outline: 2px solid #F4F4F4; outline-offset: 2px; }
  .dv2-rail-foot { margin-top: auto; display: flex; flex-direction: column; gap: 10px; }
  .dv2-side.is-collapsed .dv2-logo { justify-content: center; padding-inline: 0; }
  .dv2-ws { position: relative; margin: 0 0 10px; flex: none; }
  .dv2-ws-btn { width: 100%; display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 12px; border: 1px solid var(--line); background: var(--panel); color: var(--ink); font: inherit; cursor: pointer; text-align: start; }
  .dv2-ws-btn:hover { border-color: var(--line-2); }
  .dv2-ws-av { width: 30px; height: 30px; border-radius: 50%; flex: none; background: var(--gradient-brand); }
  .dv2-ws-txt { flex: 1; min-width: 0; display: grid; line-height: 1.3; } .dv2-ws-txt small { font-size: 11px; color: var(--dim); } .dv2-ws-txt b { font-size: 13.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dv2-ws-menu { position: absolute; inset-inline: 0; top: calc(100% + 6px); z-index: 30; border: 1px solid var(--line-2); border-radius: 12px; background: var(--panel); padding: 6px; display: grid; gap: 2px; box-shadow: var(--shadow-lg); }
  .dv2-ws-item { display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 8px; border: 0; background: none; color: var(--ink); font: inherit; font-size: 13.5px; cursor: pointer; text-align: start; width: 100%; }
  .dv2-ws-item:hover { background: var(--hover-bg); } .dv2-ws-item .dv2-ws-av { width: 24px; height: 24px; }
  .dv2-ws-sep { height: 1px; background: var(--line); margin: 4px 2px; }
  .dv2-side-search { display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 10px; margin: 0 0 8px; border-radius: 8px;
    border: 1px solid var(--line); background: var(--panel); color: var(--dim); font-size: 13px; cursor: pointer; width: 100%; text-align: start; flex: none; }
  .dv2-side-search:hover { border-color: var(--line-2); color: var(--muted); }
  .dv2-side-search > span { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .dv2-kbd { font-size: 10.5px; font-weight: 500; color: var(--dim); border: 1px solid var(--line-2); border-radius: 5px; padding: 0 5px; line-height: 17px; font-family: var(--font-body); direction: ltr; }
  .dv2-side.is-collapsed .dv2-side-search { justify-content: center; padding: 0; }
  .dv2-ctx { display: flex; align-items: center; gap: 10px; padding: 8px; margin-bottom: 4px; border-radius: 10px; border: 1px solid var(--line);
    background: var(--panel); min-width: 0; flex: none; }
  .dv2-ctx-txt { min-width: 0; flex: 1; }
  .dv2-ctx b { display: block; font-size: 13px; font-weight: 600; color: var(--ink); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; line-height: 1.4; }
  .dv2-ctx small { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--dim); line-height: 1.4; white-space: nowrap; overflow: hidden; }
  .dv2-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--ok); flex: none; }
  .dv2-dot.warn { background: var(--warn); }
  .dv2-dot.bad { background: var(--bad); }
  .dv2-side.is-collapsed .dv2-ctx { padding: 4px 0; justify-content: center; border-color: transparent; background: none; }
  .dv2-nav-group { font-size: 11.5px; color: var(--dim); padding: 14px 10px 4px; font-weight: 500; }
  .dv2-nav-fold { display: flex; align-items: center; justify-content: space-between; width: 100%; background: none; border: 0; cursor: pointer; text-align: start; font-family: inherit; }
  .dv2-nav-fold:hover { color: var(--ink); }
  .dv2-nav-fold svg { transition: transform 150ms var(--ease-out); }
  .dv2-side.is-collapsed .dv2-nav-group { height: 1px; padding: 0; margin: 10px 6px; background: var(--line); overflow: hidden; color: transparent; }
  .dv2-nav { display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 10px; border-radius: 8px; color: var(--muted);
    font-weight: 500; font-size: 13.5px; border: 0; background: none; text-align: start; width: 100%; cursor: pointer; position: relative; flex: none; }
  .dv2-nav svg { flex: none; width: 16px; height: 16px; }
  .dv2-nav:hover:not(.is-active) { background: var(--hover-bg); color: var(--ink); }
  .dv2-nav.is-active { color: var(--side, #121212); font-weight: 500; }
  .dv2-nav > :not(.dv2-pill) { position: relative; z-index: 1; }
  .dv2-nav { transition: color 220ms var(--ease-out); }
  /* one light pill that slides from the old page to the new one */
  .dv2-pill { position: absolute; inset: 0; border-radius: 8px; background: var(--ink); z-index: 0; }
  .dv2-nav.is-active .dv2-badge { background: var(--side, #121212); color: var(--ink); }
  .dv2-side.is-collapsed .dv2-nav { justify-content: center; padding: 0; }
  .dv2-badge { font-style: normal; font-size: 11px; background: var(--raise); color: var(--ink); border-radius: 999px; padding: 0 6px;
    font-weight: 500; min-width: 18px; text-align: center; line-height: 17px; font-variant-numeric: tabular-nums; border: 1px solid var(--line-2); box-sizing: border-box; }
  .dv2-nav .dv2-badge { margin-inline-start: auto; }
  .dv2-side.is-collapsed .dv2-nav .dv2-badge { position: absolute; top: 1px; inset-inline-end: 2px; min-width: 0; padding: 0 4px; font-size: 9.5px; line-height: 14px; }
  .dv2-side-foot { margin-top: auto; padding: 10px 12px; border-radius: 10px; background: var(--panel); border: 1px solid var(--line); font-size: 12px; color: var(--muted); flex: none; }
  .dv2-side-foot b { color: var(--ink); font-variant-numeric: tabular-nums; font-weight: 500; }
  .dv2-meter { height: 4px; background: var(--raise); border-radius: 99px; overflow: hidden; margin-top: 8px; }
  .dv2-meter i { display: block; height: 100%; background: var(--ink); border-radius: 99px; }
  .dv2-meter.is-hot i { background: var(--warn); }
  .dv2-link { background: none; border: 0; color: var(--muted); font-weight: 500; padding: 0; cursor: pointer; font-size: 12px; margin-top: 8px; }
  .dv2-link:hover { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }

  /* main column — the scroller, so the top bar can stay sticky over it */
  .dv2-col { flex: 1; min-width: 0; height: 100%; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; }
  .dv2-content { flex: 1; width: 100%; max-width: 1360px; padding: 28px 32px 110px; box-sizing: border-box; position: relative; }

  /* phone tab bar + "more" sheet */
  .dv2-tabbar { display: none; }
  /* above the floating chat launcher (1400) so the sheet is never covered */
  .dv2-sheet-scrim { position: fixed; inset: 0; z-index: 1405; background: var(--scrim); }
  .dv2-sheet { position: fixed; inset-inline: 0; bottom: 0; z-index: 1410; background: var(--panel); border-top: 1px solid var(--line-2);
    border-radius: 16px 16px 0 0; padding: 10px 12px calc(18px + env(safe-area-inset-bottom, 0px)); max-height: 78vh; overflow-y: auto; }
  .dv2-sheet-grip { width: 36px; height: 4px; border-radius: 99px; background: var(--line-2); margin: 0 auto 8px; }
  .dv2-sheet-head { display: flex; align-items: center; justify-content: space-between; padding: 4px 4px 6px; }
  .dv2-sheet-head h3 { margin: 0; font-size: 15px; font-weight: 600; color: var(--ink); }
  .dv2-sheet .dv2-nav { height: 44px; font-size: 14px; }
  .dv2-mobile-only { display: none !important; }

  @media (max-width: 900px) {
    .dv2-side, .dv2-rail { display: none; }
    .dv2-content { padding: 18px 16px calc(150px + env(safe-area-inset-bottom, 0px)); }
    .dv2-tabbar { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); position: fixed; bottom: 0; inset-inline: 0; z-index: 1300;
      background: var(--tabbar-bg); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); border-top: 1px solid var(--line);
      padding: 4px 6px calc(4px + env(safe-area-inset-bottom, 0px)); }
    .dv2-tabbar button { background: none; border: 0; display: flex; flex-direction: column; align-items: center; gap: 3px; font-size: 10.5px;
      color: var(--dim); padding: 7px 0 5px; position: relative; cursor: pointer; min-width: 0; font-weight: 500; border-radius: 8px; }
    .dv2-tabbar button svg { width: 19px; height: 19px; }
    .dv2-tabbar button span.dv2-tab-label { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dv2-tabbar button.is-active { color: var(--ink); }
    .dv2-tabbar .dv2-badge { position: absolute; top: 2px; inset-inline-end: 22%; font-size: 9.5px; min-width: 16px; padding: 0 4px; line-height: 15px; }
    /* floating buttons and toasts clear the tab bar */
    .dv2-floating { bottom: calc(76px + env(safe-area-inset-bottom, 0px)) !important; }
    .dv2-desktop-only { display: none !important; }
    /* the quick-create button covered page content; search (top bar) already creates things */
    .dv2-fab { display: none !important; }
    .dv2-chat-launcher button, .dv2-chat-launcher { transform: scale(.85); transform-origin: bottom left; }
    .dv2-mobile-only { display: grid !important; }
    .dv2-header-subtitle { display: none; }
    .dv2-responsive-grid { grid-template-columns: 1fr !important; }
    .dv2-responsive-grid-2 { grid-template-columns: 1fr 1fr !important; }
    .dv2-kpi-hero-grid { grid-template-columns: 1fr !important; }
  }
  @media (prefers-reduced-motion: reduce) {
    .dv2-side, .dv2-nav { transition: none; }
  }
`

/** Titles for routes that aren't in the sidebar, for the top-bar breadcrumb. */
const EXTRA_TITLES: Record<string, string> = {
  'plan-usage': 'الباقة والاستخدام',
  account: 'الحساب',
  billing: 'الفوترة',
  pricing: 'الخطط',
  help: 'الدعم',
  'audit-log': 'سجل التدقيق',
  'calls-analytics': 'تحليلات المكالمات',
  'whatsapp-analytics': 'تحليلات واتساب',
  tools: 'الأدوات',
  'analysis-groups': 'مجموعات التحليل',
  'inbound-services': 'الخدمات الواردة',
  'outbound-services': 'الخدمات الصادرة',
}

export function DashboardV2Layout() {
  useAppManifest('/dashboard-manifest.json')
  useSystemChrome('#0F0F0F')
  const navigate = useNavigate()
  const location = useLocation()
  const { companyId, isDemo, accountError, refreshAccount, businessType, hasModule, canOpen, can, companyName, isOwner, accountLoading, companySettings, isSubscribed } = useWorkspace()
  const showBookings = hasModule('bookings')
  // Theme preference: light / dark / follow the system ("تلقائي"), set from the account menu.
  const [themePref, setThemePref] = useState<ThemePref>(() => {
    const v = readStored(THEME_KEY)
    return v === 'dark' || v === 'system' ? v : 'light'
  })
  const [systemDark, setSystemDark] = useState(() => {
    try { return window.matchMedia('(prefers-color-scheme: dark)').matches } catch { return true }
  })
  useEffect(() => {
    if (themePref !== 'system') return
    let mq: MediaQueryList
    try { mq = window.matchMedia('(prefers-color-scheme: dark)') } catch { return }
    const onChange = () => setSystemDark(mq.matches)
    onChange()
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [themePref])
  const theme: 'light' | 'dark' = themePref === 'system' ? (systemDark ? 'dark' : 'light') : themePref
  // Paint the page itself in the dashboard colour so phones never show a white strip under the tab bar.
  useEffect(() => {
    const app = document.querySelector('.dv2-app') as HTMLElement | null
    const color = app ? getComputedStyle(app).backgroundColor : ''
    const prev = [document.documentElement.style.background, document.body.style.background]
    if (color) { document.documentElement.style.background = color; document.body.style.background = color }
    return () => { document.documentElement.style.background = prev[0]; document.body.style.background = prev[1] }
  }, [theme])
  const [collapsed, setCollapsed] = useState(() => readStored(COLLAPSE_KEY) === '1')
  const [moreOpen, setMoreOpen] = useState(false)
  const colRef = useRef<HTMLDivElement>(null)
  const { data: tickets } = useSupportTickets(companyId, isDemo)
  const openTicketCount = (tickets || []).filter((t) => t.status === 'open').length
  // The phone sheet: "more" (items not in the tab bar) or the full menu (from the top-bar toggle).
  const [openFolds, setOpenFolds] = useState<Set<string>>(new Set())
  const toggleFold = (t: string) => setOpenFolds((p) => { const n = new Set(p); if (n.has(t)) n.delete(t); else n.add(t); return n })
  const [sheetMode, setSheetMode] = useState<'more' | 'all'>('more')
  useViewportFitCover()

  // First sign-in: an owner whose company has no agent yet and has not skipped setup is taken to the onboarding page.
  const onOnboarding = /\/onboarding\/?$/.test(location.pathname)
  // The dashboard is held back (blank screen) until this check finishes, so a new owner never sees it flash before the redirect.
  const [checkedFor, setCheckedFor] = useState<string | null>(null)
  // The signup page leaves a flag so the entry scene also plays when a brand-new account lands on the onboarding page.
  const [playIntro, setPlayIntro] = useState(() => { try { return sessionStorage.getItem('madar_entry') === '1' } catch { return false } })
  const endIntro = useCallback(() => { try { sessionStorage.removeItem('madar_entry') } catch { /* storage unavailable */ } setPlayIntro(false) }, [])
  // Only a subscribed owner is sent there: a free account can't create an agent, so it lands on the dashboard and its pricing page instead.
  const needsGate = !isDemo && !!companyId && isOwner && !accountLoading && !onOnboarding && !companySettings?.onboarded && isSubscribed
  useEffect(() => {
    if (!needsGate || !companyId || checkedFor === companyId) return
    let live = true
    void supabase.from('agent_links').select('agent_id', { count: 'exact', head: true }).eq('company_id', companyId).then(({ count, error }) => {
      if (!live) return
      if (!error && count === 0) { setPlayIntro(true); navigate('/dashboard/onboarding', { replace: true }) }
      else setCheckedFor(companyId)
    })
    return () => { live = false }
  }, [needsGate, companyId, checkedFor, navigate])

  useEffect(() => {
    setMoreOpen(false)
    colRef.current?.scrollTo({ top: 0 })
  }, [location.pathname])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        requestOpenSearch()
      }
      if (e.key === 'Escape') setMoreOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function changeTheme(pref: ThemePref) {
    setThemePref(pref)
    writeStored(THEME_KEY, pref)
  }
  function toggleCollapsed() {
    setCollapsed((v) => {
      writeStored(COLLAPSE_KEY, v ? '0' : '1')
      return !v
    })
  }
  /** Top-bar toggle: collapses the sidebar on desktop, opens the full menu on phones. */
  function toggleSidebar() {
    let phone = false
    try { phone = window.matchMedia('(max-width: 900px)').matches } catch { /* old browser: treat as desktop */ }
    if (phone) { setSheetMode('all'); setMoreOpen(true) } else toggleCollapsed()
  }

  const base = isDemo ? '/demo-review' : '/dashboard'
  // Same layout as the reference platform: a switch at the top of the sidebar between four areas
  // (agents, customer experience, studio, developers), each with its own groups. The team and
  // settings pages sit in a folded group at the bottom of every area.
  const ALL_NAV_GROUPS: { title: string; section: Section | 'all'; fold?: boolean; items: NavItem[] }[] = [
    { title: 'الرؤى', section: 'cx', items: [
      { label: 'نظرة عامة', short: 'الرئيسية', path: base, icon: <LayoutDashboard size={16} /> },
      { label: 'رؤى مدار', short: 'الرؤى', path: `${base}/insights/ai`, icon: <Sparkles size={16} />, module: 'voice' },
    ] },
    { title: 'المكالمات', section: 'cx', items: [
      { label: 'خدمات الوارد', short: 'الوارد', path: `${base}/inbound-services`, icon: <PhoneIncoming size={16} />, module: 'voice', perm: 'integrations.manage' },
      { label: 'خدمات الصادر', short: 'الصادر', path: `${base}/outbound-services`, icon: <PhoneOutgoing size={16} />, module: 'voice', perm: 'integrations.manage' },
      { label: 'سجل المكالمات', short: 'المكالمات', path: `${base}/call-logs`, icon: <ClipboardList size={16} />, module: 'voice' },
    ] },
    { title: 'صندوق الوارد', section: 'cx', items: [
      { label: 'الدردشة على الموقع', short: 'المحادثات', path: `${base}/conversations`, icon: <MessageSquare size={16} />, module: 'conversations' },
      { label: 'واتساب', path: `${base}/whatsapp`, icon: <Send size={16} />, module: 'conversations', perm: 'conversations.view' },
      { label: 'إنستغرام', path: `${base}/instagram`, icon: <Camera size={16} />, module: 'conversations' },
      { label: 'صندوق البريد', short: 'البريد', path: `${base}/email-inbox`, icon: <Mail size={16} />, module: 'conversations' },
    ] },
    { title: '', section: 'cx', items: [
      { label: 'التذاكر', path: `${base}/tickets`, icon: <Ticket size={16} />, badge: openTicketCount || undefined, module: 'tickets' },
      { label: 'جهات الاتصال', short: 'العملاء', path: `${base}/patients`, icon: <Users size={16} />, module: 'customers' },
    ] },
    { title: 'البناء', section: 'agents', items: [
      { label: 'الوكلاء', path: `${base}/agents`, icon: <Bot size={16} />, perm: 'agent.settings' },
      { label: 'الأدوات', path: `${base}/tools`, icon: <Wrench size={16} />, module: 'voice', perm: 'agent.settings' },
      { label: 'قاعدة المعرفة', short: 'المعرفة', path: `${base}/knowledge-base`, icon: <BookOpen size={16} />, module: 'knowledge_base' },
      { label: 'مجموعات التحليل', short: 'التحليل', path: `${base}/analysis-groups`, icon: <ListChecks size={16} />, module: 'voice', perm: 'agent.settings' },
      // Post-call WhatsApp follow-ups for voice companies; others keep the booking reminders under the same name.
      canOpen('voice')
        ? { label: 'المتابعات', path: `${base}/followups`, icon: <BellRing size={16} />, perm: 'agent.settings' }
        : { label: 'المتابعات', path: `${base}/reminders`, icon: <BellRing size={16} />, module: 'reminders' },
    ] },
    { title: 'التكاملات', section: 'agents', items: [
      { label: 'الإضافات', path: `${base}/plugins`, icon: <Globe size={16} />, perm: 'integrations.manage' },
    ] },
    { title: 'الاستوديو', section: 'studio', items: [
      { label: 'الأصوات', path: `${base}/voices`, icon: <AudioLines size={16} />, module: 'voice' },
    ] },
    { title: 'المطورون', section: 'dev', items: [
      { label: 'واجهات المطور', short: 'المطورون', path: `${base}/developers`, icon: <Code2 size={16} />, perm: 'integrations.manage' },
    ] },
    { title: 'الإعدادات', section: 'all', fold: true, items: [
      { label: 'مساحات عملي', short: 'المساحة', path: `${base}/workspaces`, icon: <Layers size={16} /> },
      { label: 'الفريق والصلاحيات', short: 'الفريق', path: `${base}/team`, icon: <UsersRound size={16} />, perm: 'team.manage' },
      { label: 'الإعدادات', path: `${base}/settings`, icon: <Settings size={16} /> },
    ] },
  ]
  // Drop items for modules this company doesn't have, then any group left empty.
  const VISIBLE_GROUPS = ALL_NAV_GROUPS
    .map((g) => ({ ...g, items: g.items.filter((it) => (!it.module || canOpen(it.module)) && (!it.perm || can(it.perm))) }))
    .filter((g) => g.items.length > 0)
  const allItems = VISIBLE_GROUPS.flatMap((g) => g.items)

  const path = location.pathname
  const isActive = (p: string) => {
    // «نظرة عامة» also covers the insights tabs (agents, calls, WhatsApp), but not the AI insights page.
    if (p === base) return path === base || path === `${base}/` || (path.startsWith(`${base}/insights`) && !path.startsWith(`${base}/insights/ai`))
    return path === p || path.startsWith(`${p}/`)
  }
  // The area shown: the one holding the open page, or the one last picked in the switch.
  const sections = SECTIONS.filter((s) => VISIBLE_GROUPS.some((g) => g.section === s.id))
  const pageSection = VISIBLE_GROUPS.find((g) => g.section !== 'all' && g.items.some((it) => isActive(it.path)))?.section as Section | undefined
  const [pickedSection, setPickedSection] = useState<Section | null>(null)
  useEffect(() => { setPickedSection(null) }, [path])
  const section: Section = pickedSection ?? pageSection ?? 'cx'
  const NAV_GROUPS = VISIBLE_GROUPS.filter((g) => g.section === section || g.section === 'all')
  const pickSection = (s: Section) => {
    const first = VISIBLE_GROUPS.find((g) => g.section === s)?.items[0]
    if (first) navigate(first.path)
    setPickedSection(s)
  }

  // Phone tab bar: home, conversations, bookings (or customers when the company
  // has no bookings), knowledge base, then "more" with everything else. Slots for
  // modules the company lacks are backfilled from the remaining items.
  const preferred = [base, `${base}/conversations`, showBookings ? `${base}/bookings` : `${base}/patients`, `${base}/knowledge-base`]
  const tabItems = preferred.map((p) => allItems.find((it) => it.path === p)).filter((it): it is NavItem => !!it)
  for (const it of allItems) {
    if (tabItems.length >= 4) break
    if (!tabItems.includes(it)) tabItems.push(it)
  }
  const moreGroups = VISIBLE_GROUPS
    .map((g) => ({ ...g, items: g.items.filter((it) => !tabItems.includes(it)) }))
    .filter((g) => g.items.length > 0)
  const moreActive = moreGroups.some((g) => g.items.some((it) => isActive(it.path)))
  const moreBadge = moreGroups.reduce((n, g) => n + g.items.reduce((m, it) => m + (it.badge || 0), 0), 0)


  // Top-bar title: the current page.
  const activeItem = allItems.find((it) => isActive(it.path))
  const subPath = location.pathname.slice(base.length + 1).split('/')[0]
  const pageTitle = activeItem?.label || EXTRA_TITLES[subPath] || 'الرئيسية'
  const company = companyName || 'مدار'
  const hasPageNews = RELEASES.some((r) => r.link && r.link === subPath)

  const navButton = (item: NavItem) => {
    const btn = (
      <button
        key={item.path}
        type="button"
        className={`dv2-nav${isActive(item.path) ? ' is-active' : ''}`}
        aria-current={isActive(item.path) ? 'page' : undefined}
        aria-label={collapsed ? item.label : undefined}
        onClick={() => navigate(item.path)}
      >
        {isActive(item.path) && <motion.span className="dv2-pill" layoutId={`dv2-nav-pill-${section}-${collapsed ? 'c' : 'o'}`} transition={PILL_SPRING} />}
        {item.icon}
        {!collapsed && <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>}
        {item.badge != null && <i className="dv2-badge">{item.badge}</i>}
      </button>
    )
    return collapsed
      ? <Tooltip key={item.path} label={item.label} side="bottom" style={{ display: 'flex', width: '100%' }}>{btn}</Tooltip>
      : btn
  }

  // First run: the entry scene covers everything (the dashboard is never drawn) until the first-run check is done and the scene has played.
  const checking = needsGate && checkedFor !== companyId
  // Before the account has loaded for the first time we do not know whether this is a first run, so nothing is drawn yet.
  const accountSeen = useRef(false)
  if (!accountLoading) accountSeen.current = true
  if (!isDemo && accountLoading && !accountSeen.current && !onOnboarding && !playIntro) {
    return <div className="dv2-scope" dir="rtl" data-theme={theme} style={{ minHeight: '100dvh', background: 'var(--surface-canvas)' }} aria-busy="true" />
  }
  if (checking || playIntro) {
    return (
      <>
        {onOnboarding && (
          <div className="dv2-scope" dir="rtl" data-theme={theme} style={{ minHeight: '100dvh', background: 'var(--surface-canvas)' }}>
            <ToastProvider><style>{SHELL_CSS}</style><Outlet /></ToastProvider>
          </div>
        )}
        <EntryScene ready={!checking} onDone={endIntro} />
      </>
    )
  }

  // The onboarding page owns the whole screen: no sidebar or top bar.
  if (onOnboarding) {
    return (
      <div className="dv2-scope" dir="rtl" data-theme={theme} style={{ minHeight: '100dvh', background: 'var(--surface-canvas)' }}>
        <ToastProvider><style>{SHELL_CSS}</style><Outlet /></ToastProvider>
      </div>
    )
  }

  return (
    // ToastProvider sits inside the scope so its toast stack inherits the tokens.
    <div className="dv2-scope dv2-app" dir="rtl" data-theme={theme} style={{ ['--side-w' as string]: collapsed ? '64px' : '252px' }}>
    <ToastProvider>
      <style>{SHELL_CSS + TOPBAR_CSS}</style>

      {/* The area rail at the screen's edge: agents, studio and customer experience at the top; help and developers at the bottom. */}
      <nav className="dv2-rail" aria-label="أقسام المنصة">
        <img className="dv2-rail-logo" src="/logo-orbit.png" alt="مدار" />
        {sections.filter((s) => s.id !== 'dev').map((s) => (
          <Tooltip key={s.id} label={s.label} side="bottom">
            <button type="button" aria-label={s.label} aria-current={section === s.id ? 'true' : undefined} onClick={() => pickSection(s.id)}>{section === s.id && <motion.span className="dv2-pill" layoutId="dv2-rail-pill" transition={PILL_SPRING} />}{s.icon}</button>
          </Tooltip>
        ))}
        <div className="dv2-rail-foot">
          <Tooltip label="الدعم" side="top">
            <button type="button" aria-label="الدعم" aria-current={path.startsWith(`${base}/help`) ? 'true' : undefined} onClick={() => navigate(`${base}/help`)}>{path.startsWith(`${base}/help`) && <motion.span className="dv2-pill" layoutId="dv2-rail-pill" transition={PILL_SPRING} />}<Headset size={20} /></button>
          </Tooltip>
          {sections.some((s) => s.id === 'dev') && (
            <Tooltip label="المطورون" side="top">
              <button type="button" aria-label="المطورون" aria-current={section === 'dev' ? 'true' : undefined} onClick={() => pickSection('dev')}>{section === 'dev' && <motion.span className="dv2-pill" layoutId="dv2-rail-pill" transition={PILL_SPRING} />}<Code2 size={20} /></button>
            </Tooltip>
          )}
        </div>
      </nav>

      <aside className={`dv2-side${collapsed ? ' is-collapsed' : ''}`} aria-label="القائمة الرئيسية">
        <div className="dv2-logo">
          {!collapsed && <span>{SECTIONS.find((s) => s.id === section)?.label}</span>}
        </div>
        {!collapsed && <WorkspaceSwitcher name={companyName} base={base} />}
        <nav style={{ display: 'flex', flexDirection: 'column', gap: 1, flex: 1 }}>
          {NAV_GROUPS.map((group, gi) => {
            const folded = !!group.fold && !collapsed && !openFolds.has(group.title) && !group.items.some((it) => isActive(it.path))
            return (
              <div key={group.title || gi} style={{ display: 'flex', flexDirection: 'column', gap: 1, ...(group.section === 'all' ? { marginTop: 'auto' } : {}) }}>
                {group.title && (group.fold && !collapsed ? (
                  <button type="button" className="dv2-nav-group dv2-nav-fold" aria-expanded={!folded} onClick={() => toggleFold(group.title)}>
                    <span>{group.title}</span><ChevronDown size={13} style={{ transform: folded ? 'rotate(90deg)' : undefined }} />
                  </button>
                ) : <div className="dv2-nav-group">{group.title}</div>)}
                {!folded && group.items.map(navButton)}
              </div>
            )
          })}
        </nav>
      </aside>

      <div className="dv2-col" ref={colRef}>
        <TopBar
          base={base}
          routeKey={location.pathname}
          pageTitle={pageTitle}
          hasPageNews={hasPageNews}
          themePref={themePref}
          onThemeChange={changeTheme}
          sidebarCollapsed={collapsed}
          onToggleSidebar={toggleSidebar}
        />
        {!isDemo && accountError && (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flex: 'none',
            padding: '10px 20px', background: 'var(--bad-bg)', borderBottom: '1px solid var(--danger-200)',
            color: 'var(--bad)', fontSize: 13, fontWeight: 500,
          }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><AlertTriangle size={16} /> {accountError}</span>
            <button type="button" className="dv2-link" onClick={() => refreshAccount()} style={{ color: 'inherit', textDecoration: 'underline', marginTop: 0, fontSize: 13 }}>إعادة المحاولة</button>
          </div>
        )}
        <main className="dv2-content dv2-main">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: DURATION_MEDIUM, ease: EASE_OUT }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <nav className="dv2-tabbar" aria-label="التنقل">
        {tabItems.map((it) => (
          <button
            key={it.path}
            type="button"
            className={isActive(it.path) ? 'is-active' : undefined}
            aria-current={isActive(it.path) ? 'page' : undefined}
            onClick={() => navigate(it.path)}
          >
            {it.icon}
            <span className="dv2-tab-label">{it.short || it.label}</span>
            {it.badge != null && <i className="dv2-badge">{it.badge}</i>}
          </button>
        ))}
        {moreGroups.length > 0 && (
          <button type="button" className={moreActive || moreOpen ? 'is-active' : undefined} onClick={() => { setSheetMode('more'); setMoreOpen(true) }} aria-haspopup="dialog" aria-expanded={moreOpen}>
            <MoreHorizontal size={18} />
            <span className="dv2-tab-label">المزيد</span>
            {moreBadge > 0 && <i className="dv2-badge">{moreBadge}</i>}
          </button>
        )}
      </nav>
      <AnimatePresence>
        {moreOpen && (
          <>
            <motion.div
              key="scrim" className="dv2-sheet-scrim" onClick={() => setMoreOpen(false)}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
            />
            <motion.div
              key="sheet" className="dv2-sheet" role="dialog" aria-modal="true" aria-label={sheetMode === 'all' ? 'القائمة' : 'المزيد'}
              initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 420, damping: 40 }}
            >
              <div className="dv2-sheet-grip" />
              <div className="dv2-sheet-head">
                <h3>{sheetMode === 'all' ? 'القائمة' : 'المزيد'}</h3>
                <button type="button" className="dv2-icon-btn" onClick={() => setMoreOpen(false)} aria-label="إغلاق"><X size={18} /></button>
              </div>
              {(sheetMode === 'all' ? VISIBLE_GROUPS : moreGroups).map((g, gi) => (
                <div key={g.title || gi} style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {g.title && <div className="dv2-nav-group">{g.title}</div>}
                  {g.items.map((it) => (
                    <button key={it.path} type="button" className={`dv2-nav${isActive(it.path) ? ' is-active' : ''}`} onClick={() => navigate(it.path)}>
                      {it.icon}
                      <span style={{ flex: 1 }}>{it.label}</span>
                      {it.badge != null && <i className="dv2-badge">{it.badge}</i>}
                    </button>
                  ))}
                </div>
              ))}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <GlobalSearch base={base} />
      <SupportChat />
      <ProductTour />
      <SubscribeDialog />
      <WhatsNew base={base} />
      <ShortcutsOverlay />
      {showBookings && (
        <span className="dv2-mobile-only"><Fab actions={[{ label: 'موعد جديد', icon: <Plus size={15} />, onClick: () => navigate(`${base}/bookings?new=1`) }]} /></span>
      )}
    </ToastProvider>
    </div>
  )
}

/** The workspace card at the top of the sidebar: shows the current workspace and lists the workspaces the person can open. */
function WorkspaceSwitcher({ name, base }: { name: string; base: string }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])
  const label = name || 'مساحة العمل'
  return (
    <div className="dv2-ws" ref={ref}>
      <button type="button" className="dv2-ws-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <WorkspaceAvatar name={label} size={30} />
        <span className="dv2-ws-txt"><small>مساحة العمل</small><b>{label}</b></span>
        <ChevronDown size={15} style={{ color: 'var(--dim)', transform: open ? 'rotate(180deg)' : undefined, transition: 'transform 160ms' }} />
      </button>
      {open && (
        <div className="dv2-ws-menu" role="menu">
          <button type="button" role="menuitemradio" aria-checked="true" className="dv2-ws-item" onClick={() => { setOpen(false); navigate(base) }}>
            <WorkspaceAvatar name={label} size={24} /><span style={{ flex: 1 }}>{label}</span><Check size={15} />
          </button>
          <div className="dv2-ws-sep" />
          <button type="button" role="menuitem" className="dv2-ws-item" style={{ color: 'var(--muted)' }} onClick={() => { setOpen(false); navigate(`${base}/workspaces`) }}>كل مساحات العمل</button>
        </div>
      )}
    </div>
  )
}
