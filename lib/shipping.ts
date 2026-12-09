export type CarrierOption = {
  value: string;
  label: string;
  trackingUrl?: (tracking: string) => string;
};

export const DEFAULT_PAPER_SHIPPING_FEE_SATANG = 5000;

export const THAI_CARRIERS: readonly CarrierOption[] = [
  {
    value: 'ไปรษณีย์ไทย (EMS / ลงทะเบียน)',
    label: 'ไปรษณีย์ไทย (EMS / ลงทะเบียน)',
    trackingUrl: (tracking) =>
      `https://track.thailandpost.co.th/?trackNumber=${encodeURIComponent(tracking)}`,
  },
  {
    value: 'Flash Express',
    label: 'Flash Express',
    trackingUrl: (tracking) =>
      `https://www.flashexpress.co.th/fle/tracking?se=${encodeURIComponent(tracking)}`,
  },
  {
    value: 'KEX (Kerry Express)',
    label: 'KEX (Kerry Express)',
    trackingUrl: (tracking) =>
      `https://th.kex-express.com/th/track/?track=${encodeURIComponent(tracking)}`,
  },
  {
    value: 'J&T Express',
    label: 'J&T Express',
    trackingUrl: () => 'https://www.jtexpress.co.th/service/track',
  },
  {
    value: 'Shopee Express (SPX)',
    label: 'Shopee Express (SPX)',
    trackingUrl: (tracking) =>
      `https://spx.co.th/track?${encodeURIComponent(tracking)}`,
  },
  {
    value: 'GrabExpress / LINE MAN (ส่งด่วน)',
    label: 'GrabExpress / LINE MAN (ส่งด่วน)',
  },
] as const;

export const OTHER_CARRIER_VALUE = '__other__';

export function isPresetCarrier(carrier?: string | null): boolean {
  const trimmed = (carrier || '').trim();
  return THAI_CARRIERS.some((item) => item.value === trimmed);
}

export function getTrackingUrl(carrier?: string | null, tracking?: string | null): string | null {
  const c = (carrier || '').trim().toLowerCase();
  const t = (tracking || '').trim();
  if (!c || !t) return null;

  const exact = THAI_CARRIERS.find((item) => item.value.toLowerCase() === c);
  if (exact) {
    return exact.trackingUrl ? exact.trackingUrl(t) : null;
  }

  if (c.includes('ไปรษณีย์') || c.includes('ems') || c.includes('thailand post')) {
    return `https://track.thailandpost.co.th/?trackNumber=${encodeURIComponent(t)}`;
  }
  if (c.includes('flash')) {
    return `https://www.flashexpress.co.th/fle/tracking?se=${encodeURIComponent(t)}`;
  }
  if (c.includes('kerry') || c.includes('kex')) {
    return `https://th.kex-express.com/th/track/?track=${encodeURIComponent(t)}`;
  }
  if (c.includes('j&t') || c.includes('jnt')) {
    return 'https://www.jtexpress.co.th/service/track';
  }
  if (c.includes('spx') || c.includes('shopee')) {
    return `https://spx.co.th/track?${encodeURIComponent(t)}`;
  }
  return null;
}
