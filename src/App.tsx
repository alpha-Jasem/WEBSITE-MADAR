import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { Suspense, lazy, useEffect } from 'react'
import { LanguageProvider } from './context/LanguageContext'
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext'
import { ProtectedRoute } from './components/shared/ProtectedRoute'
import { ModuleRoute, PermissionRoute } from './dashboard/components/ModuleRoute'
import { SubscriptionGate } from './dashboard/components/SubscribeDialog'
import { ErrorBoundary, reloadForFreshAssets } from './components/shared/ErrorBoundary'
import { Login } from './pages/Login'
import { SitePreview } from './pages/SitePreview'
import { ForgotPassword } from './pages/ForgotPassword'
import { ResetPassword } from './pages/ResetPassword'
import { AuthCallback } from './pages/AuthCallback'
import { NotFound } from './pages/NotFound'
// Note: WorkspaceProvider wraps only /dashboard/* routes (protected)

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

// The old sales demo links (/demo/#clinic, #realestate, #store) now open the real dashboard demo.
const DEMO_HASH_INDUSTRY: Record<string, string> = { clinic: 'clinic', realestate: 'real_estate', store: 'ecommerce' }
function DemoRedirect() {
  const { hash } = useLocation()
  const industry = DEMO_HASH_INDUSTRY[hash.replace('#', '')]
  return <Navigate to={industry ? `/demo-review?industry=${industry}` : '/demo-review'} replace />
}

// Strip ?fresh= from URL without reload
if (typeof window !== 'undefined') {
  const url = new URL(window.location.href)
  if (url.searchParams.has('fresh')) {
    url.searchParams.delete('fresh')
    window.history.replaceState(null, '', url.pathname + (url.search || '') + url.hash)
  }
}


const MarketerPortal    = lazy(() => import('./pages/MarketerPortal'))
// /jasem opens the owner's own admin layout (the flag lasts for this tab); /admin is Faisal's console
const OwnerEntry = () => { try { sessionStorage.removeItem('madar_admin_faisal') } catch { /* storage unavailable */ } return <Navigate to="/admin" replace /> }
// /faisal opens Faisal's console (the flag lasts for this tab); /admin is the owner's layout
const FaisalEntry = () => { try { sessionStorage.setItem('madar_admin_faisal', '1') } catch { /* storage unavailable */ } return <Navigate to="/admin" replace /> }
const AdminDashboard    = lazy(() => import('./pages/AdminDashboard').then(m => ({ default: m.AdminDashboard })))

// ClinicOS
const ClinicOSLoginPage    = lazy(() => import('./pages/clinicOS/ClinicOSLogin').then(m => ({ default: m.ClinicOSLogin })))
const ClinicOSSignupPage   = lazy(() => import('./pages/clinicOS/ClinicOSSignup').then(m => ({ default: m.ClinicOSSignup })))
const DemoSignupPage       = lazy(() => import('./pages/clinicOS/DemoSignup').then(m => ({ default: m.DemoSignup })))
const DemoConfirmPage      = lazy(() => import('./pages/clinicOS/DemoConfirm').then(m => ({ default: m.DemoConfirm })))
const PackageSelectorPage  = lazy(() => import('./pages/clinicOS/PackageSelector').then(m => ({ default: m.PackageSelector })))
const MfaChallengePage     = lazy(() => import('./pages/clinicOS/MfaChallenge').then(m => ({ default: m.MfaChallenge })))

