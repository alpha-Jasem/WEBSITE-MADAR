import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { useWorkspace } from '@/context/WorkspaceContext'
import { Button, Card, Dialog } from './primitives'

/** Opens the «الاشتراك مطلوب» popup from anywhere: a free account tried something that needs a plan (a call, for example). */
export const requestSubscription = () => window.dispatchEvent(new Event('madar:subscribe-needed'))

/** Shows the page only to a subscribed account (and the tour); a free account sees what the page needs instead. */
export function SubscriptionGate({ title, children }: { title: string; children: ReactNode }) {
  const { isDemo, isSubscribed, accountLoading } = useWorkspace()
  const navigate = useNavigate()
  if (isDemo || isSubscribed) return <>{children}</>
  if (accountLoading) return null
  return (
    <Card style={{ padding: '40px 20px', maxWidth: 560, margin: '40px auto' }}>
      <div style={{ display: 'grid', gap: 14, justifyItems: 'center', textAlign: 'center' }}>
        <span style={{ width: 52, height: 52, borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'color-mix(in srgb, var(--sky) 16%, transparent)', color: 'var(--sky)' }}><Lock size={22} /></span>
        <h2 style={{ margin: 0, fontSize: 19, fontWeight: 600 }}>{title} تحتاج اشتراكًا</h2>
        <p style={{ margin: 0, lineHeight: 1.9, color: 'var(--muted)', fontSize: 14 }}>حسابك على الباقة المجانية. اشترك في إحدى الباقات لتنشئ وكلاءك وتشوف رؤى مدار عن محادثات عملائك.</p>
        <Button onClick={() => navigate('/dashboard/pricing')}>عرض الخطط</Button>
      </div>
    </Card>
  )
}

/** Mounted once in the dashboard shell; shows the popup when requestSubscription() is called. */
export function SubscribeDialog() {
  const { isDemo } = useWorkspace()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener('madar:subscribe-needed', show)
    return () => window.removeEventListener('madar:subscribe-needed', show)
  }, [])
  const base = isDemo ? '/demo-review' : '/dashboard'
  return (
    <Dialog open={open} title="الاشتراك مطلوب" onClose={() => setOpen(false)}
      footer={<><Button variant="ghost" onClick={() => setOpen(false)}>لاحقًا</Button><Button onClick={() => { setOpen(false); navigate(`${base}/pricing`) }}>عرض الخطط</Button></>}>
      <div style={{ display: 'grid', gap: 12, justifyItems: 'center', textAlign: 'center', padding: '4px 0' }}>
        <span style={{ width: 52, height: 52, borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'color-mix(in srgb, var(--sky) 16%, transparent)', color: 'var(--sky)' }}><Lock size={22} /></span>
        <p style={{ margin: 0, lineHeight: 1.9, color: 'var(--muted)', fontSize: 14 }}>حسابك على الباقة المجانية. إنشاء الوكلاء والاتصال بهم ورؤى مدار تحتاج اشتراكًا. اشترك في إحدى الباقات وفعّل وكيلك فورًا.</p>
      </div>
    </Dialog>
  )
}
