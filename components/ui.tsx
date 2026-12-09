import Link from 'next/link';
import { Children, cloneElement, isValidElement, type ReactNode, type ReactElement } from 'react';
import type { VoucherDetails } from '../lib/voucher-details';
export type User = {
    id: string;
    email: string;
    name: string;
    role: string;
    phone: string;
    address: string;
    avatar?: string;
    created_at?: string;
    last_login_at?: string;
    line_linked?: boolean;
};
export type Hotel = {
    id: string;
    name: string;
    thai: string;
    city: string;
    area: string;
    aliases: string;
    description: string;
    official: string;
    img: string;
    feature: string;
    rooms?: string[];
};
export type Offer = VoucherDetails & {
    id: string;
    hotelId: string;
    storeId: string;
    storeName: string;
    status: string;
    room: string;
    price: number;
    available: number;
    quantity: number;
    type: string;
    nights: number;
    guests: number;
    breakfast: boolean;
    weekend: boolean;
    expires: string;
    terms: string;
    review: string;
    reviewPhotos?: string[];
    voucherFileCount?: number;
    managedDocumentCount?: number;
    createdAt?: string;
    reservedCount?: number;
    soldCount?: number;
    expiredCount?: number;
    verificationCount?: number;
    draftData?: Record<string, unknown>;
    cost?: number | null;
    rooms?: number;
    childCount?: number;
    inclusions?: string;
    bookBy?: string;
    cancellationTerms?: string;
    weekendSurcharge?: number;
    extraBedCharge?: number;
    childSurcharge?: number;
    deliveryMode?: string;
    shippingFeeType?: string;
    dispatchDays?: number;
    resaleConfirmed?: boolean;
    publishOnApproval?: boolean;
    hasAllocatedDocuments?: boolean;
    requiresRealPayment?: boolean;
    isRealVoucher?: boolean;
    itemReviews?: {id:string;slot:number;verified:boolean}[];
    reviewOwner: string;
    source: string;
    blackouts: string[];
    mandatoryFees: number | null;
    shippingFee: number;
    children: string;
    bookingNotice: string;
    transfer: string;
    comparison?: Record<string, unknown>;
    reason?: string;
};
export type Store = {
    id: string;
    ownerId: string;
    name: string;
    type: string;
    status: string;
    bio: string;
    reviewUrl: string;
    reviewOwner: string;
    coordinator: string;
    source: string;
    reason?: string;
};
export type ReceivingBank = {
    bankCode: string;
    bankName: string;
    accountName: string;
    accountNumber: string;
    note?: string;
};
export type Order = {
    id: string;
    offerId: string;
    buyerId: string;
    buyerName?: string;
    buyerEmailMasked?: string;
    buyerPhone?: string;
    storeId: string;
    costTotal?: number;
    status: string;
    allocationMode?: 'legacy' | 'manual';
    paymentMethod?: 'simulated' | 'opn_test' | 'bank_transfer';
    transferSlip?: boolean;
    quantity: number;
    unitPrice: number;
    subtotal: number;
    shippingFee: number;
    total: number;
    feeBps: number;
    fee: number;
    net: number;
    expiresAt: string;
    createdAt: string;
    paidAt?: string;
    receivedAt?: string;
    snapshot: Offer & {
        address?: string;
        receivingBank?: ReceivingBank;
    };
    delivery?: {
        tracking?: string;
        carrier?: string;
        codes?: string[];
        fileCount?: number;
        hasSerials?: boolean;
        units?: {
            id?: string;
            slot: number;
            expires?: string | null;
            room?: string | null;
            hasFile?: boolean;
            hasSerial?: boolean;
            buyerUsedAt?: string | null;
            buyerUsedNote?: string;
        }[];
        sentAt?: string;
        shippingStatus?: string;
        shippingProof?: string;
        proofImage?: boolean;
    };
    address?: string;
    lots?: {
        offerId?: string;
        quantity: number;
        expires?: string | null;
        terms?: string | null;
        room?: string | null;
    }[];
};
export type Case = {
    id: string;
    orderId: string;
    reason: string;
    status: string;
    resolution?: string;
    resolutionReason?: string;
    adminReason?: string;
    createdAt: string;
};
export type AppState = {
    me: User | null;
    csrf: string | null;
    hotels: Hotel[];
    offers: Offer[];
    stores: Store[];
    orders: Order[];
    cases: Case[];
    notifications: {
        id: string;
        title?: string;
        kind?: string;
        message?: string;
        orderId?: string;
        createdAt: string;
    }[];
    favorites: string[];
    balance?: {
        paid: number;
        pending: number;
    };
    settings: {
        feeBps: number;
        allowSellerPriceUpdates?: boolean;
        receivingBank?: ReceivingBank;
    };
    admin?: {
        users: User[];
        rates: Record<string, unknown>[];
        audit: Record<string, unknown>[];
        ledger?: Record<string, unknown>[];
        pendingWithdrawals?: {
            id: string;
            referenceNo: string;
            storeId: string;
            storeName: string;
            amount: number;
            netAmount: number;
            status: string;
            createdAt: string;
        }[];
        pendingBanks?: {
            id: string;
            storeId: string;
            storeName: string;
            bankCode: string;
            accountNumberMasked: string;
            updatedAt: string;
        }[];
    };
    config?: {
        appEnv?: 'local' | 'preview' | 'production';
        paymentsMode?: 'simulated' | 'opn_test';
        lineMode: string;
        lineLiffId?: string;
        addFriendUrl?: string;
    };
    rates?: Record<string, unknown>[];
};
export type Mutate = (action: string, input?: Record<string, unknown>) => Promise<any>;
export const money = (v: number) => '฿' + ((v || 0) / 100).toLocaleString('th-TH', { maximumFractionDigits: 2 });
export const date = (v?: string) => v ? new Date(v).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' }) : '—';
export const typeText = (o: Pick<Offer, 'type'>) => o.type === 'paper' ? 'ฉบับกระดาษ' : 'E-Voucher';
export const storeTypeText = (type:string) => ({agency:'เอเจนซี่', hotel:'โรงแรม', blogger:'บล็อกเกอร์ / ครีเอเตอร์'}[type] ?? type);
export const statusText: Record<string, string> = { reserved: 'รอชำระเงิน', payment_review: 'แนบสลิปแล้ว · รอตรวจยอด', paid: 'ชำระแล้ว · รอร้านส่งมอบ', sent: 'ส่งแล้ว · รอยืนยันรับ', received: 'ได้รับวอยเชอร์แล้ว', cancelled: 'ยกเลิกแล้ว', expired: 'หมดเวลาชำระ', disputed: 'กำลังตรวจสอบปัญหา', refunded: 'คืนเงินแล้ว', approved: 'อนุมัติแล้ว', pending: 'รอตรวจสอบ', changes: 'กรุณาแก้ไข', paused: 'พักประกาศ', open: 'รอแอดมินตรวจสอบ', resolved: 'ปิดเคสแล้ว', draft: 'ฉบับร่าง', ready: 'อนุมัติ รอเปิดขาย', active: 'เปิดขาย', archived: 'เข้าคลัง', rejected: 'ไม่อนุมัติ', suspended: 'แอดมินระงับ', 'sold-out': 'ขายหมด', 'listing-expired': 'วอยเชอร์หมดอายุ' };
const paths: Record<string, string> = { chevron:'m6 9 6 6 6-6', sort:'M4 6h15M4 12h10M4 18h5m10-6v8m-3-3 3 3 3-3', search: 'M21 21l-5-5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0', pin: 'M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 0 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0', ticket: 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4V6ZM15 7v2m0 2v2m0 2v2', heart: 'M20.5 4.9a5.7 5.7 0 0 0-8.5 1.5 5.7 5.7 0 0 0-8.5-1.5c-3.2 3.1-2.5 7 .7 10.1l7.8 6 7.8-6c3.2-3.1 3.9-7 .7-10.1Z', bag: 'M4 7h16v14H4V7ZM8 9V6a4 4 0 0 1 8 0v3', shop: 'M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 0 1-4.5 2 3 3 0 0 1-4.5 0 3 3 0 0 1-4.5 0A3 3 0 0 1 3 10ZM10 20v-5h4v5', wallet: 'M20 8V4H6a3 3 0 0 0 0 6h15v10H5a2 2 0 0 1-2-2V7M21 13h-5v4h5', right: 'm9 5 7 7-7 7', users: 'M12 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM2 21v-2a7 7 0 0 1 14 0v2m2-16a3.5 3.5 0 0 1 0 6m1 3a5 5 0 0 1 3 5', user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2', shield: 'm12 2 8 3v6c0 5-4 8.5-8 11-4-2.5-8-6-8-11V5Zm-3.5 9.5 2.5 2.5 5-5', check: 'm4 12 5 5L20 6', calendar: 'M3 5h18v16H3V5ZM7 3v4m10-4v4M3 11h18', bed: 'M3 18V7m0 8h18v5M3 18h18M7 15v-4h11a3 3 0 0 1 3 3v1', plus: 'M12 4v16M4 12h16', bell: 'M4 17h16c-2-3-2-4-2-8a6 6 0 0 0-12 0c0 4 0 5-2 8Zm6 3h4', close: 'm6 6 12 12M18 6 6 18', book: 'M3 4.5c4-1 6-.5 9 1.5 3-2 5-2.5 9-1.5V19c-4-1-7 0-9 1.5-2-1.5-5-2.5-9-1.5ZM12 6v14', grid: 'M3 3h7v7H3V3Zm11 0h7v7h-7V3ZM3 14h7v7H3v-7Zm11 0h7v7h-7v-7', home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z', layers: 'M12 2 2 7l10 5 10-5-10-5ZM2 12l10 5 10-5M2 17l10 5 10-5', chart: 'M4 20V10m6 10V4m6 16v-7m6 7v-4', help: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM9.5 9a2.5 2.5 0 0 1 5 .8c0 1.7-2.5 2.2-2.5 3.7m0 3.5h.01', copy: 'M9 9h11v11H9V9ZM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1', eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z', send: 'm22 2-7 20-4-9-9-4 20-7Z', pause: 'M10 4H6v16h4V4Zm8 0h-4v16h4V4Z', play: 'm6 4 14 8-14 8V4Z', archive: 'M3 7h18v13H3V7ZM2 4h20v3H2V4Zm8 7h4', menu: 'M4 7h16M4 12h16M4 17h16', logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9', alert: 'M12 9v4m0 4h.01M10.3 3.9 1.8 18.2A2 2 0 0 0 3.5 21h17a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z', trophy: 'M8 21h8m-4-4v4m-5-9a5 5 0 0 0 10 0V4H7v8Zm-2-6H3v2a3 3 0 0 0 3 3m13-5h2v2a3 3 0 0 1-3 3', bolt: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z', clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-14v4l3 2', fileText: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm0 0v6h6M8 13h8M8 17h5', building: 'M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M9 7h2m2 0h2M9 11h2m2 0h2M9 21v-4a2 2 0 0 1 4 0v4', creditCard: 'M2 7h20v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7Zm0 0V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v1M2 11h20M6 15h4', headphones: 'M3 18v-6a9 9 0 0 1 18 0v6M3 18a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3v5Zm18 0a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3v5Z', history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 3', settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-2.1a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V19a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H5a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V5a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H19a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z', download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3', externalLink: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3', shieldAlert: 'm12 2 8 3v6c0 5-4 8.5-8 11-4-2.5-8-6-8-11V5l8-3Zm0 7v4m0 3.5h.01', filter: 'M22 3H2l8 9.5V19l4 2v-8.5L22 3Z', trendingUp: 'm23 6-9.5 9.5-5-5L1 18M17 6h6v6', checkCircle: 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3', xCircle: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm3-13-6 6m0-6 6 6', truck: 'M1 3h15v13H1V3Zm15 5h4l3 4v4h-7V8ZM5.5 18.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm13 0a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z', moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z', sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6', mail: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm0 2 8 5 8-5', phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.2a2 2 0 0 1 2.1-.5c.8.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z', edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z', camera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2v11ZM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', crown: 'm2 7 4 12h12l4-12-5 4-5-6-5 6-5-4Z', link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7', monitor: 'M3 4h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm5 17h8m-4-4v4' };
export function Icon({ name, size = 20 }: {
    name: string;
    size?: number;
}) { return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name] || paths.ticket}/></svg>; }
export function Badge({ status }: {
    status: string;
}) { return <span className={`badge status-${status}`}>{statusText[status] || status}</span>; }
export function Demo() { return <span className="demo-tag"><span />เงินและบัตรจำลอง</span>; }
export function Empty({ title, body, href = '/hotels', label = 'ค้นหาโรงแรม' }: {
    title: string;
    body: string;
    href?: string;
    label?: string;
}) { return <div className="empty"><Icon name="ticket" size={36}/><h3>{title}</h3><p>{body}</p><Link className="blue-button" href={href}>{label}</Link></div>; }
export function Field({ label, children, className = '' }: {
    label: string;
    children: ReactNode;
    className?: string;
}) { return <label className={`field ${className}`}><span>{label}</span>{Children.map(children,child=>isValidElement(child)&&typeof child.type==='string'&&['input','select','textarea'].includes(child.type)?cloneElement(child as ReactElement<{'aria-label'?:string}>,{'aria-label':(child.props as {'aria-label'?:string})['aria-label']||label}):child)}</label>; }
export function Head({ title, body, children }: {
    title: string;
    body?: string;
    children?: ReactNode;
}) { return <div className="page-head"><div><h1>{title}</h1>{body ? <p>{body}</p> : null}</div>{children}</div>; }
export function Product({ offer, hotel, quantity }: {
    offer: Offer;
    hotel?: Hotel;
    quantity?: number;
}) { return <div className="product-cover">{hotel ? <img src={hotel.img} alt={hotel.name}/> : null}<div><span className="lead-kicker">{typeText(offer)}{quantity ? ` · ${quantity} ใบ` : ''}</span><h3>{hotel?.name || offer.hotelId}</h3><p>{offer.room} · {offer.nights} คืน · {offer.guests} คน</p></div></div>; }
export function Amount({ label, value, total = false }: {
    label: string;
    value: ReactNode;
    total?: boolean;
}) { return <div className={`amount ${total ? 'total' : ''}`}><span>{label}</span><strong>{value}</strong></div>; }
export function AuthNeeded({ path }: {
    path: string;
}) { return <Empty title="เข้าสู่ระบบเพื่อดูข้อมูลของคุณ" body="บัญชีเดียวใช้ซื้อวอยเชอร์ ติดตามออเดอร์ และเชื่อม LINE ได้" href={'/login?returnTo=' + encodeURIComponent(path)} label="เข้าสู่ระบบ"/>; }
export function safeReturn(value: string | null) { return value && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !/[\u0000-\u001f\u007f]/.test(value) ? value : '/hotels'; }
export function safeExternal(value?: string) { return value && /^https?:\/\//i.test(value) ? value : undefined; }