// The dashboard, shared by real tenants and the /demo-review sales tour.
const DashboardV2Layout        = lazy(() => import('./dashboard/components/DashboardV2Layout').then(m => ({ default: m.DashboardV2Layout })))
// The overview follows the reference layout (workspace stats, call performance); the older home stays in Home.tsx, unrouted.
const DashboardV2Home          = lazy(() => import('./dashboard/pages/WorkspaceOverview').then(m => ({ default: m.DashboardV2WorkspaceOverview })))
const DashboardV2Bookings      = lazy(() => import('./dashboard/pages/Bookings').then(m => ({ default: m.DashboardV2Bookings })))
const DashboardV2Customers      = lazy(() => import('./dashboard/pages/Customers').then(m => ({ default: m.DashboardV2Customers })))
const DashboardV2Conversations = lazy(() => import('./dashboard/pages/Conversations').then(m => ({ default: m.DashboardV2Conversations })))
const DashboardV2Reviews       = lazy(() => import('./dashboard/pages/Reviews').then(m => ({ default: m.DashboardV2Reviews })))
const DashboardV2Revenue       = lazy(() => import('./dashboard/pages/Revenue').then(m => ({ default: m.DashboardV2Revenue })))
const DashboardV2Orders        = lazy(() => import('./dashboard/pages/Orders').then(m => ({ default: m.DashboardV2Orders })))
const DashboardV2Reports       = lazy(() => import('./dashboard/pages/Reports').then(m => ({ default: m.DashboardV2Reports })))
const DashboardV2Followups     = lazy(() => import('./dashboard/pages/Followups').then(m => ({ default: m.DashboardV2Followups })))
const DashboardV2Reminders     = lazy(() => import('./dashboard/pages/Reminders').then(m => ({ default: m.DashboardV2Reminders })))
const DashboardV2Integrations  = lazy(() => import('./dashboard/pages/Integrations').then(m => ({ default: m.DashboardV2Integrations })))
const DashboardV2Team             = lazy(() => import('./dashboard/pages/Team').then(m => ({ default: m.DashboardV2Team })))
const DashboardV2SiteWidget       = lazy(() => import('./dashboard/pages/SiteWidget').then(m => ({ default: m.DashboardV2SiteWidget })))
const DashboardV2Plugins          = lazy(() => import('./dashboard/pages/Plugins').then(m => ({ default: m.DashboardV2Plugins })))
const DashboardV2Developers       = lazy(() => import('./dashboard/pages/Developers').then(m => ({ default: m.DashboardV2Developers })))
const DashboardV2Settings      = lazy(() => import('./dashboard/pages/Settings').then(m => ({ default: m.DashboardV2Settings })))
const DashboardV2Services      = lazy(() => import('./dashboard/pages/Services').then(m => ({ default: m.DashboardV2Services })))
const DashboardV2AuditLog      = lazy(() => import('./dashboard/pages/AuditLog').then(m => ({ default: m.DashboardV2AuditLog })))
const DashboardV2Tickets       = lazy(() => import('./dashboard/pages/Tickets').then(m => ({ default: m.DashboardV2Tickets })))
const DashboardV2Agents            = lazy(() => import('./dashboard/pages/Agents').then(m => ({ default: m.DashboardV2Agents })))
const DashboardV2AgentsList        = lazy(() => import('./dashboard/pages/AgentsStudio').then(m => ({ default: m.DashboardV2AgentsList })))
const DashboardV2AgentEditor       = lazy(() => import('./dashboard/pages/AgentsStudio').then(m => ({ default: m.DashboardV2AgentEditor })))
const DashboardV2KnowledgeBase      = lazy(() => import('./dashboard/pages/KnowledgeBase').then(m => ({ default: m.DashboardV2KnowledgeBase })))
const DashboardV2Macros           = lazy(() => import('./dashboard/pages/Macros').then(m => ({ default: m.DashboardV2Macros })))
const DashboardV2TeamChat         = lazy(() => import('./dashboard/pages/TeamChat').then(m => ({ default: m.DashboardV2TeamChat })))
const DashboardV2Voices            = lazy(() => import('./dashboard/pages/Voices').then(m => ({ default: m.DashboardV2Voices })))
const DashboardV2Workspaces = lazy(() => import('./dashboard/pages/WorkspacesList').then(m => ({ default: m.DashboardV2Workspaces })))
const DashboardV2Segments         = lazy(() => import('./dashboard/pages/Segments').then(m => ({ default: m.DashboardV2Segments })))
const DashboardV2Forms            = lazy(() => import('./dashboard/pages/Forms').then(m => ({ default: m.DashboardV2Forms })))
const DashboardV2WhatsApp = lazy(() => import('./dashboard/pages/Conversations').then(m => ({ default: m.DashboardV2WhatsApp })))
const DashboardV2Campaigns        = lazy(() => import('./dashboard/pages/Campaigns').then(m => ({ default: m.DashboardV2Campaigns })))
const DashboardV2LiveOps          = lazy(() => import('./dashboard/pages/LiveOps').then(m => ({ default: m.DashboardV2LiveOps })))
const DashboardV2Zaki             = lazy(() => import('./dashboard/pages/Zaki').then(m => ({ default: m.DashboardV2Zaki })))
const DashboardV2Outreach         = lazy(() => import('./dashboard/pages/Outreach').then(m => ({ default: m.DashboardV2Outreach })))
// The call log reads the voice platform's calls; the older log of synced calls stays in CallLogs.tsx, unrouted.
const DashboardV2CallLogs          = lazy(() => import('./dashboard/pages/VoiceCallLogs').then(m => ({ default: m.DashboardV2VoiceCallLogs })))
const DashboardV2VoiceAgents       = lazy(() => import('./dashboard/pages/VoiceAgents').then(m => ({ default: m.DashboardV2VoiceAgents })))
const DashboardV2CallCampaigns     = lazy(() => import('./dashboard/pages/VoicePlatformPages').then(m => ({ default: m.DashboardV2CallCampaigns })))
const DashboardV2WebCalls          = lazy(() => import('./dashboard/pages/VoicePlatformPages').then(m => ({ default: m.DashboardV2WebCalls })))
const DashboardV2CallWidgets       = lazy(() => import('./dashboard/pages/widgets/WidgetList').then(m => ({ default: () => <m.DashboardV2WidgetList kind="call" /> })))
const DashboardV2ChatWidgets       = lazy(() => import('./dashboard/pages/widgets/WidgetList').then(m => ({ default: () => <m.DashboardV2WidgetList kind="chat" /> })))
const DashboardV2CallWidgetWizard  = lazy(() => import('./dashboard/pages/widgets/CallWidgetWizard').then(m => ({ default: m.DashboardV2CallWidgetWizard })))
const DashboardV2ChatWidgetWizard  = lazy(() => import('./dashboard/pages/widgets/ChatWidgetWizard').then(m => ({ default: m.DashboardV2ChatWidgetWizard })))
const DashboardV2Account           = lazy(() => import('./dashboard/pages/AccountPages').then(m => ({ default: m.DashboardV2Account })))
const DashboardV2Onboarding        = lazy(() => import('./dashboard/pages/Onboarding').then(m => ({ default: m.DashboardV2Onboarding })))
const DashboardV2Pricing           = lazy(() => import('./dashboard/pages/Pricing').then(m => ({ default: m.DashboardV2Pricing })))
const DashboardV2Billing           = lazy(() => import('./dashboard/pages/AccountPages').then(m => ({ default: m.DashboardV2Billing })))
const DashboardV2HelpHome          = lazy(() => import('./dashboard/pages/help/HelpPages').then(m => ({ default: m.DashboardV2HelpHome })))
const DashboardV2HelpNew           = lazy(() => import('./dashboard/pages/help/HelpPages').then(m => ({ default: m.DashboardV2HelpNew })))
const DashboardV2HelpRequests      = lazy(() => import('./dashboard/pages/help/HelpPages').then(m => ({ default: m.DashboardV2HelpRequests })))
const DashboardV2HelpCategory      = lazy(() => import('./dashboard/pages/help/HelpPages').then(m => ({ default: m.DashboardV2HelpCategory })))
const DashboardV2HelpArticle       = lazy(() => import('./dashboard/pages/help/HelpPages').then(m => ({ default: m.DashboardV2HelpArticle })))
const DashboardV2ApiReference      = lazy(() => import('./dashboard/pages/VoicePlatformPages').then(m => ({ default: m.DashboardV2ApiReference })))
const DashboardV2Tools             = lazy(() => import('./dashboard/pages/AgentConfigPages').then(m => ({ default: m.DashboardV2Tools })))
const DashboardV2AnalysisGroups    = lazy(() => import('./dashboard/pages/AgentConfigPages').then(m => ({ default: m.DashboardV2AnalysisGroups })))
const DashboardV2InboundServices   = lazy(() => import('./dashboard/pages/AgentConfigPages').then(m => ({ default: () => <m.DashboardV2VoiceServices direction="inbound" /> })))
// Outbound: the numbers, with a «الحملات» button that opens the call campaigns in a side drawer.
const DashboardV2OutboundServices  = lazy(() => Promise.all([import('./dashboard/pages/AgentConfigPages'), import('./dashboard/pages/VoicePlatformPages')]).then(([a, b]) => ({ default: () => <b.OutboundWithCampaigns renderServices={(extra) => <a.DashboardV2VoiceServices direction="outbound" headExtra={extra} />} /> })))
const DashboardV2AgentAnalytics    = lazy(() => import('./dashboard/pages/AgentAnalytics').then(m => ({ default: m.DashboardV2AgentAnalytics })))
// «الرؤى»: overview, agents, calls and WhatsApp tabs, and the AI insights page.
const DashboardV2InsightsOverview  = lazy(() => import('./dashboard/pages/Insights').then(m => ({ default: m.DashboardV2InsightsOverview })))
const DashboardV2InsightsAgents    = lazy(() => import('./dashboard/pages/Insights').then(m => ({ default: m.DashboardV2InsightsAgents })))
const DashboardV2InsightsVoice     = lazy(() => import('./dashboard/pages/Insights').then(m => ({ default: m.DashboardV2InsightsVoice })))
const DashboardV2InsightsWhatsApp  = lazy(() => import('./dashboard/pages/Insights').then(m => ({ default: m.DashboardV2InsightsWhatsApp })))
const DashboardV2InsightsAI        = lazy(() => import('./dashboard/pages/Insights').then(m => ({ default: m.DashboardV2InsightsAI })))
const DashboardV2Instagram         = lazy(() => import('./dashboard/pages/InboxChannels').then(m => ({ default: m.DashboardV2Instagram })))
const DashboardV2EmailInbox        = lazy(() => import('./dashboard/pages/InboxChannels').then(m => ({ default: m.DashboardV2EmailInbox })))

