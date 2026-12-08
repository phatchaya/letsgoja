'use client';
import { useMemo, useState } from 'react';
import { AppState, Icon, date, money } from './ui';
import {
    type AdminRangePreset,
    type AdminSection,
    adminOrderStatusLabel,
    bangkokDayString,
    daysUntil,
    getPresetRange,
    inBangkokRange,
    isoToBangkokDay,
    shiftBangkokDay,
    shortOrderRef,
} from './admin-helpers';

type NavigateFn = (section: AdminSection, opts?: { statusFilter?: string; search?: string; targetId?: string }) => void;

export function AdminDashboard({ state, onNavigate }: { state: AppState; onNavigate: NavigateFn }) {
    const [preset, setPreset] = useState<AdminRangePreset>('30d');
    const [customFrom, setCustomFrom] = useState(() => shiftBangkokDay(-29));
    const [customTo, setCustomTo] = useState(() => bangkokDayString());

    const range = useMemo(() => getPresetRange(preset, customFrom, customTo), [preset, customFrom, customTo]);

    const metrics = useMemo(() => {
        const rangeOrders = state.orders.filter(o => inBangkokRange(o.createdAt, range.from, range.to));
        const validSalesOrders = rangeOrders.filter(o => !['reserved', 'cancelled', 'expired', 'refunded'].includes(o.status));
        const grossSales = validSalesOrders.reduce((s, o) => s + o.total, 0);
        const feeRevenue = rangeOrders.filter(o => o.status === 'received').reduce((s, o) => s + o.fee, 0);

        const recordedPayoutOrderIds = new Set(
            (state.admin?.audit || [])
                .filter(a => a.action === 'admin.payout.record' && typeof a.targetId === 'string')
                .map(a => String(a.targetId))
        );
        const openDisputeOrderIds = new Set(state.cases.filter(c => c.status === 'open').map(c => c.orderId));

        const payableOrders = state.orders.filter(
            o => o.status === 'received' && !recordedPayoutOrderIds.has(o.id) && !openDisputeOrderIds.has(o.id)
        );
        const pendingPayout = payableOrders.reduce((s, o) => s + o.net, 0);
        const escrowHeld = state.orders
            .filter(o => ['paid', 'sent', 'disputed'].includes(o.status))
            .reduce((s, o) => s + o.total, 0);

        const readyStock = state.offers
            .filter(o => ['approved', 'ready', 'paused'].includes(o.status))
            .reduce((s, o) => s + Math.max(0, o.available || 0), 0);
        const soldVouchers = validSalesOrders.reduce((s, o) => s + o.quantity, 0);
        const totalBuyers = (state.admin?.users || []).filter(u => u.role === 'buyer').length;
        const totalAgencies = state.stores.filter(s => s.type === 'agency').length;

        const waitingPaymentReview = state.orders.filter(o => o.status === 'payment_review');
        const pendingAgencies = state.stores.filter(s => s.status !== 'approved');
        const pendingOffers = state.offers.filter(o => o.status === 'pending');
        const delayedDispatch = state.orders.filter(o => {
            if (o.status !== 'paid' || !o.paidAt) return false;
            const days = daysUntil(isoToBangkokDay(o.paidAt));
            return days !== null && days <= -2;
        });
        const openCases = state.cases.filter(c => c.status === 'open');

        return {
            rangeOrders,
            validSalesOrders,
            grossSales,
            feeRevenue,
            pendingPayout,
            payableCount: payableOrders.length,
            escrowHeld,
            readyStock,
            soldVouchers,
            totalBuyers,
            totalAgencies,
            waitingPaymentReview,
            pendingAgencies,
            pendingOffers,
            delayedDispatch,
            openCases,
        };
    }, [state, range]);

    const chartSeries = useMemo(() => {
        const map = new Map<string, { day: string; sales: number; fee: number }>();
        const end = range.to || bangkokDayString();
        const start = range.from || shiftBangkokDay(-6);
        const startMs = Date.parse(start + 'T00:00:00Z');
        const endMs = Date.parse(end + 'T00:00:00Z');
        const spanDays = Math.min(60, Math.max(1, Math.round((endMs - startMs) / 86400000) + 1));
        for (let i = 0; i < spanDays; i++) {
            const d = new Date(endMs - (spanDays - 1 - i) * 86400000).toISOString().slice(0, 10);
            map.set(d, { day: d, sales: 0, fee: 0 });
        }
        for (const o of metrics.validSalesOrders) {
            const day = isoToBangkokDay(o.createdAt);
            const bucket = map.get(day);
            if (bucket) {
                bucket.sales += o.total;
                if (o.status === 'received') bucket.fee += o.fee;
            }
        }
        const list = Array.from(map.values());
        const maxVal = Math.max(10000, ...list.map(x => x.sales));
        return { list, maxVal };
    }, [metrics.validSalesOrders, range]);

    const statusDonut = useMemo(() => {
        const groups = [
            { key: 'received', label: 'สำเร็จ', color: '#16A34A', count: 0 },
            { key: 'paid', label: 'รอส่งมอบ', color: '#FF7800', count: 0 },
            { key: 'sent', label: 'ส่งแล้ว', color: '#2563EB', count: 0 },
            { key: 'payment_review', label: 'รอตรวจยอด', color: '#F59E0B', count: 0 },
            { key: 'other', label: 'อื่น ๆ / ยกเลิก', color: '#94A3B8', count: 0 },
        ];
        for (const o of metrics.rangeOrders) {
            const g = groups.find(x => x.key === o.status) || groups[4];
            g.count += 1;
        }
        const total = Math.max(1, metrics.rangeOrders.length);
        return { groups, total, rawTotal: metrics.rangeOrders.length };
    }, [metrics.rangeOrders]);

    const topHotels = useMemo(() => {
        const map = new Map<string, { hotelId: string; name: string; qty: number; sales: number }>();
        for (const o of metrics.validSalesOrders) {
            const hId = o.snapshot.hotelId;
            const h = state.hotels.find(x => x.id === hId);
            const prev = map.get(hId) || { hotelId: hId, name: h?.name || hId, qty: 0, sales: 0 };
            prev.qty += o.quantity;
            prev.sales += o.total;
            map.set(hId, prev);
        }
        return Array.from(map.values()).sort((a, b) => b.sales - a.sales).slice(0, 5);
    }, [metrics.validSalesOrders, state.hotels]);

    const recentOrders = useMemo(
        () => state.orders.slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 5),
        [state.orders]
    );

    const svgPoints = useMemo(() => {
        const w = 520;
        const h = 150;
        const padX = 16;
        const padY = 16;
        const n = chartSeries.list.length;
        const pts = chartSeries.list.map((d, i) => {
            const x = n <= 1 ? w / 2 : padX + (i / (n - 1)) * (w - padX * 2);
            const y = h - padY - (d.sales / chartSeries.maxVal) * (h - padY * 2);
            return `${x.toFixed(1)},${y.toFixed(1)}`;
        });
        const area = pts.length ? `M ${padX},${h - padY} L ${pts.join(' L ')} L ${w - padX},${h - padY} Z` : '';
        const line = pts.length ? `M ${pts.join(' L ')}` : '';
        return { w, h, line, area };
    }, [chartSeries]);

    return (
        <div className="admin-stack">
            <div className="admin-page-head">
                <div>
                    <h1>แดชบอร์ดศูนย์จัดการแอดมิน</h1>
                    <p>ภาพรวมยอดขาย รายได้ คำสั่งซื้อ สต็อก และงานที่รอการตรวจสอบจากฐานข้อมูลจริง</p>
                </div>
                <div className="admin-date-bar">
                    {(
                        [
                            ['today', 'วันนี้'],
                            ['7d', '7 วัน'],
                            ['30d', '30 วัน'],
                            ['month', 'เดือนนี้'],
                            ['custom', 'กำหนดเอง'],
                        ] as [AdminRangePreset, string][]
                    ).map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            className={`admin-pill ${preset === key ? 'is-active' : ''}`}
                            onClick={() => setPreset(key)}
                        >
                            {label}
                        </button>
                    ))}
                    {preset === 'custom' && (
                        <div className="admin-custom-dates">
                            <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} aria-label="วันที่เริ่มต้น" />
                            <span>–</span>
                            <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} aria-label="วันที่สิ้นสุด" />
                        </div>
                    )}
                </div>
            </div>

            <div className="admin-kpi-grid-4">
                <button type="button" className="admin-kpi-card is-clickable" onClick={() => onNavigate('finance')}>
                    <span className="admin-kpi-icon is-blue"><Icon name="trendingUp" size={20} /></span>
                    <div><small>ยอดขายรวม</small><strong>{money(metrics.grossSales)}</strong></div>
                </button>
                <button type="button" className="admin-kpi-card is-clickable" onClick={() => onNavigate('finance', { statusFilter: 'fees' })}>
                    <span className="admin-kpi-icon is-green"><Icon name="wallet" size={20} /></span>
                    <div><small>รายได้ของ LetsGoJa</small><strong>{money(metrics.feeRevenue)}</strong></div>
                </button>
                <button type="button" className="admin-kpi-card is-clickable" onClick={() => onNavigate('finance', { statusFilter: 'payable' })}>
                    <span className="admin-kpi-icon is-orange"><Icon name="creditCard" size={20} /></span>
                    <div><small>เงินที่ต้องจ่ายผู้ขาย</small><strong>{money(metrics.pendingPayout)}</strong></div>
                </button>
                <button type="button" className="admin-kpi-card is-clickable" onClick={() => onNavigate('finance', { statusFilter: 'received' })}>
                    <span className="admin-kpi-icon is-navy"><Icon name="shield" size={20} /></span>
                    <div><small>เงินที่พักอยู่ในระบบ</small><strong>{money(metrics.escrowHeld)}</strong></div>
                </button>
                <button type="button" className="admin-kpi-card is-clickable" onClick={() => onNavigate('stock')}>
                    <span className="admin-kpi-icon is-blue"><Icon name="layers" size={20} /></span>
                    <div><small>วอยเชอร์พร้อมขาย</small><strong>{metrics.readyStock.toLocaleString('th-TH')} ใบ</strong></div>
                </button>
                <button type="button" className="admin-kpi-card is-clickable" onClick={() => onNavigate('orders', { statusFilter: 'received' })}>
                    <span className="admin-kpi-icon is-green"><Icon name="ticket" size={20} /></span>
                    <div><small>วอยเชอร์ขายแล้ว</small><strong>{metrics.soldVouchers.toLocaleString('th-TH')} ใบ</strong></div>
                </button>
                <button type="button" className="admin-kpi-card is-clickable" onClick={() => onNavigate('buyers')}>
                    <span className="admin-kpi-icon is-navy"><Icon name="users" size={20} /></span>
                    <div><small>ผู้ซื้อทั้งหมด</small><strong>{metrics.totalBuyers.toLocaleString('th-TH')} ราย</strong></div>
                </button>
                <button type="button" className="admin-kpi-card is-clickable" onClick={() => onNavigate('agencies')}>
                    <span className="admin-kpi-icon is-orange"><Icon name="shop" size={20} /></span>
                    <div><small>เอเจนซี่ทั้งหมด</small><strong>{metrics.totalAgencies.toLocaleString('th-TH')} แห่ง</strong></div>
                </button>
            </div>

            <section className="admin-card">
                <div className="admin-card-head">
                    <h2><Icon name="bolt" size={18} /> ศูนย์งานที่ต้องดำเนินการ (Task Center)</h2>
                    <span className="admin-muted">กดที่รายการเพื่อไปยังหน้าจัดการทันที</span>
                </div>
                <div className="admin-task-grid">
                    <button type="button" className="admin-task-item" onClick={() => onNavigate('orders', { statusFilter: 'payment_review' })}>
                        <div><small>รอตรวจสอบยอดชำระ</small><strong>{metrics.waitingPaymentReview.length} รายการ</strong></div>
                        <span className="admin-action-chip">ตรวจสอบ &rsaquo;</span>
                    </button>
                    <button type="button" className="admin-task-item" onClick={() => onNavigate('agencies', { statusFilter: 'pending' })}>
                        <div><small>รออนุมัติเอเจนซี่</small><strong>{metrics.pendingAgencies.length} แห่ง</strong></div>
                        <span className="admin-action-chip">ตรวจสอบ &rsaquo;</span>
                    </button>
                    <button type="button" className="admin-task-item" onClick={() => onNavigate('vouchers', { statusFilter: 'pending' })}>
                        <div><small>รออนุมัติวอยเชอร์</small><strong>{metrics.pendingOffers.length} รายการ</strong></div>
                        <span className="admin-action-chip">อนุมัติ &rsaquo;</span>
                    </button>
                    <button type="button" className="admin-task-item" onClick={() => onNavigate('orders', { statusFilter: 'paid' })}>
                        <div><small>ผู้ขายจัดส่งล่าช้า (&ge;2 วัน)</small><strong>{metrics.delayedDispatch.length} รายการ</strong></div>
                        <span className="admin-action-chip">ติดตาม &rsaquo;</span>
                    </button>
                    <button type="button" className="admin-task-item" onClick={() => onNavigate('finance', { statusFilter: 'payable' })}>
                        <div><small>รอโอนเงินให้ผู้ขาย</small><strong>{metrics.payableCount} รายการ</strong></div>
                        <span className="admin-action-chip">โอนเงิน &rsaquo;</span>
                    </button>
                    <button type="button" className="admin-task-item" onClick={() => onNavigate('disputes', { statusFilter: 'open' })}>
                        <div><small>ข้อร้องเรียนที่ยังไม่จบ</small><strong>{metrics.openCases.length} เคส</strong></div>
                        <span className="admin-action-chip">แก้ไข &rsaquo;</span>
                    </button>
                </div>
            </section>

            <div className="admin-two-col">
                <section className="admin-card">
                    <div className="admin-card-head">
                        <h2><Icon name="chart" size={18} /> กราฟยอดขายและรายได้ ({range.from} ถึง {range.to})</h2>
                        <strong>{money(metrics.grossSales)}</strong>
                    </div>
                    <div className="admin-chart-wrap">
                        <svg viewBox={`0 0 ${svgPoints.w} ${svgPoints.h}`} className="admin-svg-chart" role="img" aria-label="กราฟยอดขายรวม">
                            <defs>
                                <linearGradient id="adminSalesGrad" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor="#FF7800" stopOpacity="0.28" />
                                    <stop offset="100%" stopColor="#FF7800" stopOpacity="0" />
                                </linearGradient>
                            </defs>
                            {svgPoints.area && <path d={svgPoints.area} fill="url(#adminSalesGrad)" />}
                            {svgPoints.line && <path d={svgPoints.line} fill="none" stroke="#FF7800" strokeWidth="2.5" strokeLinecap="round" />}
                        </svg>
                        <div className="admin-chart-labels">
                            <span>{chartSeries.list[0]?.day || range.from}</span>
                            <span>สูงสุด/วัน {money(chartSeries.maxVal)}</span>
                            <span>{chartSeries.list[chartSeries.list.length - 1]?.day || range.to}</span>
                        </div>
                    </div>
                </section>

                <section className="admin-card">
                    <div className="admin-card-head">
                        <h2>สัดส่วนสถานะคำสั่งซื้อ</h2>
                        <span className="admin-muted">ทั้งหมด {statusDonut.rawTotal} รายการ</span>
                    </div>
                    <div className="admin-donut-layout">
                        <svg viewBox="0 0 120 120" className="admin-donut-svg" role="img" aria-label="สถานะคำสั่งซื้อ">
                            <circle cx="60" cy="60" r="44" fill="none" stroke="#E2E8F0" strokeWidth="14" />
                            {(() => {
                                const c = 2 * Math.PI * 44;
                                let offset = 0;
                                return statusDonut.groups.map(g => {
                                    const frac = g.count / statusDonut.total;
                                    const len = frac * c;
                                    const el = len > 0 ? (
                                        <circle
                                            key={g.key}
                                            cx="60"
                                            cy="60"
                                            r="44"
                                            fill="none"
                                            stroke={g.color}
                                            strokeWidth="14"
                                            strokeDasharray={`${len} ${c - len}`}
                                            strokeDashoffset={-offset}
                                            transform="rotate(-90 60 60)"
                                        />
                                    ) : null;
                                    offset += len;
                                    return el;
                                });
                            })()}
                            <text x="60" y="57" textAnchor="middle" className="admin-donut-num">{statusDonut.rawTotal}</text>
                            <text x="60" y="72" textAnchor="middle" className="admin-donut-sub">ออเดอร์</text>
                        </svg>
                        <ul className="admin-legend-list">
                            {statusDonut.groups.map(g => (
                                <li key={g.key}>
                                    <span className="admin-legend-dot" style={{ background: g.color }} />
                                    <span>{g.label}</span>
                                    <strong>{g.count}</strong>
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>
            </div>

            <div className="admin-three-col">
                <section className="admin-card">
                    <div className="admin-card-head">
                        <h2><Icon name="trophy" size={18} /> โรงแรมขายดี</h2>
                        <button type="button" className="admin-link-btn" onClick={() => onNavigate('reports')}>ดูรายงาน &rsaquo;</button>
                    </div>
                    <div className="admin-list-stack">
                        {topHotels.length ? topHotels.map((h, i) => (
                            <div key={h.hotelId} className="admin-compact-row">
                                <span className="admin-rank">{i + 1}</span>
                                <div className="admin-grow">
                                    <strong>{h.name}</strong>
                                    <small className="admin-muted">ขายแล้ว {h.qty} ใบ</small>
                                </div>
                                <strong>{money(h.sales)}</strong>
                            </div>
                        )) : <p className="admin-muted">ยังไม่มียอดขายในช่วงเวลานี้</p>}
                    </div>
                </section>

                <section className="admin-card">
                    <div className="admin-card-head">
                        <h2>คำสั่งซื้อล่าสุด</h2>
                        <button type="button" className="admin-link-btn" onClick={() => onNavigate('orders')}>ทั้งหมด &rsaquo;</button>
                    </div>
                    <div className="admin-list-stack">
                        {recentOrders.length ? recentOrders.map(o => (
                            <button key={o.id} type="button" className="admin-compact-row is-clickable" onClick={() => onNavigate('orders', { targetId: o.id })}>
                                <div className="admin-grow">
                                    <strong>{shortOrderRef(o.id, o.createdAt)} · {money(o.total)}</strong>
                                    <small className="admin-muted">{adminOrderStatusLabel(o.status)} · {date(o.createdAt)}</small>
                                </div>
                                <span className="admin-muted">&rsaquo;</span>
                            </button>
                        )) : <p className="admin-muted">ยังไม่มีคำสั่งซื้อ</p>}
                    </div>
                </section>

                <section className="admin-card">
                    <div className="admin-card-head">
                        <h2><Icon name="bell" size={18} /> การแจ้งเตือนล่าสุด</h2>
                    </div>
                    <div className="admin-list-stack">
                        {state.notifications.slice(0, 5).map(n => (
                            <div key={n.id} className="admin-compact-row">
                                <div className="admin-grow">
                                    <span>{n.message || n.title || 'แจ้งเตือนระบบ'}</span>
                                    <small className="admin-muted">{date(n.createdAt)}</small>
                                </div>
                            </div>
                        ))}
                        {!state.notifications.length && <p className="admin-muted">ไม่มีการแจ้งเตือนใหม่</p>}
                    </div>
                </section>
            </div>
        </div>
    );
}
