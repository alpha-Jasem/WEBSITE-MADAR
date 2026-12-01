import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Check,
  Copy,
  CreditCard,
  Loader2,
  Mail,
  MessageSquare,
  Phone,
  Save,
  ShieldCheck,
  ShieldOff,
  X,
} from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { logAudit } from '../../../lib/auditLog'
import { writeAudit } from '../../../lib/deals'
import { AdminModulesSection } from './AdminModulesSection'
import { BUSINESS_TYPE_LABELS } from '../../../dashboard/modules'
import { PLAN_TIERS, tierLabel, tierRank, type PlanTier } from '../../../lib/planTiers'
import type { Company, CompanyStatus, Plan } from '../../../types'

const PLAN_CONFIG: Record<Plan, { label: string; color: string; limit: number; price: string }> = {
  starter: { label: 'Starter', color: '#06B6D4', limit: 2000, price: '299' },
  growth: { label: 'Pro', color: '#4F6EF7', limit: 10000, price: '799' },
  enterprise: { label: 'Premium', color: '#F59E0B', limit: 50000, price: '1,999' },
}

const STATUS_LABELS: Record<CompanyStatus, string> = {
  active: 'نشط',
  trial: 'تجريبي',
  suspended: 'موقوف',
}

function CopyBtn({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard.writeText(value)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }
  return (
    <button type="button" onClick={copy} className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100">
      {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
    </button>
  )
}

interface Props {
  company: Company
  onClose: () => void
  onUpdated: () => void
}

export function AdminClientDrawer({ company, onClose, onUpdated }: Props) {
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [activePlan, setActivePlan] = useState<Plan>(company.plan)
  const [activePackageType, setActivePackageType] = useState<string>(company.package_type || 'whatsapp')

  // The subscription: free means nothing is included; a paid plan runs for the chosen months from today.
  const currentTier = (company.plan_tier || 'free') as PlanTier
  const [tier, setTier] = useState<PlanTier>(currentTier)
  const [months, setMonths] = useState(1)
  const tierDirection = tierRank(tier) > tierRank(currentTier) ? 'ترقية' : tierRank(tier) < tierRank(currentTier) ? 'تخفيض' : ''
  const daysLeft = company.subscription_end_date ? Math.ceil((new Date(company.subscription_end_date).getTime() - Date.now()) / 86400000) : null
  const renewing = tier === currentTier && currentTier !== 'free'

  // Auto-renew is only a switch for now: no payment method is connected, so nothing is charged yet.
  const toggleAutoRenew = async () => {
    setSaving(true)
    const next = !company.auto_renew
    const { data: updated, error } = await supabase.from('companies').update({ auto_renew: next }).eq('id', company.id).select('id')
    setSaving(false)
    if (error || (updated?.length ?? 0) === 0) { setFeedback('تعذر تغيير التجديد التلقائي.'); return }
    await writeAudit(next ? 'auto_renew_on' : 'auto_renew_off', 'company', company.id, { auto_renew: !next }, { auto_renew: next })
    onUpdated()
  }

  const applyTier = async () => {
    if (tier === currentTier && currentTier === 'free') return
    setSaving(true)
    const today = new Date()
    // Renewing the same plan adds months after the current end date (or from today when it already ended).
    const from = renewing && company.subscription_end_date && new Date(company.subscription_end_date) > today ? new Date(company.subscription_end_date) : today
    const end = new Date(from)
    end.setMonth(end.getMonth() + months)
    const iso = (d: Date) => d.toISOString().slice(0, 10)
    const patch: Record<string, unknown> = tier === 'free'
      ? { plan_tier: 'free', status: 'trial', subscription_status: 'inactive', subscription_start_date: null, subscription_end_date: null }
      : { plan_tier: tier, status: 'active', subscription_status: 'active', subscription_start_date: renewing && company.subscription_start_date ? company.subscription_start_date : iso(today), subscription_end_date: iso(end) }
    const { data: updated, error } = await supabase.from('companies').update(patch).eq('id', company.id).select('id')
    setSaving(false)
    if (error || (updated?.length ?? 0) === 0) { setFeedback('تعذر تغيير الباقة.'); return }
    await writeAudit(renewing ? 'plan_renewed' : tierDirection === 'ترقية' ? 'plan_upgraded' : 'plan_downgraded', 'company', company.id,
      { plan_tier: currentTier, subscription_end_date: company.subscription_end_date ?? null },
      { plan_tier: tier, subscription_end_date: patch.subscription_end_date ?? null })
    setFeedback(tier === 'free' ? 'الحساب صار على الباقة المجانية: لا يقدر يتصل بالوكلاء.' : `تم ${renewing ? 'تجديد' : tierDirection || 'تحديث'} الباقة ${renewing ? '' : 'إلى '}${tierLabel(tier)} ${renewing ? 'مدة' : 'لمدة'} ${months} ${months === 1 ? 'شهر' : 'أشهر'}.`)
    setTimeout(() => setFeedback(''), 4000)
    onUpdated()
  }

  const plan = PLAN_CONFIG[company.plan]
  const messageLimit = company.message_limit || plan.limit
  const usage = messageLimit > 0 ? Math.min(100, Math.round(((company.messages_used || 0) / messageLimit) * 100)) : 0

  const changed = useMemo(() => {
    const packageChanged = activePackageType !== (company.package_type || 'whatsapp')
    return activePlan !== company.plan || packageChanged
  }, [activePlan, activePackageType, company])

  const save = async () => {
    setSaving(true)
    // If upgrading to a paid plan, auto-activate the account
    const shouldActivate = activePlan !== 'starter' && company.status === 'trial'
    const { error } = await supabase
      .from('companies')
      .update({
        plan: activePlan,
        message_limit: PLAN_CONFIG[activePlan].limit,
        ...(shouldActivate ? { status: 'active' } : {}),
        ...(company.industry === 'clinic' ? { package_type: activePackageType } : {}),
      } as any)
      .eq('id', company.id)

    setSaving(false)
    if (error) {
      setFeedback('تعذر الحفظ. حاول مرة أخرى.')
      return
    }
    logAudit(company.id, 'company_settings_updated', {
      entityType: 'company',
      entityId: company.id,
      oldValue: { plan: company.plan },
      newValue: { plan: activePlan },
    })
    setFeedback(shouldActivate ? '✅ تم الترقية وتفعيل الحساب!' : 'تم حفظ إعدادات الشركة')
    setTimeout(() => setFeedback(''), 2500)
    onUpdated()
  }

  const toggleDemo = async () => {
    const next = company.is_demo === false
    setSaving(true)
    const { data: changed, error } = await supabase.from('companies').update({ is_demo: next }).eq('id', company.id).select('id')
    setSaving(false)
    if (error || (changed?.length ?? 0) === 0) {
      setFeedback('تعذر تغيير نوع الحساب.')
      return
    }
    await writeAudit(next ? 'company_marked_demo' : 'company_marked_real', 'company', company.id, { is_demo: company.is_demo !== false }, { is_demo: next })
    setFeedback(next ? 'الحساب الآن تجريبي ومستبعد من الأرقام المالية' : 'الحساب الآن حقيقي ويدخل في الأرقام المالية')
    setTimeout(() => setFeedback(''), 3500)
    onUpdated()
  }

  const toggleStatus = async () => {
    const next: CompanyStatus = company.status === 'active' ? 'suspended' : 'active'
    setSaving(true)
    const updatePayload: Record<string, unknown> = { status: next }
    // When activating a clinic, also lock in the selected package
    if (next === 'active' && company.industry === 'clinic') {
      updatePayload.package_type = activePackageType
    }
    const { error } = await supabase.from('companies').update(updatePayload).eq('id', company.id)
    setSaving(false)
    if (!error) {
      logAudit(company.id, 'company_status_updated', {
        entityType: 'company_status',
        entityId: company.id,
        oldValue: { status: company.status },
        newValue: { status: next, ...(next === 'active' && company.industry === 'clinic' ? { package_type: activePackageType } : {}) },
      })
      if (next === 'active') setFeedback('✅ تم تفعيل الحساب!')
      setTimeout(() => setFeedback(''), 3000)
      onUpdated()
    }
  }

  return (
    <AnimatePresence>
      <motion.div className="fixed inset-0 z-50 flex" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} dir="rtl">
        <div className="flex-1 bg-slate-950/55 backdrop-blur-sm" onClick={onClose} />

        <motion.aside
          className="relative h-full w-full max-w-xl overflow-y-auto bg-white"
          style={{ borderRight: '1px solid #E2E8F0', boxShadow: '-20px 0 60px rgba(15,23,42,0.18)' }}
          initial={{ x: -520 }}
          animate={{ x: 0 }}
          exit={{ x: -520 }}
          transition={{ type: 'spring', stiffness: 320, damping: 32 }}
        >
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-white/95 px-6 py-5 backdrop-blur" style={{ borderBottom: '1px solid #E2E8F0' }}>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl text-base font-black text-white" style={{ background: `linear-gradient(135deg, ${plan.color}, ${plan.color}99)` }}>
                {company.name[0]}
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900 font-cairo">{company.name}</h2>
                <p className="text-xs text-slate-500 font-tajawal">{company.owner_name}</p>
              </div>
            </div>
            <button type="button" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100">
              <X size={17} />
            </button>
          </div>

          <div className="space-y-5 p-6">
            <section className="flex items-center justify-between gap-3 rounded-3xl p-4" style={{ border: '1px solid #E2E8F0', background: company.is_demo === false ? '#ECFDF5' : '#FFFBEB' }}>
              <div>
                <div className="text-sm font-bold text-slate-900 font-cairo">{company.is_demo === false ? 'عميل حقيقي' : 'حساب تجريبي'}</div>
                <p className="text-xs text-slate-500 font-tajawal">{company.is_demo === false ? 'يدخل في الإيراد المتوقع والتقارير المالية.' : 'مستبعد من كل الأرقام المالية حتى تحوّله إلى حقيقي.'}</p>
              </div>
              <button type="button" onClick={toggleDemo} disabled={saving} className="rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-60" style={{ background: company.is_demo === false ? '#64748B' : '#059669' }}>
                {company.is_demo === false ? 'تحويل إلى تجريبي' : 'تحويل إلى حقيقي'}
              </button>
            </section>
            <section className="rounded-3xl bg-white p-5" style={{ border: '1px solid #E2E8F0' }}>
              <div className="mb-1 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CreditCard size={16} className="text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900 font-cairo">الاشتراك</h3>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 font-cairo">الحالي: {tierLabel(currentTier)}</span>
              </div>
              <p className="mb-3 text-xs text-slate-500 font-tajawal">
                {company.subscription_end_date ? `ينتهي الاشتراك في ${company.subscription_end_date}${daysLeft !== null ? (daysLeft >= 0 ? ` (باقي ${daysLeft} يوم)` : ' (انتهى)') : ''}. إذا لم يُجدَّد قبل هذا التاريخ ترجع الباقة تلقائيًا إلى المجانية.` : 'بدون اشتراك: الحساب المجاني لا يقدر يتصل بالوكلاء.'} الترقية والتخفيض والتجديد من الإدارة فقط.
              </p>
              <div className="grid grid-cols-5 gap-2">
                {PLAN_TIERS.map((t) => (
                  <button key={t.id} type="button" onClick={() => setTier(t.id)} aria-pressed={tier === t.id}
                    className="rounded-2xl p-2 text-center transition-all"
                    style={{ border: `1px solid ${tier === t.id ? '#4F6EF7' : '#E2E8F0'}`, background: tier === t.id ? '#4F6EF712' : '#FFFFFF' }}>
                    <strong className="block text-xs font-black font-cairo text-slate-900">{t.label}</strong>
                    <span className="mt-1 block text-[10px] text-slate-500 font-tajawal">{t.monthly === null ? 'مخصص' : t.monthly === 0 ? '0' : t.monthly.toLocaleString('en-US')}</span>
                  </button>
                ))}
              </div>
              {tier !== 'free' && (tier !== currentTier || renewing) && (
                <label className="mt-3 flex items-center gap-3 text-xs text-slate-600 font-tajawal">
                  مدة الاشتراك
                  <select value={months} onChange={(e) => setMonths(Number(e.target.value))} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800">
                    <option value={1}>شهر</option><option value={3}>3 أشهر</option><option value={6}>6 أشهر</option><option value={12}>سنة</option>
                  </select>
                </label>
              )}
              <button type="button" onClick={applyTier} disabled={saving || (tier === currentTier && currentTier === 'free')}
                className="mt-3 w-full rounded-2xl px-4 py-3 text-sm font-bold text-white font-cairo disabled:opacity-50"
                style={{ background: tier === 'free' ? '#DC2626' : 'linear-gradient(135deg, #0EA5E9, #4F6EF7)' }}>
                {saving ? 'جارٍ التطبيق...' : tier === currentTier ? (renewing ? `تجديد ${tierLabel(tier)}` : 'اختر باقة مختلفة') : `${tierDirection} إلى ${tierLabel(tier)}`}
              </button>
              {currentTier !== 'free' && (
                <label className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-slate-200 px-4 py-3 text-xs text-slate-600 font-tajawal">
                  <span>
                    <strong className="block text-sm font-bold text-slate-900 font-cairo">التجديد التلقائي</strong>
                    الخصم الشهري التلقائي غير مربوط بطريقة دفع بعد، فالتفعيل هنا لا يسحب شيئًا الآن.
                  </span>
                  <input type="checkbox" checked={!!company.auto_renew} onChange={toggleAutoRenew} disabled={saving} className="h-5 w-5 shrink-0" aria-label="التجديد التلقائي" />
                </label>
              )}
            </section>

            <section className="rounded-3xl p-5" style={{ background: 'linear-gradient(135deg, #F8FBFF, #FFFFFF)', border: '1px solid #E2E8F0' }}>
              <div className="grid grid-cols-2 gap-3">
                <Info label="النشاط" value={BUSINESS_TYPE_LABELS[company.business_type ?? 'other'] || 'أخرى'} />
                <Info label="الحالة" value={STATUS_LABELS[company.status]} />
                <Info label="الباقة الحالية" value={PLAN_CONFIG[company.plan].label} />
                <Info label="حد الرسائل" value={messageLimit.toLocaleString('en-US')} />
              </div>

              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between text-xs text-slate-500 font-sora">
                  <span>{(company.messages_used || 0).toLocaleString('en-US')}</span>
                  <span>{usage}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                  <div className="h-full rounded-full" style={{ width: `${usage}%`, background: usage >= 85 ? '#EF4444' : plan.color }} />
                </div>
              </div>
            </section>

            <section className="rounded-3xl bg-white p-5" style={{ border: '1px solid #E2E8F0' }}>
              <div className="mb-4 flex items-center gap-2">
                <Mail size={16} className="text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900 font-cairo">بيانات التواصل</h3>
              </div>
              <ContactRow icon={Mail} label="الإيميل" value={company.owner_email} />
              {company.owner_phone && <ContactRow icon={Phone} label="الجوال" value={company.owner_phone} />}
            </section>

            {company.industry === 'clinic' ? (
              <section className="rounded-3xl bg-white p-5" style={{ border: '1px solid #E2E8F0' }}>
                <div className="mb-4 flex items-center gap-2">
                  <CreditCard size={16} className="text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900 font-cairo">باقة العيادة</h3>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'whatsapp', label: 'باقة واتساب',       color: '#10B981', price: '٩,٩٩٩ / سنة' },
                    { id: 'ai_pro',   label: 'AI Voice + واتساب', color: '#7C3AED', price: '١٦,٩٩٩ / سنة' },
                  ].map(pkg => (
                    <button key={pkg.id} type="button" onClick={() => setActivePackageType(pkg.id)}
                      className="rounded-2xl p-3 text-center transition-all"
                      style={{
                        border: `1px solid ${activePackageType === pkg.id ? pkg.color : '#E2E8F0'}`,
                        background: activePackageType === pkg.id ? `${pkg.color}12` : '#FFFFFF',
                      }}>
                      <strong className="block text-sm font-black font-cairo" style={{ color: pkg.color }}>{pkg.label}</strong>
                      <span className="mt-1 block text-[11px] text-slate-500 font-tajawal">{pkg.price}</span>
                    </button>
                  ))}
                </div>
              </section>
            ) : (
              <section className="rounded-3xl bg-white p-5" style={{ border: '1px solid #E2E8F0' }}>
                <div className="mb-4 flex items-center gap-2">
                  <CreditCard size={16} className="text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900 font-cairo">الباقة</h3>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.entries(PLAN_CONFIG) as [Plan, typeof PLAN_CONFIG[Plan]][]).map(([id, item]) => (
                    <button key={id} type="button" onClick={() => setActivePlan(id)}
                      className="rounded-2xl p-3 text-center transition-all"
                      style={{
                        border: `1px solid ${activePlan === id ? item.color : '#E2E8F0'}`,
                        background: activePlan === id ? `${item.color}12` : '#FFFFFF',
                      }}>
                      <strong className="block text-sm font-black font-sora" style={{ color: item.color }}>{item.label}</strong>
                      <span className="mt-1 block text-[11px] text-slate-500 font-tajawal">{item.price} ر.س</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <AdminModulesSection company={company} onUpdated={onUpdated} />

            {/* Activate CTA — prominent for trial clinic accounts */}
            {company.status === 'trial' && (
              <button
                type="button"
                onClick={toggleStatus}
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-4 text-base font-black font-cairo text-white"
                style={{ background: 'linear-gradient(135deg, #059669, #10B981)', boxShadow: '0 4px 20px rgba(16,185,129,0.35)' }}
              >
                {saving ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                {saving ? 'جارٍ التفعيل...' : `فعّل الحساب وافتحه ← ${company.industry === 'clinic' ? (activePackageType === 'ai_pro' ? 'AI Voice + واتساب' : 'باقة واتساب') : ''}`}
              </button>
            )}

            <div className="grid grid-cols-2 gap-3">
              {company.status !== 'trial' && (
                <button
                  type="button"
                  onClick={toggleStatus}
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold font-cairo"
                  style={{
                    background: company.status === 'active' ? '#FEF2F2' : '#ECFDF5',
                    color: company.status === 'active' ? '#DC2626' : '#059669',
                    border: `1px solid ${company.status === 'active' ? '#FECACA' : '#A7F3D0'}`,
                  }}
                >
                  {company.status === 'active' ? <ShieldOff size={15} /> : <ShieldCheck size={15} />}
                  {company.status === 'active' ? 'تعليق الحساب' : 'إعادة التفعيل'}
                </button>
              )}
              <button
                type="button"
                onClick={save}
                disabled={saving || !changed}
                className={`inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold text-white font-cairo disabled:opacity-50 ${company.status !== 'trial' ? '' : 'col-span-2'}`}
                style={{ background: 'linear-gradient(135deg, #0EA5E9, #4F6EF7)' }}
              >
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                حفظ التغييرات
              </button>
            </div>

            {/* WhatsApp notify button — shown after activation */}
            {company.owner_phone && (
              <a
                href={`https://wa.me/966${company.owner_phone.replace(/^0/, '')}?text=${encodeURIComponent(`مرحباً ${company.owner_name} 👋\nتم تفعيل حسابك في نظام مدار بنجاح!\n\nيمكنك الدخول الآن على:\nhttps://madar.ai/login\n\nللدعم والمساعدة تواصل معنا في أي وقت.`)}`}
                target="_blank"
                rel="noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold font-cairo"
                style={{ background: '#ECFDF5', color: '#059669', border: '1px solid #A7F3D0', textDecoration: 'none' }}
              >
                <MessageSquare size={15} />
                أبلغ العميل عبر واتساب
              </a>
            )}

            {feedback && (
              <div className="rounded-2xl bg-emerald-50 p-3 text-center text-sm font-bold text-emerald-700 font-tajawal">
                {feedback}
              </div>
            )}
          </div>
        </motion.aside>
      </motion.div>
    </AnimatePresence>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white p-3" style={{ border: '1px solid #E2E8F0' }}>
      <p className="text-[11px] text-slate-500 font-tajawal">{label}</p>
      <strong className="mt-1 block text-sm text-slate-900 font-cairo">{value}</strong>
    </div>
  )
}

function ContactRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 border-t border-slate-100 py-3 first:border-t-0">
      <Icon size={15} className="text-slate-400" />
      <div className="min-w-0 flex-1">
        <p className="text-[11px] text-slate-500 font-tajawal">{label}</p>
        <p className="truncate text-sm text-slate-900 font-sora" dir="ltr">{value}</p>
      </div>
      <CopyBtn value={value} />
    </div>
  )
}