/** Home: the insights overview for companies with voice agents, the workspace page for the others. */
function DashboardHome() {
  const { canOpen, isSubscribed, isDemo } = useWorkspace()
  // A free account lands on the plain workspace page; the insights need a plan.
  return canOpen('voice') && (isSubscribed || isDemo) ? <DashboardV2InsightsOverview /> : <DashboardV2Home />
}

// The dashboard is mounted twice — once for real tenants and once for the
// unauthenticated sales tour — and both render the identical tree. isDemo is
// derived from the pathname, so the children need no per-mount difference.
// Declared once so a new page can never be added to only one of them.
const dashboardChildRoutes = (
  <>
    {/* Pages tied to an industry module redirect home when the company doesn't have it. */}
    <Route index element={<DashboardHome />} />
    <Route path="overview" element={<DashboardV2Home />} />
    <Route path="insights" element={<ModuleRoute module="voice"><SubscriptionGate title="الرؤى"><DashboardV2InsightsOverview /></SubscriptionGate></ModuleRoute>} />
    <Route path="insights/agents" element={<ModuleRoute module="voice"><SubscriptionGate title="الرؤى"><DashboardV2InsightsAgents /></SubscriptionGate></ModuleRoute>} />
    <Route path="insights/voice" element={<ModuleRoute module="voice"><SubscriptionGate title="الرؤى"><DashboardV2InsightsVoice /></SubscriptionGate></ModuleRoute>} />
    <Route path="insights/whatsapp" element={<ModuleRoute module="voice"><SubscriptionGate title="الرؤى"><DashboardV2InsightsWhatsApp /></SubscriptionGate></ModuleRoute>} />
    <Route path="insights/ai" element={<ModuleRoute module="voice"><SubscriptionGate title="رؤى مدار"><DashboardV2InsightsAI /></SubscriptionGate></ModuleRoute>} />
    <Route path="instagram" element={<ModuleRoute module="conversations"><DashboardV2Instagram /></ModuleRoute>} />
    <Route path="email-inbox" element={<ModuleRoute module="conversations"><DashboardV2EmailInbox /></ModuleRoute>} />
    <Route path="bookings" element={<ModuleRoute module="bookings"><DashboardV2Bookings /></ModuleRoute>} />
    <Route path="patients" element={<ModuleRoute module="customers"><DashboardV2Customers /></ModuleRoute>} />
    <Route path="conversations" element={<ModuleRoute module="conversations"><DashboardV2Conversations /></ModuleRoute>} />
    <Route path="reviews" element={<ModuleRoute module="reviews"><DashboardV2Reviews /></ModuleRoute>} />
    <Route path="revenue" element={<ModuleRoute module="revenue"><DashboardV2Revenue /></ModuleRoute>} />
    <Route path="reports" element={<ModuleRoute module="reports"><DashboardV2Reports /></ModuleRoute>} />
    <Route path="plan-usage" element={<Navigate to="../billing" replace />} />
    <Route path="followups" element={<ModuleRoute module="voice"><PermissionRoute permission="agent.settings"><DashboardV2Followups /></PermissionRoute></ModuleRoute>} />
    <Route path="reminders" element={<ModuleRoute module="reminders"><DashboardV2Reminders /></ModuleRoute>} />
    <Route path="integrations" element={<PermissionRoute permission="integrations.manage"><DashboardV2Integrations /></PermissionRoute>} />
    <Route path="site-widget" element={<PermissionRoute permission="integrations.manage"><DashboardV2SiteWidget /></PermissionRoute>} />
    <Route path="plugins" element={<PermissionRoute permission="integrations.manage"><DashboardV2Plugins /></PermissionRoute>} />
    <Route path="plugins/widgets" element={<ModuleRoute module="voice"><PermissionRoute permission="integrations.manage"><DashboardV2CallWidgets /></PermissionRoute></ModuleRoute>} />
    <Route path="plugins/widgets/:id" element={<ModuleRoute module="voice"><PermissionRoute permission="integrations.manage"><DashboardV2CallWidgetWizard /></PermissionRoute></ModuleRoute>} />
    <Route path="plugins/chat-widgets" element={<PermissionRoute permission="integrations.manage"><DashboardV2ChatWidgets /></PermissionRoute>} />
    <Route path="plugins/chat-widgets/:id" element={<PermissionRoute permission="integrations.manage"><DashboardV2ChatWidgetWizard /></PermissionRoute>} />
    <Route path="onboarding" element={<DashboardV2Onboarding />} />
    <Route path="account" element={<DashboardV2Account />} />
    <Route path="billing" element={<DashboardV2Billing />} />
    <Route path="pricing" element={<DashboardV2Pricing />} />
    <Route path="help" element={<DashboardV2HelpHome />} />
    <Route path="help/new" element={<DashboardV2HelpNew />} />
    <Route path="help/requests" element={<DashboardV2HelpRequests />} />
    <Route path="help/c/:slug" element={<DashboardV2HelpCategory />} />
    <Route path="help/a/:slug" element={<DashboardV2HelpArticle />} />
    <Route path="developers" element={<PermissionRoute permission="integrations.manage"><DashboardV2Developers /></PermissionRoute>} />
    <Route path="team" element={<PermissionRoute permission="team.manage"><DashboardV2Team /></PermissionRoute>} />
    <Route path="services" element={<ModuleRoute module="services"><DashboardV2Services /></ModuleRoute>} />
    <Route path="audit-log" element={<PermissionRoute permission="audit.view"><DashboardV2AuditLog /></PermissionRoute>} />
    <Route path="tickets" element={<ModuleRoute module="tickets"><DashboardV2Tickets /></ModuleRoute>} />
    <Route path="orders" element={<ModuleRoute module="orders"><DashboardV2Orders /></ModuleRoute>} />
    {/* The older analytics pages now live under «الرؤى». */}
    <Route path="calls-analytics" element={<Navigate to="../insights/voice" replace />} />
    <Route path="whatsapp-analytics" element={<Navigate to="../insights/whatsapp" replace />} />
    <Route path="agents" element={<PermissionRoute permission="agent.settings"><DashboardV2AgentsList /></PermissionRoute>} />
    <Route path="agents/:agentId/edit" element={<PermissionRoute permission="agent.settings"><DashboardV2AgentEditor /></PermissionRoute>} />
    <Route path="agents/new" element={<PermissionRoute permission="agent.settings"><SubscriptionGate title="إنشاء الوكلاء"><DashboardV2AgentEditor /></SubscriptionGate></PermissionRoute>} />
    {/* The older channel/hours settings page, off the menu, still reachable by link. */}
    <Route path="agent-settings" element={<PermissionRoute permission="agent.settings"><DashboardV2Agents /></PermissionRoute>} />
    <Route path="knowledge-base" element={<ModuleRoute module="knowledge_base"><DashboardV2KnowledgeBase /></ModuleRoute>} />
    <Route path="outreach" element={<ModuleRoute module="conversations"><PermissionRoute permission="outreach.send"><DashboardV2Outreach /></PermissionRoute></ModuleRoute>} />
    <Route path="macros" element={<ModuleRoute module="conversations"><DashboardV2Macros /></ModuleRoute>} />
    <Route path="team-chat" element={<DashboardV2TeamChat />} />
    <Route path="workspaces" element={<DashboardV2Workspaces />} />
    <Route path="voices" element={<DashboardV2Voices />} />
    <Route path="segments" element={<ModuleRoute module="customers"><DashboardV2Segments /></ModuleRoute>} />
    <Route path="whatsapp" element={<ModuleRoute module="conversations"><PermissionRoute permission="conversations.view"><DashboardV2WhatsApp /></PermissionRoute></ModuleRoute>} />
    <Route path="forms" element={<ModuleRoute module="customers"><PermissionRoute permission="integrations.manage"><DashboardV2Forms /></PermissionRoute></ModuleRoute>} />
    <Route path="campaigns" element={<ModuleRoute module="conversations"><PermissionRoute permission="outreach.send"><DashboardV2Campaigns /></PermissionRoute></ModuleRoute>} />
    <Route path="live" element={<ModuleRoute module="conversations"><DashboardV2LiveOps /></ModuleRoute>} />
    <Route path="zaki" element={<DashboardV2Zaki />} />
    <Route path="call-logs" element={<ModuleRoute module="voice"><DashboardV2CallLogs /></ModuleRoute>} />
    <Route path="agent-analytics" element={<ModuleRoute module="voice"><DashboardV2AgentAnalytics /></ModuleRoute>} />
    <Route path="tools" element={<ModuleRoute module="voice"><PermissionRoute permission="agent.settings"><DashboardV2Tools /></PermissionRoute></ModuleRoute>} />
    <Route path="analysis-groups" element={<ModuleRoute module="voice"><PermissionRoute permission="agent.settings"><DashboardV2AnalysisGroups /></PermissionRoute></ModuleRoute>} />
    <Route path="inbound-services" element={<ModuleRoute module="voice"><PermissionRoute permission="integrations.manage"><DashboardV2InboundServices /></PermissionRoute></ModuleRoute>} />
    <Route path="outbound-services" element={<ModuleRoute module="voice"><PermissionRoute permission="integrations.manage"><DashboardV2OutboundServices /></PermissionRoute></ModuleRoute>} />
    <Route path="voice-agents" element={<ModuleRoute module="voice"><DashboardV2VoiceAgents /></ModuleRoute>} />
    <Route path="outbound-campaigns" element={<ModuleRoute module="voice"><PermissionRoute permission="integrations.manage"><DashboardV2CallCampaigns /></PermissionRoute></ModuleRoute>} />
    <Route path="web-calls" element={<ModuleRoute module="voice"><DashboardV2WebCalls /></ModuleRoute>} />
    <Route path="api-reference" element={<PermissionRoute permission="integrations.manage"><DashboardV2ApiReference /></PermissionRoute>} />
    <Route path="agent-users" element={<Navigate to="../patients" replace />} />
    <Route path="settings" element={<DashboardV2Settings />} />
    {/* Retired pages keep their links alive instead of rendering a blank outlet. */}
    <Route path="*" element={<Navigate to="." replace />} />
  </>
)

