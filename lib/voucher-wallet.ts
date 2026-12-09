export type WalletTab = 'received' | 'pending_delivery' | 'pending_payment' | 'history';
export type ExpirySeverity = 'expired' | 'critical' | 'warning' | 'normal' | 'unknown';
export type WalletSortBy = 'expiry_asc' | 'created_desc' | 'created_asc';

export type OrderLotSummary = {
  offerId?: string;
  quantity: number;
  expires?: string | null;
  terms?: string | null;
  room?: string | null;
};

export type WalletOrderLike = {
  id: string;
  status: string;
  quantity: number;
  createdAt: string;
  snapshot?: {
    expires?: string | null;
    type?: string;
    room?: string;
  };
  lots?: OrderLotSummary[];
  delivery?: {
    units?: { buyerUsedAt?: string | null }[];
  };
};

export type OrderUsageSummary = {
  total: number;
  usedCount: number;
  remainingCount: number;
  allUsed: boolean;
  partiallyUsed: boolean;
};

export function getOrderUsageSummary(
  order: Pick<WalletOrderLike, 'quantity' | 'delivery'>,
): OrderUsageSummary {
  const units = order.delivery?.units ?? [];
  const total = units.length > 0 ? units.length : Number(order.quantity || 0);
  const usedCount = units.filter((u) => Boolean(u.buyerUsedAt)).length;
  const remainingCount = Math.max(0, total - usedCount);
  const allUsed = total > 0 && usedCount >= total;
  const partiallyUsed = usedCount > 0 && usedCount < total;
  return { total, usedCount, remainingCount, allUsed, partiallyUsed };
}

export type VoucherExpiryInfo = {
  earliestExpires: string | null;
  latestExpires: string | null;
  hasMultipleExpiryDates: boolean;
  daysRemaining: number | null;
  severity: ExpirySeverity;
  isExpired: boolean;
  lotDates: string[];
};

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export function getBangkokTodayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function parseIsoDate(value?: string | null): string | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = ISO_DATE_RE.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return trimmed;
}

export function diffCalendarDays(targetIso: string, todayIso: string): number {
  const [ty, tm, td] = targetIso.split('-').map(Number);
  const [ny, nm, nd] = todayIso.split('-').map(Number);
  const targetUtc = Date.UTC(ty, tm - 1, td);
  const todayUtc = Date.UTC(ny, nm - 1, nd);
  return Math.round((targetUtc - todayUtc) / MS_PER_DAY);
}

export function getOrderVoucherExpiry(
  order: Pick<WalletOrderLike, 'snapshot' | 'lots'>,
  now: Date = new Date(),
): VoucherExpiryInfo {
  const validDates: string[] = [];
  if (order.lots && order.lots.length > 0) {
    for (const lot of order.lots) {
      const parsed = parseIsoDate(lot.expires);
      if (parsed) validDates.push(parsed);
    }
  } else {
    const parsed = parseIsoDate(order.snapshot?.expires);
    if (parsed) validDates.push(parsed);
  }

  const lotDates = Array.from(new Set(validDates)).sort();
  if (lotDates.length === 0) {
    return {
      earliestExpires: null,
      latestExpires: null,
      hasMultipleExpiryDates: false,
      daysRemaining: null,
      severity: 'unknown',
      isExpired: false,
      lotDates: [],
    };
  }

  const todayIso = getBangkokTodayIso(now);
  const earliestExpires = lotDates[0];
  const latestExpires = lotDates[lotDates.length - 1];
  const hasMultipleExpiryDates = lotDates.length > 1;
  const latestDays = diffCalendarDays(latestExpires, todayIso);
  const daysRemaining = diffCalendarDays(earliestExpires, todayIso);
  const isExpired = latestDays < 0;

  let severity: ExpirySeverity;
  if (isExpired || daysRemaining < 0) {
    severity = 'expired';
  } else if (daysRemaining <= 7) {
    severity = 'critical';
  } else if (daysRemaining <= 30) {
    severity = 'warning';
  } else {
    severity = 'normal';
  }

  return {
    earliestExpires,
    latestExpires,
    hasMultipleExpiryDates,
    daysRemaining,
    severity,
    isExpired,
    lotDates,
  };
}

