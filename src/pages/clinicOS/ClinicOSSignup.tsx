import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { Mail, Phone, User, Building2, Eye, EyeOff, Lock, ArrowLeft, Loader2, KeyRound } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { AuthScene } from './AuthScene'
import { GoogleButton } from './GoogleButton'

const LINES = ['ابدأ وكيلك في دقائق.', 'يردّ على عملائك من أول يوم.', 'وأنت تتابع كل شيء من لوحة واحدة.']

const ERRORS: Record<string, string> = {
  email_already_registered: 'هذا البريد مسجّل مسبقًا. سجّل الدخول من صفحة الدخول.',
  missing_required_fields: 'يرجى تعبئة جميع الحقول.',
  company_create_failed: 'تعذّر إنشاء حسابك. حاول مرة أخرى بعد قليل.',
  otp_invalid: 'الرمز غير صحيح أو انتهت صلاحيته. اطلب رمزًا جديدًا.',
}

export const ClinicOSSignup = () => {
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const [step, setStep] = useState<'form' | 'otp' | 'complete'>('form')
  const [companyName, setCompanyName] = useState('')
  const [ownerName, setOwnerName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [otp, setOtp] = useState('')
  const [loading, setLoading] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    if (cooldown <= 0) return
    const t = window.setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => window.clearTimeout(t)
  }, [cooldown])

  // Coming back from Google: an account that already has a company goes to the dashboard, a new one asks for the company details.
  useEffect(() => {
    // Only when returning from Google: anyone opening the page directly gets the normal form, even if a session already exists in the browser.
    if (new URLSearchParams(window.location.search).get('google') !== '1') return
    let live = true
    void (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!live) return
      if (!session) { setError('تعذّر الدخول عبر Google. حاول مرة أخرى.'); return }
      const uid = session.user.id
      const [own, staff] = await Promise.all([
        supabase.from('companies').select('id').eq('auth_user_id', uid).maybeSingle(),
        supabase.from('company_users').select('company_id').eq('auth_user_id', uid).maybeSingle(),
      ])
      if (!live) return
      if (own.data || staff.data) { navigate('/dashboard', { replace: true }); return }
      const meta = session.user.user_metadata as { full_name?: string; name?: string } | undefined
      setEmail(session.user.email || '')
      setOwnerName(meta?.full_name || meta?.name || '')
      setStep('complete')
    })()
    return () => { live = false }
  }, [navigate])

  const cleanEmail = email.trim().toLowerCase()

  const sendCode = async (createUser: boolean) => {
    let { error: err } = await supabase.auth.signInWithOtp({ email: cleanEmail, options: { shouldCreateUser: createUser } })
    if (err && createUser && /(already|duplicate|exists)/i.test(err.message || '')) {
      err = (await supabase.auth.signInWithOtp({ email: cleanEmail, options: { shouldCreateUser: false } })).error
    }
    if (err) throw err
  }

  const explain = (err: unknown) => {
    const raw = err instanceof Error ? err.message : String(err || '')
    if (ERRORS[raw]) return ERRORS[raw]
    const msg = raw.toLowerCase()
    if (msg.includes('rate limit') || msg.includes('security purposes')) return 'أرسلنا لك رمزًا قبل قليل. انتظر دقيقة ثم أعد المحاولة.'
    if (msg.includes('invalid email')) return 'اكتب بريدًا إلكترونيًا صحيحًا.'
    return 'حدث خطأ، حاول مجددًا.'
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyName.trim() || !ownerName.trim() || !phone.trim() || !cleanEmail || !password) { setError('يرجى تعبئة جميع الحقول'); return }
    if (password.length < 8) { setError('كلمة المرور يجب أن تكون 8 أحرف على الأقل'); return }
    setLoading(true)
    setError('')
    try {
      await sendCode(true)
      setOtp('')
      setCooldown(60)
      setStep('otp')
    } catch (err) {
      setError(explain(err))
    } finally {
      setLoading(false)
    }
  }

  const createCompany = async (accessToken: string) => {
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/trial-signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}`, apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
      body: JSON.stringify({ action: 'create_company', company_name: companyName.trim(), owner_name: ownerName.trim(), phone: phone.trim(), email: cleanEmail }),
    })
    const result = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(result.error || 'company_create_failed')
  }

  /** Google accounts have no password step: the company details are the last thing needed. */
  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyName.trim() || !ownerName.trim() || !phone.trim()) { setError('يرجى تعبئة جميع الحقول'); return }
    setLoading(true)
    setError('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error('otp_invalid')
      await createCompany(session.access_token)
      try { sessionStorage.setItem('madar_entry', '1') } catch { /* storage unavailable */ }
      navigate('/dashboard/onboarding', { replace: true })
    } catch (err) {
      setError(explain(err))
    } finally {
      setLoading(false)
    }
  }

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    const token = otp.replace(/\D/g, '')
    if (token.length < 6) { setError('اكتب الرمز الذي وصلك على البريد'); return }
    setLoading(true)
    setError('')
    try {
      let session = null
      for (const type of ['email', 'signup'] as const) {
        const { data, error: vErr } = await supabase.auth.verifyOtp({ email: cleanEmail, token, type })
        if (!vErr && data.session) { session = data.session; break }
      }
      if (!session) throw new Error('otp_invalid')

      await createCompany(session.access_token)

      const { error: pwErr } = await supabase.auth.updateUser({ password })
      if (pwErr) console.warn('Password update failed (non-fatal):', pwErr.message)

      try { sessionStorage.setItem('madar_entry', '1') } catch { /* storage unavailable */ }
      navigate('/dashboard/onboarding', { replace: true })
    } catch (err) {
      setError(explain(err))
    } finally {
      setLoading(false)
    }
  }

  const resend = async () => {
    if (cooldown > 0) return
    setError('')
    try {
      await sendCode(false)
      setCooldown(60)
    } catch (err) {
      setError(explain(err))
    }
  }

  const field = (label: string, icon: React.ReactNode, input: React.ReactNode) => (
    <label className="ml-f">
      <span>{label}</span>
      <div className="ml-in">{icon}{input}</div>
    </label>
  )

  return (
    <AuthScene lines={LINES} badge="وكيل جديد جاهز للاستقبال">
      <motion.section className="ml-card" aria-label="إنشاء حساب" initial={reduce ? false : { opacity: 0, y: 18, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
        {step === 'form' ? (
          <>
            <h2>أنشئ حسابك</h2>
            <p className="ml-sub">سنرسل رمز تحقق إلى بريدك الإلكتروني.</p>
            <GoogleButton label="التسجيل باستخدام Google" onError={setError} />
            <form className="ml-form" onSubmit={handleSubmit}>
              {field('اسم المنشأة', <Building2 />, <input value={companyName} onChange={e => { setCompanyName(e.target.value); setError('') }} placeholder="اسم شركتك" style={{ direction: 'rtl', textAlign: 'right' }} />)}
              {field('اسمك', <User />, <input value={ownerName} onChange={e => { setOwnerName(e.target.value); setError('') }} placeholder="الاسم الكريم" style={{ direction: 'rtl', textAlign: 'right' }} />)}
              {field('رقم الجوال', <Phone />, <input type="tel" value={phone} onChange={e => { setPhone(e.target.value); setError('') }} placeholder="05xxxxxxxx" style={{ direction: 'ltr', textAlign: 'right' }} />)}
              {field('البريد الإلكتروني', <Mail />, <input type="email" value={email} onChange={e => { setEmail(e.target.value); setError('') }} placeholder="name@company.com" autoComplete="email" />)}
              {field('كلمة المرور', <Lock />, <>
                <input type={showPass ? 'text' : 'password'} value={password} onChange={e => { setPassword(e.target.value); setError('') }} placeholder="8 أحرف على الأقل" autoComplete="new-password" />
                <button type="button" className="ml-eye" onClick={() => setShowPass(v => !v)} aria-label={showPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>{showPass ? <EyeOff /> : <Eye />}</button>
              </>)}
              {error && <div className="ml-err" role="alert">{error}</div>}
              <button className="ml-go" type="submit" disabled={loading}>
                {loading ? <><Loader2 className="animate-spin" /> جاري الإرسال...</> : <>إرسال رمز التحقق <ArrowLeft /></>}
              </button>
            </form>
            <div className="ml-foot"><span>لديك حساب؟ <button type="button" onClick={() => navigate('/login')}>سجّل الدخول</button></span></div>
          </>
        ) : step === 'complete' ? (
          <>
            <h2>أكمل بيانات منشأتك</h2>
            <p className="ml-sub">سجّلت الدخول بحساب <strong dir="ltr">{cleanEmail}</strong>. نحتاج بيانات منشأتك فقط لنجهّز لوحتك.</p>
            <form className="ml-form" onSubmit={handleComplete}>
              {field('اسم المنشأة', <Building2 />, <input value={companyName} onChange={e => { setCompanyName(e.target.value); setError('') }} placeholder="اسم شركتك" autoFocus style={{ direction: 'rtl', textAlign: 'right' }} />)}
              {field('اسمك', <User />, <input value={ownerName} onChange={e => { setOwnerName(e.target.value); setError('') }} placeholder="الاسم الكريم" style={{ direction: 'rtl', textAlign: 'right' }} />)}
              {field('رقم الجوال', <Phone />, <input type="tel" value={phone} onChange={e => { setPhone(e.target.value); setError('') }} placeholder="05xxxxxxxx" style={{ direction: 'ltr', textAlign: 'right' }} />)}
              {error && <div className="ml-err" role="alert">{error}</div>}
              <button className="ml-go" type="submit" disabled={loading}>
                {loading ? <><Loader2 className="animate-spin" /> جاري الإنشاء...</> : <>إنشاء الحساب <ArrowLeft /></>}
              </button>
            </form>
          </>
        ) : (
          <>
            <h2>أدخل رمز التحقق</h2>
            <p className="ml-sub">أرسلنا رمزًا إلى <strong dir="ltr">{cleanEmail}</strong>. اكتبه هنا لإكمال إنشاء الحساب.</p>
            <form className="ml-form" onSubmit={handleVerify}>
              {field('رمز التحقق', <KeyRound />, <input value={otp} onChange={e => { setOtp(e.target.value.replace(/\D/g, '').slice(0, 10)); setError('') }}
                inputMode="numeric" autoComplete="one-time-code" placeholder="00000000" autoFocus maxLength={10}
                style={{ letterSpacing: '0.3em', fontSize: 18, textAlign: 'center', direction: 'ltr' }} />)}
              {error && <div className="ml-err" role="alert">{error}</div>}
              <button className="ml-go" type="submit" disabled={loading}>
                {loading ? <><Loader2 className="animate-spin" /> جاري التحقق...</> : <>تأكيد وإنشاء الحساب <ArrowLeft /></>}
              </button>
            </form>
            <div className="ml-foot">
              <span>لم يصلك الرمز؟ <button type="button" onClick={resend} disabled={cooldown > 0}>{cooldown > 0 ? `أعد الإرسال بعد ${cooldown} ثانية` : 'أرسل رمزًا جديدًا'}</button></span>
              <button type="button" className="ml-dev" onClick={() => { setStep('form'); setError('') }}>تغيير البيانات</button>
            </div>
          </>
        )}
      </motion.section>
    </AuthScene>
  )
}
