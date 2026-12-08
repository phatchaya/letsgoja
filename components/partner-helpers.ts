import type { Offer, Order } from './ui';

export type PartnerSection = 'dashboard' | 'orders' | 'vouchers' | 'stock' | 'revenue' | 'profile';

export type PartnerUnit = {
  id: string;
  offerId: string;
  hotelId: string;
  room: string;
  type: string;
  expires: string;
  status: string;
  hasFile: boolean;
  reviewed: boolean;
  number: string;
  orderId: string | null;
  orderStatus: string | null;
  buyerName: string | null;
  deliveredAt: string | null;
};

export type PartnerLedgerEntry = {
  id: string;
  orderId: string;
  offerId: string;
  hotelId: string;
  room: string;
  kind: 'hold' | 'fee' | 'payout' | 'refund';
  amount: number;
  quantity: number;
  total: number;
  fee: number;
  net: number;
  createdAt: string;
};

export function bangkokToday() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
}

export function isoBangkokDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
}

export function addDaysIso(dayIso: string, delta: number) {
  const [y, m, d] = dayIso.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d) + delta * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

export function daysUntil(expires: string, today = bangkokToday()) {
  if (!expires) return 9999;
  const [ey, em, ed] = expires.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  if (!ey || !ty) return 9999;
  return Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(ty, tm - 1, td)) / 86400000);
}

export function offerDisplayStatus(offer: Offer, today = bangkokToday()) {
  if (!['approved', 'ready', 'paused'].includes(offer.status)) return offer.status;
  if (offer.expires && offer.expires < today) return 'listing-expired';
  return offer.status === 'approved' ? (offer.available ? 'active' : 'sold-out') : offer.status;
}

export function isExpiringSoon(offer: Offer, today = bangkokToday(), withinDays = 14) {
  const left = daysUntil(offer.expires, today);
  return left >= 0 && left <= withinDays && offer.available > 0 && offer.status === 'approved';
}

export function shortOrderRef(id: string) {
  const clean = id.replace(/^LGJ-/i, '');
  if (clean.length <= 12) return `#${id}`;
  return `#LGJ-${clean.slice(0, 8).toUpperCase()}`;
}

export function shortLotRef(id: string) {
  const clean = id.replace(/^offer-/i, '');
  if (clean.length <= 16) return clean.toUpperCase();
  return `LOT-${clean.slice(0, 6).toUpperCase()}`;
}

export function formatTimeBangkok(iso?: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Bangkok',
  });
}

export function orderCostTotal(order: Order, offersById: Map<string, Offer>) {
  if (typeof order.costTotal === 'number') return order.costTotal;
  const offer = offersById.get(order.offerId);
  const unitCost = typeof offer?.cost === 'number' ? offer.cost : 0;
  return unitCost * order.quantity;
}
