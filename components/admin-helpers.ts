import type { Order, Offer, Store } from './ui';

export type AdminSection =
    | 'dashboard'
    | 'orders'
    | 'agencies'
    | 'vouchers'
    | 'hotels'
    | 'stock'
    | 'buyers'
    | 'finance'
    | 'disputes'
    | 'reports'
    | 'audit'
    | 'settings';

export type AdminRangePreset = 'today' | '7d' | '30d' | 'month' | 'custom';

export function bangkokDayString(d: Date = new Date()): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Bangkok',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(d);
}

export function shiftBangkokDay(days: number, from: Date = new Date()): string {
    return bangkokDayString(new Date(from.getTime() + days * 86400000));
}

export function monthStartBangkok(from: Date = new Date()): string {
    return bangkokDayString(from).slice(0, 7) + '-01';
}

export function isoToBangkokDay(iso?: string | null): string {
    if (!iso) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : bangkokDayString(d);
}

export function getPresetRange(preset: AdminRangePreset, customFrom: string, customTo: string): { from: string; to: string } {
    const today = bangkokDayString();
    if (preset === 'today') return { from: today, to: today };
    if (preset === '7d') return { from: shiftBangkokDay(-6), to: today };
    if (preset === '30d') return { from: shiftBangkokDay(-29), to: today };
    if (preset === 'month') return { from: monthStartBangkok(), to: today };
    return {
        from: customFrom || shiftBangkokDay(-29),
        to: customTo || today,
    };
}

export function inBangkokRange(iso: string | undefined, from: string, to: string): boolean {
    const day = isoToBangkokDay(iso);
    if (!day) return false;
    return (!from || day >= from) && (!to || day <= to);
}

export function daysUntil(isoDay?: string | null): number | null {
    if (!isoDay) return null;
    const today = bangkokDayString();
    const target = isoToBangkokDay(isoDay);
    if (!target) return null;
    const a = Date.parse(today + 'T00:00:00Z');
    const b = Date.parse(target + 'T00:00:00Z');
    return Math.round((b - a) / 86400000);
}

export function isExpiringSoon(offer: Pick<Offer, 'expires' | 'status' | 'available'>): boolean {
    const d = daysUntil(offer.expires);
    return d !== null && d >= 0 && d <= 30 && offer.available > 0 && ['approved', 'ready', 'paused'].includes(offer.status);
}

export function shortOrderRef(orderId: string, createdAt?: string): string {
    const day = isoToBangkokDay(createdAt).replace(/-/g, '').slice(2) || '000000';
    const clean = orderId.replace(/^LGJ-/, '').replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase();
    return `#LGJ-${day}-${clean || '0000'}`;
}

export function shortVoucherRef(offerId: string): string {
    const clean = offerId.replace(/^offer-/, '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase();
    return `VCH-${clean || '00000000'}`;
}

export function shortLotRef(offerId: string): string {
    const clean = offerId.replace(/^offer-/, '').replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase();
    return `LOT-${clean || '000000'}`;
}

export function maskEmail(email?: string | null): string {
    if (!email) return '—';
    const [local, domain] = email.split('@');
    if (!domain) return email.slice(0, 2) + '***';
    return `${local.slice(0, 2)}***@${domain}`;
}

export function maskPhone(phone?: string | null): string {
    if (!phone) return '—';
    const clean = phone.replace(/\s+/g, '');
    if (clean.length < 6) return '***';
    return `${clean.slice(0, 3)}-xxx-${clean.slice(-4)}`;
}

export function isDemoOrder(o: Order, stores?: Store[]): boolean {
    if (o.paymentMethod && o.paymentMethod !== 'bank_transfer') return true;
    if (o.id.startsWith('webdemo-') || o.buyerId.startsWith('webdemo-')) return true;
    const st = stores?.find(s => s.id === o.storeId);
    if (st && st.id.startsWith('webdemo-')) return true;
    return false;
}

export function orderCostTotal(o: Order): number {
    if (typeof o.costTotal === 'number' && o.costTotal > 0) return o.costTotal;
    return 0;
}

export function adminOrderStatusLabel(status: string): string {
    return ({
        reserved: 'รอชำระ',
        payment_review: 'รอตรวจสอบ',
        paid: 'รอผู้ขายจัดส่ง',
        sent: 'ส่งแล้ว · รอลูกค้ายืนยันรับ',
        received: 'สำเร็จ',
        cancelled: 'ยกเลิก',
        expired: 'หมดเวลาชำระ',
        disputed: 'มีข้อร้องเรียน',
        refunded: 'คืนเงินแล้ว',
    } as Record<string, string>)[status] ?? status;
}

export function adminOfferStatusLabel(offer: Offer): string {
    const d = daysUntil(offer.expires);
    if (d !== null && d < 0 && offer.status !== 'draft') return 'หมดอายุ';
    return ({
        pending: 'รอตรวจสอบ',
        approved: offer.available > 0 ? 'อนุมัติแล้ว · กำลังขาย' : 'ขายหมด',
        ready: 'อนุมัติแล้ว · รอเปิดขาย',
        paused: 'หยุดขาย',
        changes: 'ขอแก้ไข',
        rejected: 'ไม่ผ่าน',
        suspended: 'ระงับ',
        archived: 'ในคลัง',
        draft: 'ฉบับร่าง',
    } as Record<string, string>)[offer.status] ?? offer.status;
}

export function paginate<T>(rows: T[], page: number, pageSize = 15): { items: T[]; totalPages: number; currentPage: number } {
    const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
    const currentPage = Math.min(Math.max(1, page), totalPages);
    const start = (currentPage - 1) * pageSize;
    return { items: rows.slice(start, start + pageSize), totalPages, currentPage };
}

export function csvDownload(filename: string, headers: string[], rows: (string | number | boolean | null | undefined)[][]) {
    const esc = (v: string | number | boolean | null | undefined) => {
        const s = v === null || v === undefined ? '' : String(v);
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const body = '\uFEFF' + [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\r\n');
    const blob = new Blob([body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}
