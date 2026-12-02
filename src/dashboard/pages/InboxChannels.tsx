import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Camera, Mail } from 'lucide-react'
import { useWorkspace } from '@/context/WorkspaceContext'
import { Card, Button } from '@/dashboard/components/primitives'
import { EmptyState } from '@/dashboard/components/uiExtras'
import { NightPage, PageHead } from './shared/night'

// Inbox channels that are not linked yet (Instagram, email). Linking is done by the Madar team for
// now, so the button opens a support request instead of pretending to connect.

function ChannelPage({ title, icon, emptyTitle, emptyText, button, topic }: { title: string; icon: ReactNode; emptyTitle: string; emptyText: string; button: string; topic: string }) {
  const { isDemo } = useWorkspace()
  const navigate = useNavigate()
  const base = isDemo ? '/demo-review' : '/dashboard'
  return (
    <NightPage>
      <PageHead title={title} sub="صندوق الوارد" />
      <Card style={{ padding: 8 }}>
        <EmptyState icon={icon} title={emptyTitle} description={emptyText}
          action={<Button size="sm" onClick={() => navigate(`${base}/help/new?topic=${encodeURIComponent(topic)}`)}>{button}</Button>} />
      </Card>
    </NightPage>
  )
}

export function DashboardV2Instagram() {
  return <ChannelPage title="إنستغرام" icon={<Camera size={18} />} topic="ربط إنستغرام"
    emptyTitle="اربط حساب إنستغرام" emptyText="ردّ على الرسائل المباشرة من هنا، عن طريق وكيلك أو فريقك. أرسل طلبًا وفريق مدار يربطه لك." button="اطلب ربط إنستغرام" />
}

export function DashboardV2EmailInbox() {
  return <ChannelPage title="صندوق البريد" icon={<Mail size={18} />} topic="ربط صندوق بريد"
    emptyTitle="اربط صندوق بريد" emptyText="اجلب رسائل Gmail أو Outlook، واختر الرسائل التي يرد عليها الوكيل. أرسل طلبًا وفريق مدار يربطه لك." button="اطلب ربط البريد" />
}
