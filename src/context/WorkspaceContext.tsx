import { createContext, useContext, useState, useEffect, useMemo, useCallback, type ReactNode } from 'react'
import { resolveModules, parseOverrides, isBusinessType, type ModuleId, type ModuleOverrides } from '../dashboard/modules'
import type { PackageType } from '../types/dashboard'
import type { BusinessType } from '../types'
import { supabase, signOut } from '../lib/supabase'
import { useLocation, useNavigate } from 'react-router-dom'
import { ToastProvider } from '../components/clinicOS/ui/Toast'
import { CLINIC_PLANS, AI_RECEPTIONIST_DEMO, getUsageMetrics, type UsageMetric } from '../lib/clinicOSProduct'
import { DEMO_COMPANY } from '../lib/demoData'
import { effectivePermissions, MODULE_VIEW_PERMISSION } from '../lib/permissions'

export interface ClinicUsageSummary {
  bookings: number
  conversations: number
  afterHours: number
  lostOpportunities: number
  smartCallMinutes: number
  recoveredCalls: number
  humanHandoffs: number
}

interface WorkspaceContextValue {
  /** Which industry this workspace is. Terminology is neutral everywhere, so this
   *  steers example copy and provisioning rather than labels. */
  businessType: BusinessType
  /** Sections this company can see: the industry preset plus admin overrides. */
  modules: ReadonlySet<ModuleId>
  hasModule: (id: ModuleId) => boolean
  /** The section exists for this company and this member may open it. */
  canOpen: (id: ModuleId) => boolean
  /** Whether this member holds a permission (the account owner holds all). */
  can: (permission: string) => boolean
  packageType: PackageType
  setPackageType: (p: PackageType) => void
  companyName: string
  userName: string
  userEmail: string
  companyPhone: string
  companyEmail: string
  companyCity: string
  companyLogoUrl: string
  companySettings: Record<string, unknown>
  companyId: string | null
  isOwner: boolean
  staffRole: string | null
  accountLoading: boolean
  accountError: string | null
  isDemo: boolean
  isSubscribed: boolean
  planTier: string
  subscriptionStatus: string | null
  subscriptionStartDate: string | null
  subscriptionEndDate: string | null
  usageCycleStart: string | null
  usageCycleEnd: string | null
  usageMetrics: UsageMetric[]
  usageSummary: ClinicUsageSummary
  refreshAccount: () => Promise<void>
  logout: () => void
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

const PACKAGE_KEY = 'clinicos_package'

export const WorkspaceProvider = ({ children }: { children: ReactNode }) => {
  const navigate = useNavigate()
  const location = useLocation()
  const [packageType, setPackageTypeState] = useState<PackageType>(() =>
    (localStorage.getItem(PACKAGE_KEY) as PackageType) || 'whatsapp'
  )
  const [companyName, setCompanyName] = useState('')
  const [userName, setUserName] = useState('')
  const [userEmail, setUserEmail] = useState('')
  const [companyPhone, setCompanyPhone] = useState('')
  const [companyEmail, setCompanyEmail] = useState('')
  const [companyCity, setCompanyCity] = useState('')
  const [businessType, setBusinessType] = useState<BusinessType>('other')
  const [moduleOverrides, setModuleOverrides] = useState<ModuleOverrides>({})
  const [companyLogoUrl, setCompanyLogoUrl] = useState('')
  const [companySettings, setCompanySettings] = useState<Record<string, unknown>>({})
  const [companyId, setCompanyId] = useState<string | null>(null)
  const [isOwner, setIsOwner] = useState(false)
  const [staffRole, setStaffRole] = useState<string | null>(null)
  const [staffPermissions, setStaffPermissions] = useState<unknown>(null)
  const [isDemo, setIsDemo] = useState(false)
  const [accountLoading, setAccountLoading] = useState(true)
  const [accountError, setAccountError] = useState<string | null>(null)
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [planTier, setPlanTier] = useState('free')
  const [subscriptionStatus, setSubscriptionStatus] = useState<string | null>(null)
  const [subscriptionStartDate, setSubscriptionStartDate] = useState<string | null>(null)
  const [subscriptionEndDate, setSubscriptionEndDate] = useState<string | null>(null)
  const [usageCycleStart, setUsageCycleStart] = useState<string | null>(null)
  const [usageCycleEnd, setUsageCycleEnd] = useState<string | null>(null)
  const [baseUsageMetrics, setUsageMetrics] = useState<UsageMetric[]>([])
  // Voice minutes counted from the company's own agents' calls; moves live (see below).
  const [voiceUsage, setVoiceUsage] = useState<{ minutes: number; limit: number } | null>(null)
  const [usageSummary, setUsageSummary] = useState<ClinicUsageSummary>({ bookings: 0, conversations: 0, afterHours: 0, lostOpportunities: 0, smartCallMinutes: 0, recoveredCalls: 0, humanHandoffs: 0 })

  const load = async () => {
      setAccountLoading(true)
      setAccountError(null)
      try {
        const demoRoute = location.pathname.includes('/demo-review') || location.pathname.includes('/clinic-os/demo') || location.pathname.startsWith('/try') || location.pathname.startsWith('/quotation-demo')
        setIsDemo(demoRoute)

        if (demoRoute) {
          setCompanyId(DEMO_COMPANY.id)
          setCompanyName(DEMO_COMPANY.name)
          setUserName('مستخدم تجريبي')
          setUserEmail(DEMO_COMPANY.email)
          setCompanyPhone(DEMO_COMPANY.phone)
          setCompanyEmail(DEMO_COMPANY.email)
          setCompanyCity(DEMO_COMPANY.city)
          // The demo previews any industry's module set with ?industry=real_estate|ecommerce; it sticks for
          // the session so in-app links (which drop the query) keep the same preset. The data is the same neutral company.
          const demoIndustry = new URLSearchParams(location.search).get('industry')
          if (isBusinessType(demoIndustry)) sessionStorage.setItem('madar_demo_industry', demoIndustry)
          const storedIndustry = sessionStorage.getItem('madar_demo_industry')
          const demoType = isBusinessType(storedIndustry) ? storedIndustry : 'clinic'
          setBusinessType(demoType)
          setModuleOverrides({})
          setCompanyLogoUrl('')
          setCompanySettings({})
          setIsOwner(true)
          setStaffRole(null)
          setStaffPermissions(null)
          setIsSubscribed(true)
          setSubscriptionStatus('active')
          const cycleStart = new Date().toISOString().slice(0, 10)
          const cycleEnd = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10)
          setSubscriptionStartDate(cycleStart)
          setSubscriptionEndDate(cycleEnd)
          setUsageCycleStart(cycleStart)
          setUsageCycleEnd(cycleEnd)
          setUsageMetrics(getUsageMetrics(packageType))
          setUsageSummary({
            bookings: AI_RECEPTIONIST_DEMO.bookings,
            conversations: AI_RECEPTIONIST_DEMO.conversations,
            afterHours: AI_RECEPTIONIST_DEMO.afterHours,
            lostOpportunities: AI_RECEPTIONIST_DEMO.lostOpportunities,
            smartCallMinutes: AI_RECEPTIONIST_DEMO.smartCalls,
            recoveredCalls: AI_RECEPTIONIST_DEMO.recoveredCalls,
            humanHandoffs: AI_RECEPTIONIST_DEMO.humanHandoffs,
          })
          return
        }

        const { data: authData } = await supabase.auth.getUser()
        const user = authData?.user
        if (!user) {
          navigate(`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`, { replace: true })
          return
        }

        const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
        if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
          navigate(`/mfa-challenge?redirect=${encodeURIComponent(location.pathname)}`, { replace: true })
          return
        }

        setUserEmail(user.email || '')

        const companyColumns = 'id, name, owner_phone, owner_email, city, logo_url, business_type, clinic_settings, package_type, clinic_plan_code, plan_tier, status, subscription_status, subscription_start_date, subscription_end_date, monthly_usage_cycle_start, monthly_usage_cycle_end'
        const [companyRes, userRes] = await Promise.allSettled([
          supabase.from('companies').select(companyColumns).eq('auth_user_id', user.id).single(),
          supabase.from('users').select('full_name').eq('id', user.id).single(),
        ])

        let company = companyRes.status === 'fulfilled' ? companyRes.value.data : null
        const userRow = userRes.status === 'fulfilled' ? userRes.value.data : null
        let ownerAccount = Boolean(company)
        let resolvedStaffRole: string | null = null
        let resolvedPermissions: unknown = null

        if (!company) {
          const { data: staffRow } = await supabase
            .from('company_users')
            .select('company_id, role, full_name, permissions')
            .eq('auth_user_id', user.id)
            .maybeSingle()
          if (staffRow?.company_id) {
            resolvedStaffRole = staffRow.role
            resolvedPermissions = staffRow.permissions
            const { data: staffCompany } = await supabase
              .from('companies')
              .select(companyColumns)
              .eq('id', staffRow.company_id)
              .single()
            company = staffCompany
            ownerAccount = false
            if (staffRow.full_name) setUserName(staffRow.full_name)
          }
        }
        setIsOwner(ownerAccount)
        setStaffRole(resolvedStaffRole)
        setStaffPermissions(resolvedPermissions)

        if (!company) {
          setAccountError('تعذر تحميل بيانات الحساب. تواصل مع فريق دعم مدار.')
        }

        if (company?.id) setCompanyId(company.id)
        if (company?.name) setCompanyName(company.name)
        setCompanyPhone(company?.owner_phone || '')
        setCompanyEmail(company?.owner_email || user.email || '')
        setCompanyCity(company?.city || '')
        setBusinessType(isBusinessType(company?.business_type) ? company.business_type : 'other')
        // Read on its own so the dashboard still loads (with the plain industry preset) if the
        // dashboard_modules column hasn't been migrated yet.
        if (company?.id) {
          const { data: modRow, error: modErr } = await supabase
            .from('companies').select('dashboard_modules').eq('id', company.id).maybeSingle()
          setModuleOverrides(modErr ? {} : parseOverrides((modRow as { dashboard_modules?: unknown } | null)?.dashboard_modules))
        } else {
          setModuleOverrides({})
        }
        setCompanyLogoUrl(company?.logo_url || '')
        setCompanySettings((company?.clinic_settings as Record<string, unknown>) || {})
        setSubscriptionStatus(company?.subscription_status || null)
        setSubscriptionStartDate(company?.subscription_start_date || null)
        setSubscriptionEndDate(company?.subscription_end_date || null)
        setUsageCycleStart(company?.monthly_usage_cycle_start || null)
        setUsageCycleEnd(company?.monthly_usage_cycle_end || null)
        const subscribed = Boolean(company && company.status !== 'trial' && company.subscription_status === 'active' && company.subscription_start_date && company.subscription_end_date && company.subscription_end_date >= new Date().toISOString().slice(0, 10))
        setIsSubscribed(subscribed)
        setPlanTier(String((company as { plan_tier?: string } | null)?.plan_tier || 'free'))
        if (userRow?.full_name) setUserName(userRow.full_name)
        if (company?.clinic_plan_code || company?.package_type) {
          const pkg = (company.clinic_plan_code || company.package_type) as PackageType
          setPackageTypeState(pkg)
          localStorage.setItem(PACKAGE_KEY, pkg)

          if (subscribed && company.id) {
            const [limitsRes, usageRes] = await Promise.all([
              supabase.from('clinic_os_usage_limits').select('*').eq('company_id', company.id).maybeSingle(),
              supabase.from('clinic_os_usage').select('*').eq('company_id', company.id).order('cycle_start', { ascending: false }).limit(1).maybeSingle(),
            ])
            const limits = limitsRes.data
            const usage = usageRes.data
            const defaults = CLINIC_PLANS[pkg].limits
            setUsageMetrics([
              { key: 'whatsapp', label: 'محادثات واتساب', used: usage?.whatsapp_conversations_used || 0, limit: limits?.whatsapp_conversations_limit ?? defaults.whatsapp },
              { key: 'ai_messages', label: 'ردود المساعد الذكي', used: usage?.ai_messages_used || 0, limit: limits?.ai_messages_limit ?? defaults.ai_messages },
              { key: 'smart_calls', label: 'دقائق الاتصال الذكي', used: usage?.smart_call_minutes_used || 0, limit: limits?.smart_call_minutes_limit ?? defaults.smart_calls },
              { key: 'reminders', label: 'تذكيرات المواعيد', used: usage?.appointment_reminders_used || 0, limit: limits?.appointment_reminders_limit ?? defaults.reminders },
            ])
            setUsageSummary({
              bookings: usage?.bookings_created || 0,
              conversations: usage?.whatsapp_conversations_used || 0,
              afterHours: usage?.after_hours_conversations || 0,
              lostOpportunities: usage?.lost_opportunities || 0,
              smartCallMinutes: usage?.smart_call_minutes_used || 0,
              recoveredCalls: usage?.missed_call_recoveries || 0,
              humanHandoffs: usage?.human_handoffs || 0,
            })
          } else {
            setUsageMetrics([])
            setUsageSummary({ bookings: 0, conversations: 0, afterHours: 0, lostOpportunities: 0, smartCallMinutes: 0, recoveredCalls: 0, humanHandoffs: 0 })
          }
        }
      } catch {
        // Individual pages expose their own recoverable error states.
      } finally {
        setAccountLoading(false)
      }
    }

  useEffect(() => {
    load()
  }, [location.pathname])

  const setPackageType = (p: PackageType) => {
    setPackageTypeState(p)
    localStorage.setItem(PACKAGE_KEY, p)
  }

  // Live voice usage: counted by the nabrah-usage function (on open, every minute, and after each analysed call),
  // written to clinic_os_usage, and pushed to every open screen through realtime.
  useEffect(() => {
    if (accountLoading || isDemo || !companyId) { setVoiceUsage(null); return }
    let cancelled = false
    const refresh = async () => {
      if (document.visibilityState === 'hidden') return
      const { data } = await supabase.functions.invoke('nabrah-usage', { body: {} })
      if (!cancelled && data && !data.error && !data.none) setVoiceUsage({ minutes: Number(data.minutes) || 0, limit: Number(data.limit) || 0 })
    }
    void refresh()
    const timer = setInterval(() => { void refresh() }, 60_000)
    const channel = supabase.channel(`usage-${companyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clinic_os_usage', filter: `company_id=eq.${companyId}` }, (payload) => {
        const row = payload.new as { smart_call_minutes_used?: number } | undefined
        if (row && typeof row.smart_call_minutes_used === 'number') setVoiceUsage((v) => (v ? { ...v, minutes: row.smart_call_minutes_used as number } : v))
      })
      .subscribe()
    return () => { cancelled = true; clearInterval(timer); void supabase.removeChannel(channel) }
  }, [accountLoading, isDemo, companyId])

  const usageMetrics = useMemo<UsageMetric[]>(() => {
    if (!voiceUsage || voiceUsage.limit <= 0) return baseUsageMetrics
    const calls: UsageMetric = { key: 'smart_calls', label: 'دقائق الاتصال الذكي', used: voiceUsage.minutes, limit: voiceUsage.limit }
    return baseUsageMetrics.some((m) => m.key === 'smart_calls') ? baseUsageMetrics.map((m) => (m.key === 'smart_calls' ? calls : m)) : [...baseUsageMetrics, calls]
  }, [baseUsageMetrics, voiceUsage])

  const modules = useMemo(() => resolveModules(businessType, moduleOverrides), [businessType, moduleOverrides])
  const hasModule = useCallback((id: ModuleId) => modules.has(id), [modules])
  const myPermissions = useMemo(() => effectivePermissions(staffRole, staffPermissions), [staffRole, staffPermissions])
  const can = useCallback((permission: string) => isOwner || isDemo || myPermissions.has(permission), [isOwner, isDemo, myPermissions])
  const canOpen = useCallback((id: ModuleId) => modules.has(id) && can(MODULE_VIEW_PERMISSION[id]), [modules, can])

  const logout = async () => {
    await signOut()
    localStorage.removeItem(PACKAGE_KEY)
    navigate('/login', { replace: true })
  }

  return (
    <WorkspaceContext.Provider value={{ businessType, modules, hasModule, canOpen, can, packageType, setPackageType, companyName, userName, userEmail, companyPhone, companyEmail, companyCity, companyLogoUrl, companySettings, companyId, isOwner, staffRole, accountLoading, accountError, isDemo, isSubscribed, planTier, subscriptionStatus, subscriptionStartDate, subscriptionEndDate, usageCycleStart, usageCycleEnd, usageMetrics, usageSummary, refreshAccount: load, logout }}>
      <ToastProvider>
        {children}
      </ToastProvider>
    </WorkspaceContext.Provider>
  )
}

export const useWorkspace = () => {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider')
  return ctx
}
