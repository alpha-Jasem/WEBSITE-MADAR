import { FormEvent, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { AuthScene } from './AuthScene'
import { GoogleButton } from './GoogleButton'

const LINES = ['وكيلك يردّ على كل مكالمة.', 'ويحجز المواعيد وأنت نايم.', 'ويكتب لك ملخص كل محادثة.']

export const ClinicOSLogin = () => {
  const prefersReducedMotion = useReducedMotion()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const redirectTo = useMemo(() => {
    const r = searchParams.get('redirect')
    return r && (r.startsWith('/dashboard') || r.startsWith('/select') || r.startsWith('/clinic-os/')) ? r : '/dashboard'
  }, [searchParams])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault()
    if (!email.trim() || !password) {
      setError('أدخل البريد الإلكتروني وكلمة المرور.')
      return
    }

    setLoading(true)
    setError('')
    const { error: loginError } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    })

    if (loginError) {
      setError('البريد الإلكتروني أو كلمة المرور غير صحيحة.')
      setLoading(false)
      return
    }

    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
      navigate(`/mfa-challenge?redirect=${encodeURIComponent(redirectTo)}`, { replace: true })
      return
    }

    // A company with only the Quotation product has its own dashboard. Before the products column exists this read fails and nothing changes.
    if (!searchParams.get('redirect')) {
      const { data: co } = await supabase.from('companies').select('products').limit(1).maybeSingle()
      const products = (co as { products?: string[] } | null)?.products
      if (Array.isArray(products) && products.includes('quotation') && !products.includes('voice_ai')) { navigate('/quotation', { replace: true }); return }
    }

    navigate(redirectTo, { replace: true })
  }

  return (
    <AuthScene lines={LINES} badge="سارة تردّ على مكالمة الآن">
        <motion.section
          className="ml-card"
          aria-label="تسجيل الدخول"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <h2>أهلًا بعودتك</h2>
          <p className="ml-sub">سجّل دخولك لمتابعة وكلائك ومحادثاتك.</p>

          <GoogleButton label="المتابعة باستخدام Google" onError={setError} />
          <form className="ml-form" onSubmit={handleLogin}>
            <label className="ml-f">
              <span>البريد الإلكتروني</span>
              <div className="ml-in"><Mail /><input type="email" value={email} onChange={event => { setEmail(event.target.value); setError('') }} placeholder="name@company.com" autoComplete="email" autoFocus /></div>
            </label>
            <label className="ml-f">
              <span>كلمة المرور</span>
              <div className="ml-in"><LockKeyhole /><input type={showPassword ? 'text' : 'password'} value={password} onChange={event => { setPassword(event.target.value); setError('') }} placeholder="أدخل كلمة المرور" autoComplete="current-password" /><button type="button" className="ml-eye" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>{showPassword ? <EyeOff /> : <Eye />}</button></div>
            </label>
            <button type="button" className="ml-link" onClick={() => navigate('/forgot-password')}>نسيت كلمة المرور؟</button>
            {error && <div className="ml-err" role="alert">{error}</div>}
            <button className="ml-go" type="submit" disabled={loading}>{loading ? 'جاري الدخول...' : <>تسجيل الدخول <ArrowLeft /></>}</button>
          </form>

          <div className="ml-foot">
            <span>ما عندك حساب؟ <button type="button" onClick={() => navigate('/signup')}>أنشئ حساب</button></span>
            <button type="button" className="ml-dev" onClick={() => navigate('/admin/login')}>دخول المطور</button>
          </div>
        </motion.section>
    </AuthScene>
  )
}