// Madar Quotation: its own dashboard, same accounts and company as Voice AI.
const QuotationLayout = lazy(() => import('./quotation/ui/QuotationLayout').then(m => ({ default: m.QuotationLayout })))
const QtHome          = lazy(() => import('./quotation/ui/pages/Home').then(m => ({ default: m.QtHome })))
const QtQuotes        = lazy(() => import('./quotation/ui/pages/Quotes').then(m => ({ default: m.QtQuotes })))
const QtQuoteDetail   = lazy(() => import('./quotation/ui/pages/QuoteDetail').then(m => ({ default: m.QtQuoteDetail })))
const QtCustomers     = lazy(() => import('./quotation/ui/pages/Customers').then(m => ({ default: m.QtCustomers })))
const QtProducts      = lazy(() => import('./quotation/ui/pages/Products').then(m => ({ default: m.QtProducts })))
const QtAnalytics     = lazy(() => import('./quotation/ui/pages/Analytics').then(m => ({ default: m.QtAnalytics })))
const QtSettingsPage  = lazy(() => import('./quotation/ui/pages/Settings').then(m => ({ default: m.QtSettingsPage })))
const QtBuyerView     = lazy(() => import('./quotation/ui/pages/BuyerView').then(m => ({ default: m.BuyerView })))
const QtRequestPage   = lazy(() => import('./quotation/ui/pages/RequestPage').then(m => ({ default: m.RequestPage })))