export function getWalletTab(
  order: Pick<WalletOrderLike, 'status' | 'quantity' | 'snapshot' | 'lots' | 'delivery'>,
  now: Date = new Date(),
): WalletTab {
  if (order.status === 'received') {
    if (getOrderUsageSummary(order).allUsed) return 'history';
    return getOrderVoucherExpiry(order, now).isExpired ? 'history' : 'received';
  }
  if (order.status === 'paid' || order.status === 'sent') {
    return 'pending_delivery';
  }
  if (order.status === 'reserved' || order.status === 'payment_review') {
    return 'pending_payment';
  }
  return 'history';
}

export type WalletStatusTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

export function getWalletDisplayStatus(
  order: Pick<WalletOrderLike, 'status' | 'quantity' | 'snapshot' | 'lots' | 'delivery'>,
  now: Date = new Date(),
): { code: string; label: string; tone: WalletStatusTone } {
  if (order.status === 'received') {
    const usage = getOrderUsageSummary(order);
    if (usage.allUsed) {
      return { code: 'buyer_used', label: 'ใช้งานแล้ว', tone: 'neutral' };
    }
    if (getOrderVoucherExpiry(order, now).isExpired) {
      return { code: 'voucher_expired', label: 'วอยเชอร์หมดอายุ', tone: 'neutral' };
    }
    if (usage.partiallyUsed) {
      return {
        code: 'received',
        label: `ใช้แล้ว ${usage.usedCount} / ${usage.total} ใบ`,
        tone: 'success',
      };
    }
    return { code: 'received', label: 'ได้รับวอยเชอร์แล้ว', tone: 'success' };
  }
  switch (order.status) {
    case 'paid':
      return { code: 'paid', label: 'รอส่งมอบ', tone: 'info' };
    case 'sent':
      return { code: 'sent', label: 'จัดส่งแล้ว · รอยืนยันรับ', tone: 'warning' };
    case 'reserved':
      return { code: 'reserved', label: 'รอชำระเงิน', tone: 'warning' };
    case 'payment_review':
      return { code: 'payment_review', label: 'กำลังตรวจสอบการชำระเงิน', tone: 'info' };
    case 'expired':
      return { code: 'expired', label: 'หมดเวลาชำระเงิน', tone: 'neutral' };
    case 'cancelled':
      return { code: 'cancelled', label: 'ยกเลิก', tone: 'neutral' };
    case 'refunded':
      return { code: 'refunded', label: 'คืนเงิน', tone: 'neutral' };
    case 'disputed':
      return { code: 'disputed', label: 'กำลังตรวจสอบปัญหา', tone: 'danger' };
    default:
      return { code: order.status, label: order.status, tone: 'neutral' };
  }
}

export function getWalletCounts(
  orders: Pick<WalletOrderLike, 'status' | 'quantity' | 'snapshot' | 'lots' | 'delivery'>[],
  now: Date = new Date(),
): {
  receivedVouchers: number;
  receivedOrders: number;
  pendingDeliveryOrders: number;
  pendingPaymentOrders: number;
  historyOrders: number;
} {
  let receivedVouchers = 0;
  let receivedOrders = 0;
  let pendingDeliveryOrders = 0;
  let pendingPaymentOrders = 0;
  let historyOrders = 0;

  for (const order of orders) {
    const tab = getWalletTab(order, now);
    if (tab === 'received') {
      receivedOrders += 1;
      receivedVouchers += getOrderUsageSummary(order).remainingCount;
    } else if (tab === 'pending_delivery') {
      pendingDeliveryOrders += 1;
    } else if (tab === 'pending_payment') {
      pendingPaymentOrders += 1;
    } else {
      historyOrders += 1;
    }
  }

  return {
    receivedVouchers,
    receivedOrders,
    pendingDeliveryOrders,
    pendingPaymentOrders,
    historyOrders,
  };
}

export function sortWalletOrders<T extends WalletOrderLike>(
  orders: T[],
  sortBy: WalletSortBy,
  now: Date = new Date(),
): T[] {
  const copy = orders.slice();
  if (sortBy === 'created_desc') {
    return copy.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
  if (sortBy === 'created_asc') {
    return copy.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }
  return copy.sort((a, b) => {
    const expA = getOrderVoucherExpiry(a, now).earliestExpires;
    const expB = getOrderVoucherExpiry(b, now).earliestExpires;
    if (expA && expB) {
      if (expA !== expB) return expA.localeCompare(expB);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }
    if (expA && !expB) return -1;
    if (!expA && expB) return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}
