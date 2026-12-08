'use client';
import { useMemo, useState } from 'react';
import { AppState, Icon, money } from './ui';
import { bangkokDayString, csvDownload, inBangkokRange, shiftBangkokDay } from './admin-helpers';

export function AdminReports({ state }: { state: AppState }) {
    const [from, setFrom] = useState(() => shiftBangkokDay(-29));
    const [to, setTo] = useState(() => bangkokDayString());
    const [hotelFilter, setHotelFilter] = useState('all');
    const [agencyFilter, setAgencyFilter] = useState('all');

    const scopedOrders = useMemo(() => {
        return state.orders.filter(o => {
            if (!inBangkokRange(o.createdAt, from, to)) return false;
            if (hotelFilter !== 'all' && o.snapshot.hotelId !== hotelFilter) return false;
            if (agencyFilter !== 'all' && o.storeId !== agencyFilter) return false;
            return true;
        });
    }, [state.orders, from, to, hotelFilter, agencyFilter]);

    const stats = useMemo(() => {
        const valid = scopedOrders.filter(o => !['reserved', 'cancelled', 'expired', 'refunded'].includes(o.status));
        const sales = valid.reduce((s, o) => s + o.total, 0);
        const fees = scopedOrders.filter(o => o.status === 'received').reduce((s, o) => s + o.fee, 0);
        const vouchersSold = valid.reduce((s, o) => s + o.quantity, 0);
        const cancelRefund = scopedOrders.filter(o => ['cancelled', 'refunded'].includes(o.status)).length;
        const cancelRate = scopedOrders.length ? (cancelRefund / scopedOrders.length) * 100 : 0;

        const priorOrdersByBuyer = new Map<string, number>();
        for (const o of state.orders) {
            priorOrdersByBuyer.set(o.buyerId, (priorOrdersByBuyer.get(o.buyerId) || 0) + 1);
        }
        const buyersInScope = Array.from(new Set(valid.map(o => o.buyerId)));
        const repeatBuyers = buyersInScope.filter(b => (priorOrdersByBuyer.get(b) || 0) > 1).length;
        const newBuyers = buyersInScope.length - repeatBuyers;

        const hotelMap = new Map<string, { name: string; room: string; orders: number; qty: number; sales: number }>();
        for (const o of valid) {
            const key = `${o.snapshot.hotelId}::${o.snapshot.room}`;
            const hName = state.hotels.find(h => h.id === o.snapshot.hotelId)?.name || o.snapshot.hotelId;
            const prev = hotelMap.get(key) || { name: hName, room: o.snapshot.room, orders: 0, qty: 0, sales: 0 };
            prev.orders += 1;
            prev.qty += o.quantity;
            prev.sales += o.total;
            hotelMap.set(key, prev);
        }

        const agencyMap = new Map<string, { name: string; orders: number; qty: number; sales: number; fees: number; disputes: number }>();
        for (const o of valid) {
            const stName = state.stores.find(s => s.id === o.storeId)?.name || o.storeId;
            const prev = agencyMap.get(o.storeId) || { name: stName, orders: 0, qty: 0, sales: 0, fees: 0, disputes: 0 };
            prev.orders += 1;
            prev.qty += o.quantity;
            prev.sales += o.total;
            if (o.status === 'received') prev.fees += o.fee;
            agencyMap.set(o.storeId, prev);
        }
        for (const c of state.cases) {
            const ord = scopedOrders.find(o => o.id === c.orderId);
            if (ord) {
                const row = agencyMap.get(ord.storeId);
                if (row) row.disputes += 1;
            }
        }

        return {
            sales,
            fees,
            ordersCount: valid.length,
            vouchersSold,
            cancelRate,
            newBuyers,
            repeatBuyers,
            topRooms: Array.from(hotelMap.values()).sort((a, b) => b.sales - a.sales).slice(0, 10),
            agencyPerf: Array.from(agencyMap.values()).sort((a, b) => b.sales - a.sales),
        };
    }, [scopedOrders, state.orders, state.hotels, state.stores, state.cases]);

    function handleExportCsv() {
        csvDownload(
            `letsgoja-report-${from}-to-${to}.csv`,
            ['Order ID', 'Created At', 'Agency', 'Hotel', 'Room Type', 'Qty', 'Total (THB)', 'Fee (THB)', 'Net (THB)', 'Status'],
            scopedOrders.map(o => [
                o.id,
                o.createdAt,
                state.stores.find(s => s.id === o.storeId)?.name || o.storeId,
                state.hotels.find(h => h.id === o.snapshot.hotelId)?.name || o.snapshot.hotelId,
                o.snapshot.room,
                o.quantity,
                (o.total / 100).toFixed(2),
                (o.fee / 100).toFixed(2),
                (o.net / 100).toFixed(2),
                o.status,
            ])
        );
    }

    return (
        <div className="admin-stack">
            <div className="admin-page-head">
                <div>
                    <h1>รายงานและสถิติ</h1>
                    <p>สรุปยอดขาย รายได้ค่าธรรมเนียม ประสิทธิภาพเอเจนซี่ และห้องพักขายดีจากข้อมูลจริง</p>
                </div>
                <button type="button" className="admin-btn-primary" onClick={handleExportCsv}>
                    <Icon name="download" size={16} /> Export CSV ({scopedOrders.length} ออเดอร์)
                </button>
            </div>

            <div className="admin-toolbar">
                <input type="date" value={from} onChange={e => setFrom(e.target.value)} aria-label="ตั้งแต่วันที่" />
                <span>ถึง</span>
                <input type="date" value={to} onChange={e => setTo(e.target.value)} aria-label="ถึงวันที่" />
                <select value={hotelFilter} onChange={e => setHotelFilter(e.target.value)} aria-label="กรองโรงแรม">
                    <option value="all">ทุกโรงแรม</option>
                    {state.hotels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                </select>
                <select value={agencyFilter} onChange={e => setAgencyFilter(e.target.value)} aria-label="กรองเอเจนซี่">
                    <option value="all">ทุกเอเจนซี่</option>
                    {state.stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
            </div>

            <div className="admin-kpi-grid-4">
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-blue"><Icon name="trendingUp" size={18} /></span><div><small>ยอดขายรวม</small><strong>{money(stats.sales)}</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-green"><Icon name="wallet" size={18} /></span><div><small>รายได้ค่าธรรมเนียม</small><strong>{money(stats.fees)}</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-navy"><Icon name="bag" size={18} /></span><div><small>คำสั่งซื้อสำเร็จ/กำลังดำเนินการ</small><strong>{stats.ordersCount} ออเดอร์ ({stats.vouchersSold} ใบ)</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-orange"><Icon name="users" size={18} /></span><div><small>ผู้ซื้อใหม่ / ซื้อซ้ำ</small><strong>{stats.newBuyers} / {stats.repeatBuyers} · ยกเลิก {stats.cancelRate.toFixed(1)}%</strong></div></div>
            </div>

            <div className="admin-two-col">
                <section className="admin-card admin-stack">
                    <h2>โรงแรมและห้องพักขายดี</h2>
                    <div className="admin-table-wrap">
                        <table className="admin-table">
                            <thead><tr><th>โรงแรม / ห้องพัก</th><th>ออเดอร์</th><th>วอยเชอร์</th><th>ยอดขาย</th></tr></thead>
                            <tbody>
                                {stats.topRooms.map((r, i) => (
                                    <tr key={i}>
                                        <td><strong>{r.name}</strong><small className="admin-muted admin-block">{r.room}</small></td>
                                        <td>{r.orders}</td>
                                        <td>{r.qty} ใบ</td>
                                        <td><strong>{money(r.sales)}</strong></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {!stats.topRooms.length && <div className="admin-empty">ไม่มีข้อมูลยอดขายในช่วงเวลาที่เลือก</div>}
                    </div>
                </section>

                <section className="admin-card admin-stack">
                    <h2>ประสิทธิภาพรายเอเจนซี่</h2>
                    <div className="admin-table-wrap">
                        <table className="admin-table">
                            <thead><tr><th>เอเจนซี่</th><th>ออเดอร์</th><th>ขายแล้ว</th><th>ยอดขาย</th><th>ค่าธรรมเนียม</th><th>เคส</th></tr></thead>
                            <tbody>
                                {stats.agencyPerf.map((a, i) => (
                                    <tr key={i}>
                                        <td><strong>{a.name}</strong></td>
                                        <td>{a.orders}</td>
                                        <td>{a.qty} ใบ</td>
                                        <td><strong>{money(a.sales)}</strong></td>
                                        <td>{money(a.fees)}</td>
                                        <td>{a.disputes}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {!stats.agencyPerf.length && <div className="admin-empty">ไม่มีข้อมูลเอเจนซี่ในช่วงเวลาที่เลือก</div>}
                    </div>
                </section>
            </div>
        </div>
    );
}
