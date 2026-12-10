import { getPool } from '@/lib/db/pool';

export type PricingPlan = { id: string; name: string; tagline: string; priceMinor: number; features: string[]; featured: boolean };

/** Used when the database is unreachable (for example during a build without DATABASE_URL). */
export const DEFAULT_PLANS: PricingPlan[] = [
  { id: 'basic', name: 'Basic', tagline: 'Perfect for occasional use', priceMinor: 20, features: ['Standard delivery', '200+ countries', 'Email support'], featured: false },
  { id: 'pro', name: 'Pro', tagline: 'For regular users', priceMinor: 16, features: ['Faster delivery', '200+ countries', 'Priority support'], featured: true },
  { id: 'business', name: 'Business', tagline: 'For high volume', priceMinor: 12, features: ['Lowest rates', 'Global coverage', 'Dedicated support'], featured: false },
];

export const formatPlanPrice = (minor: number) => `$${(minor / 100).toFixed(2)}`;

export async function getPlans(): Promise<PricingPlan[]> {
  try {
    const result = await getPool().query<{ id: string; name: string; tagline: string; price_minor: number; features: string[]; featured: boolean }>(
      'SELECT id,name,tagline,price_minor,features,featured FROM pricing_plans WHERE active ORDER BY sort_order, id');
    if (!result.rows.length) return DEFAULT_PLANS;
    return result.rows.map(r => ({ id: r.id, name: r.name, tagline: r.tagline, priceMinor: r.price_minor, features: r.features, featured: r.featured }));
  } catch {
    return DEFAULT_PLANS;
  }
}