const quotationChildRoutes = (
  <>
    <Route index element={<QtHome />} />
    <Route path="quotes" element={<QtQuotes />} />
    <Route path="q/:id" element={<QtQuoteDetail />} />
    <Route path="customers" element={<QtCustomers />} />
    <Route path="products" element={<QtProducts />} />
    <Route path="analytics" element={<QtAnalytics />} />
    <Route path="settings" element={<QtSettingsPage />} />
    <Route path="*" element={<Navigate to="." replace />} />
  </>
)

// Old links (emails, saved notifications, bookmarks) used /clinic-os/dashboard/...; keep them working.
function LegacyDashboardRedirect() {
  const loc = useLocation()
  const rest = loc.pathname.replace(/^\/clinic-os\/dashboard/, '')
  return <Navigate to={`/dashboard${rest}${loc.search}${loc.hash}`} replace />
}

function App() {
  useEffect(() => {
    const handlePreloadError = (event: Event) => {
      event.preventDefault()
      reloadForFreshAssets('preload')
    }
    window.addEventListener('vite:preloadError', handlePreloadError)
    return () => window.removeEventListener('vite:preloadError', handlePreloadError)
  }, [])

  return (
    <LanguageProvider>
      <BrowserRouter>
        <ErrorBoundary>
        <ScrollToTop />
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Navigate to="/login" replace />} />
            <Route path="/demo/*" element={<DemoRedirect />} />
            <Route path="/clinic-os" element={<Navigate to="/login" replace />} />

            {/* ── ClinicOS Auth & Onboarding ── */}
            <Route path="/login" element={<ClinicOSLoginPage />} />
            <Route path="/clinic-os/login" element={<Navigate to="/login" replace />} />
            <Route path="/admin/login" element={<Login />} />
            <Route path="/mfa-challenge" element={<MfaChallengePage />} />
            <Route path="/clinic-os/mfa-challenge" element={<Navigate to="/mfa-challenge" replace />} />
            <Route path="/signup" element={<ClinicOSSignupPage />} />
            <Route path="/trial" element={<Navigate to="/signup" replace />} />
            <Route path="/preview/:token" element={<SitePreview />} />
            <Route path="/clinic-os/signup" element={<Navigate to="/signup" replace />} />
            <Route path="/try" element={<DemoSignupPage />} />
            <Route path="/try/confirm" element={<DemoConfirmPage />} />
            <Route path="/clinic-os/demo" element={<Navigate to="/try" replace />} />
            <Route path="/clinic-os/demo/confirm" element={<Navigate to="/try/confirm" replace />} />
            <Route path="/clinic-os/admin" element={<Navigate to="/admin" replace />} />
            <Route path="/select"   element={
              <WorkspaceProvider><PackageSelectorPage /></WorkspaceProvider>
            } />
            <Route path="/clinic-os/select" element={<Navigate to="/select" replace />} />

            {/* ── ClinicOS Dashboard v2 (Madar Software Design System — official dashboard) ── */}
            <Route path="/clinic-os/dashboard/*" element={<LegacyDashboardRedirect />} />
            <Route path="/dashboard/*" element={
              <WorkspaceProvider>
                <DashboardV2Layout />
              </WorkspaceProvider>
            }>
              {dashboardChildRoutes}
            </Route>
            {/* ── ClinicOS Demo Tour (internal, unauthenticated preview with fake data) ── */}
            <Route path="/demo-review/*" element={
              <WorkspaceProvider>
                <DashboardV2Layout />
              </WorkspaceProvider>
            }>
              {dashboardChildRoutes}
            </Route>

            {/* ── Madar Quotation ── */}
            <Route path="/quotation/*" element={<WorkspaceProvider><QuotationLayout /></WorkspaceProvider>}>{quotationChildRoutes}</Route>
            <Route path="/quotation-demo/view/:token" element={<QtBuyerView demo />} />
            <Route path="/quotation-demo/*" element={<WorkspaceProvider><QuotationLayout /></WorkspaceProvider>}>{quotationChildRoutes}</Route>
            <Route path="/quotation-demo/rfq" element={<QtRequestPage demo />} />
            <Route path="/q/:token" element={<QtBuyerView />} />
            <Route path="/rfq/:companyId" element={<QtRequestPage />} />

            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route path="/jasem" element={<ProtectedRoute requiredRole="admin"><OwnerEntry /></ProtectedRoute>} />
            <Route path="/faisal" element={<ProtectedRoute requiredRole="admin"><FaisalEntry /></ProtectedRoute>} />
            <Route
              path="/admin/*"
              element={
                <ProtectedRoute requiredRole="admin">
                  <AdminDashboard />
                </ProtectedRoute>
              }
            />
            <Route path="/marketer" element={<ProtectedRoute requiredRole="marketer"><MarketerPortal /></ProtectedRoute>} />
            <Route path="/client/*" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
        </ErrorBoundary>
      </BrowserRouter>
    </LanguageProvider>
  )
}

export default App
