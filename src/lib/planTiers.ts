/** The plans a company can be on, from none to custom. Only an admin changes a company's plan. */
export type PlanTier = 'free' | 'starter' | 'pro' | 'scale' | 'enterprise'

export const PLAN_TIERS: { id: PlanTier; label: string; monthly: number | null }[] = [
  { id: 'free', label: 'مجانية', monthly: 0 },
  { id: 'starter', label: 'ستارتر', monthly: 650 },
  { id: 'pro', label: 'برو', monthly: 1200 },
  { id: 'scale', label: 'سكيل', monthly: 2400 },
  { id: 'enterprise', label: 'المؤسسات', monthly: null },
]

export const tierLabel = (id: string | null | undefined) => PLAN_TIERS.find((t) => t.id === id)?.label ?? 'مجانية'
export const tierRank = (id: string | null | undefined) => Math.max(0, PLAN_TIERS.findIndex((t) => t.id === id))
