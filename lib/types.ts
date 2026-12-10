export type Plan = 'lembar' | 'premium' | 'eksklusif';
export type Invitation = {
  id: string;
  owner: string;
  slug: string;
  data: Record<string, unknown>;
  plan: Plan;
  status: 'draft' | 'published';
  reveal_at: string | null;
  paid_until: string | null;
  created_at: string;
  updated_at: string;
};
export const RESERVED = ['login', 'logout', 'dashboard', 'buat', 'auth', 'api', 'tema', 'harga', 'admin', 'kamera', 'rangkai', 'reseller', 'mitra', 'promo'];
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,39}$/;
export const PRICES: Record<'premium' | 'eksklusif', number> = {
  premium: Number(process.env.PRICE_PREMIUM || 149000),
  eksklusif: Number(process.env.PRICE_EKSKLUSIF || 349000),
};
