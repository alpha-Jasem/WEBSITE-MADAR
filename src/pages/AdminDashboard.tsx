import { Routes, Route, Navigate } from 'react-router-dom'
import { useAppManifest } from '../hooks/useAppManifest'
import { PlasmaAdminShell } from '../components/dashboard/admin/PlasmaAdminShell'
import { AdminCommandDeck } from '../components/dashboard/admin/AdminCommandDeck'
import { AdminCompanies } from '../components/dashboard/admin/AdminCompanies'
import { AdminSupport } from '../components/dashboard/admin/AdminSupport'
import { AdminLogs } from '../components/dashboard/admin/AdminLogs'
import { AdminSettings } from '../components/dashboard/admin/AdminSettings'
import { AdminN8n } from '../components/dashboard/admin/AdminN8n'
import { AdminPipeline } from '../components/dashboard/admin/AdminPipeline'
import { AdminConversations } from '../components/dashboard/admin/AdminConversations'
import { AdminOverview } from '../components/dashboard/admin/AdminOverview'
import { AdminAIAgents } from '../components/dashboard/admin/AdminAIAgents'
import { AdminClinicAccounts } from '../components/dashboard/admin/AdminClinicAccounts'
import { AdminAPI } from '../components/dashboard/admin/AdminAPI'
import { AdminSalesBlitz } from '../components/dashboard/admin/AdminSalesBlitz'
import { AdminOutreach } from '../components/dashboard/admin/AdminOutreach'
import { AdminLeadHunter } from '../components/dashboard/admin/AdminLeadHunter'
import { AdminLinkedIn } from '../components/dashboard/admin/AdminLinkedIn'
import { AdminFinance } from '../components/dashboard/admin/AdminFinance'
import { AdminCampaigns } from '../components/dashboard/admin/AdminCampaigns'
import { AdminMarketers } from '../components/dashboard/admin/AdminMarketers'
import { AdminTeamOps } from '../components/dashboard/admin/AdminTeamOps'
import { AdminLibrary } from '../components/dashboard/admin/AdminLibrary'
import { AdminDeveloper } from '../components/dashboard/admin/AdminDeveloper'
import { AdminQuotes } from '../components/dashboard/admin/AdminQuotes'
import { AdminExpenses } from '../components/dashboard/admin/AdminExpenses'
import { AdminBankNotices } from '../components/dashboard/admin/AdminBankNotices'
import { AdminOnboarding } from '../components/dashboard/admin/AdminOnboarding'
import { AdminAgentsControl } from '../components/dashboard/admin/AdminAgentsControl'
import { AdminCallAssistant } from '../components/dashboard/admin/AdminCallAssistant'
import { AdminAI } from '../components/dashboard/admin/AdminAI'
import { AdminAISettings } from '../components/dashboard/admin/AdminAISettings'
import { AdminAgentKnowledge } from '../components/dashboard/admin/AdminAgentKnowledge'
import { AdminAgentTest } from '../components/dashboard/admin/AdminAgentTest'
import { AdminWhatsApp } from '../components/dashboard/admin/AdminWhatsApp'
import { AdminContacted } from '../components/dashboard/admin/AdminContacted'
import { AdminCreateClient } from '../components/dashboard/admin/AdminCreateClient'

export const AdminDashboard = () => {
  useAppManifest('/admin-manifest.json')
  return (
    <PlasmaAdminShell>
      <Routes>
        <Route index element={<AdminCommandDeck />} />
        <Route path="reports" element={<AdminOverview />} />
        <Route path="companies" element={<AdminCompanies />} />
        <Route path="accounts" element={<AdminClinicAccounts />} />
        <Route path="leads" element={<Navigate to="/admin/outreach" replace />} />
        <Route path="logs" element={<AdminLogs />} />
        <Route path="support" element={<AdminSupport />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="n8n" element={<AdminN8n />} />
        <Route path="pipeline" element={<AdminPipeline />} />
        <Route path="conversations" element={<AdminConversations />} />
        <Route path="ai-agents" element={<AdminAIAgents />} />
        <Route path="api" element={<AdminAPI />} />
        <Route path="sales-blitz" element={<AdminSalesBlitz />} />
        <Route path="outreach" element={<AdminOutreach />} />
        <Route path="lead-hunter" element={<AdminLeadHunter />} />
        <Route path="no-website" element={<AdminOutreach mode="no-website" />} />
        <Route path="linkedin" element={<AdminLinkedIn />} />
        <Route path="finance" element={<AdminFinance />} />
        <Route path="campaigns" element={<AdminCampaigns />} />
        <Route path="marketers" element={<AdminMarketers />} />
        <Route path="faisal" element={<Navigate to="/admin" replace />} />
        <Route path="team" element={<AdminTeamOps />} />
        <Route path="team/meetings" element={<AdminTeamOps initialTab="meetings" />} />
        <Route path="team/performance" element={<AdminTeamOps initialTab="performance" />} />
        <Route path="library" element={<AdminLibrary />} />
        <Route path="library/skills" element={<AdminLibrary initialTab="skills" />} />
        <Route path="library/files" element={<AdminLibrary initialTab="files" />} />
        <Route path="developer" element={<AdminDeveloper />} />
        <Route path="team/chat" element={<AdminTeamOps initialTab="chat" />} />
        <Route path="quotes" element={<AdminQuotes />} />
        <Route path="expenses" element={<AdminExpenses />} />
        <Route path="bank" element={<AdminBankNotices />} />
        <Route path="onboarding" element={<AdminOnboarding />} />
        <Route path="agents-control" element={<AdminAgentsControl />} />
        <Route path="call-assistant" element={<AdminCallAssistant />} />
        <Route path="ai" element={<AdminAI />} />
        <Route path="ai-settings" element={<AdminAISettings />} />
        <Route path="ai-knowledge" element={<AdminAgentKnowledge />} />
        <Route path="ai-test" element={<AdminAgentTest />} />
        <Route path="whatsapp" element={<AdminWhatsApp />} />
        <Route path="contacted" element={<AdminContacted />} />
        <Route path="create-client" element={<AdminCreateClient />} />
        <Route path="*" element={<AdminCommandDeck />} />
      </Routes>
    </PlasmaAdminShell>
  )
}
