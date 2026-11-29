import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { useWorkspace } from '@/context/WorkspaceContext'
import { Button, Dialog } from './primitives'

/** Opens the «الاشتراك مطلوب» popup from anywhere: a free account tried something that needs a plan (a call, for example). */
export const requestSubscription = () => window.dispatchEvent(new Event('madar:subscribe-needed'))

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
        <p style={{ margin: 0, lineHeight: 1.9, color: 'var(--muted)', fontSize: 14 }}>حسابك على الباقة المجانية، والاتصال بالوكيل يحتاج اشتراكًا. اشترك في إحدى الباقات وفعّل وكيلك فورًا.</p>
      </div>
    </Dialog>
  )
}
