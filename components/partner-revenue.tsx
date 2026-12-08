'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Badge, date, Field, Icon, money, type AppState, type Offer, type Order } from './ui';
import { addDaysIso, bangkokToday, isoBangkokDate, orderCostTotal, shortOrderRef, type PartnerLedgerEntry } from './partner-helpers';

export function PartnerRevenue({
  state,
  offers,
  orders,
  ledger,
}: {
  state: AppState;
  offers: Offer[];
  orders: Order[];
  ledger: PartnerLedgerEntry[];
}) {
  const today = bangkokToday();
  const [preset, setPreset] = useState<'all' | '7d' | '30d' | 'custom'>('30d');
  const [startDate, setStartDate] = useState(() => addDaysIso(today, -29));
  const [endDate, setEndDate] = useState(() => today);
  const [hotelFilter, setHotelFilter] = useState('');

  const offersById = useMemo(() => new Map(offers.map(o => [o.id, o])), [offers]);
  const hotelMap = useMemo(() => new Map(state.hotels.map(h => [h.id, h])), [state.hotels]);

  const effectiveRange = useMemo(() => {
    if (preset === 'all') return { start: '0000-01-01', end: '9999-12-31' };
    if (preset === '7d') return { start: addDaysIso(today, -6), end: today };
    if (preset === '30d') return { start: addDaysIso(today, -29), end: today };
    return startDate <= endDate ? { start: startDate, end: endDate } : { start: endDate, end: startDate };
  }, [preset, today, startDate, endDate]);

  const activeOrders = useMemo(() => {
    return orders.filter(o => {
      if (!['paid', 'sent', 'received', 'disputed'].includes(o.status)) return false;
      if (hotelFilter && o.snapshot.hotelId !== hotelFilter) return false;
      const day = isoBangkokDate(o.paidAt || o.createdAt);
      return day >= effectiveRange.start && day <= effectiveRange.end;
    });
  }, [orders, hotelFilter, effectiveRange]);

  const metrics = useMemo(() => {
    let sales = 0;
    let cost = 0;
    let fee = 0;
    let pending = 0;
    let received = 0;
    for (const o of activeOrders) {
      sales += o.total;
      cost += orderCostTotal(o, offersById);
      fee += o.fee;
      if (o.status === 'received') received += o.net;
      else pending += o.net;
    }
    const netProfit = sales - cost - fee;
    return { sales, cost, fee, netProfit, pending, received };
  }, [activeOrders, offersById]);

  const filteredLedger = useMemo(() => {
    return ledger.filter(entry => {
      if (hotelFilter && entry.hotelId !== hotelFilter) return false;
      const day = isoBangkokDate(entry.createdAt);
      return day >= effectiveRange.start && day <= effectiveRange.end;
    });
  }, [ledger, hotelFilter, effectiveRange]);

  const chartDays = useMemo(() => {
    const start = preset === 'all'
      ? (activeOrders.length ? isoBangkokDate(activeOrders[activeOrders.length - 1].createdAt) : addDaysIso(today, -6))
      : effectiveRange.start;
    const end = preset === 'all' ? today : effectiveRange.end;
    const days: string[] = [];
    let cursor = start;
    let guard = 0;
    while (cursor <= end && guard < 45) {
      days.push(cursor);
      cursor = addDaysIso(cursor, 1);
      guard++;
    }
    if (!days.length) days.push(today);
    return days;
  }, [preset, effectiveRange, activeOrders, today]);

  const dailySeries = useMemo(() => {
    const byDay = new Map<string, number>();
    for (const d of chartDays) byDay.set(d, 0);
    for (const o of activeOrders) {
      const d = isoBangkokDate(o.paidAt || o.createdAt);
      if (byDay.has(d)) byDay.set(d, (byDay.get(d) || 0) + o.net);
    }
    return chartDays.map(d => ({ day: d, value: byDay.get(d) || 0 }));
  }, [chartDays, activeOrders]);

  const maxVal = Math.max(...dailySeries.map(d => d.value / 100), 100);
  const points = dailySeries.map((d, i) => ({
    x: 18 + (dailySeries.length === 1 ? 242 : (i / (dailySeries.length - 1)) * 484),
    y: 16 + 134 - ((d.value / 100) / maxVal) * 134,
    label: `${date(d.day)}: ${money(d.value)}`,
  }));
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = points.length
    ? `${line} L${points[points.length - 1].x.toFixed(1)},150 L${points[0].x.toFixed(1)},150 Z`
    : '';

  const hotelsInOrders = Array.from(new Set(orders.map(o => o.snapshot.hotelId).filter(Boolean)));

  return (
    <div className="partner-stack">
      <div className="partner-page-head">
        <div>
          <h1>รายได้</h1>
          <p>สรุปยอดขาย ต้นทุน ค่าธรรมเนียมระบบ และยอดรับสุทธิจากคำสั่งซื้อจริง</p>
        </div>
        <div className="partner-date-bar">
          <div className="partner-segmented" role="group" aria-label="ช่วงวันที่">
            {([['all', 'ทั้งหมด'], ['7d', '7 วัน'], ['30d', '30 วัน'], ['custom', 'กำหนดเอง']] as const).map(([key, label]) => (
              <button key={key} type="button" className={preset === key ? 'active' : ''} onClick={() => setPreset(key)}>
                {label}
              </button>
            ))}
          </div>
          {preset === 'custom' && (
            <div className="partner-custom-dates">
              <input aria-label="วันที่เริ่มต้น" type="date" value={startDate} onChange={e => setStartDate(e.target.value)} />
              <span>–</span>
              <input aria-label="วันที่สิ้นสุด" type="date" value={endDate} onChange={e => setEndDate(e.target.value)} />
            </div>
          )}
          <Field label="กรองตามโรงแรม" className="partner-inline-select">
            <select value={hotelFilter} onChange={e => setHotelFilter(e.target.value)}>
              <option value="">ทุกโรงแรม</option>
              {hotelsInOrders.map(id => (
                <option key={id} value={id}>{hotelMap.get(id)?.thai || hotelMap.get(id)?.name || id}</option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      <section className="partner-revenue-grid" aria-label="สรุปรายได้">
        <div className="partner-kpi-card static"><span className="partner-kpi-icon blue"><Icon name="bag" size={20} /></span><div><small>ยอดขายรวม</small><strong>{money(metrics.sales)}</strong></div></div>
        <div className="partner-kpi-card static"><span className="partner-kpi-icon gray"><Icon name="layers" size={20} /></span><div><small>ต้นทุนรวม</small><strong>{money(metrics.cost)}</strong></div></div>
        <div className="partner-kpi-card static"><span className="partner-kpi-icon amber"><Icon name="shield" size={20} /></span><div><small>ค่าธรรมเนียมระบบ ({state.settings.feeBps / 100}% ของกำไร)</small><strong>{money(metrics.fee)}</strong></div></div>
        <div className="partner-kpi-card static"><span className="partner-kpi-icon green"><Icon name="trophy" size={20} /></span><div><small>กำไรสุทธิ Agency</small><strong className="green-num">{money(metrics.netProfit)}</strong></div></div>
        <div className="partner-kpi-card static"><span className="partner-kpi-icon orange"><Icon name="clock" size={20} /></span><div><small>ยอดเงินรอรับ</small><strong>{money(metrics.pending)}</strong></div></div>
        <div className="partner-kpi-card static"><span className="partner-kpi-icon purple"><Icon name="wallet" size={20} /></span><div><small>ยอดเงินได้รับแล้ว</small><strong className="green-num">{money(metrics.received)}</strong></div></div>
      </section>

      <section className="partner-card">
        <div className="partner-card-head">
          <h2><Icon name="chart" size={18} /> กราฟรายได้สุทธิหลังค่าธรรมเนียม</h2>
        </div>
        <div className="partner-chart-wrap">
          <svg viewBox="0 0 520 170" className="partner-svg-chart">
            <defs>
              <linearGradient id="partnerRevFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ff6b00" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#ff6b00" stopOpacity="0.01" />
              </linearGradient>
            </defs>
            {area && <path d={area} fill="url(#partnerRevFill)" />}
            {line && <path d={line} fill="none" stroke="#ff6b00" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
            {points.map((pt, i) => (
              <circle key={i} cx={pt.x} cy={pt.y} r="3.5" fill="#ffffff" stroke="#ff6b00" strokeWidth="2">
                <title>{pt.label}</title>
              </circle>
            ))}
          </svg>
          <div className="partner-chart-axis">
            <span>{date(chartDays[0])}</span>
            <span>{date(chartDays[chartDays.length - 1])}</span>
          </div>
        </div>
      </section>

      <section className="partner-card partner-stack">
        <div className="partner-card-head">
          <h2><Icon name="wallet" size={18} /> ประวัติการรับเงินและรายการบัญชี ({filteredLedger.length || activeOrders.length})</h2>
        </div>
        {filteredLedger.length ? (
          <>
            <div className="seller-list-table">
              <table className="partner-table">
                <thead>
                  <tr><th>วันที่</th><th>คำสั่งซื้อ</th><th>โรงแรม / ห้อง</th><th>ประเภท</th><th>จำนวนเงิน</th></tr>
                </thead>
                <tbody>
                  {filteredLedger.map(entry => {
                    const hotel = hotelMap.get(entry.hotelId);
                    const kindText = { hold: 'พักยอดชำระ', fee: 'ค่าธรรมเนียมระบบ', payout: 'รับเงินสุทธิแล้ว', refund: 'คืนเงินผู้ซื้อ' }[entry.kind];
                    return (
                      <tr key={entry.id}>
                        <td>{date(entry.createdAt)}</td>
                        <td><Link className="text-link" href={`/orders/${entry.orderId}`}>{shortOrderRef(entry.orderId)}</Link></td>
                        <td><b>{hotel?.thai || hotel?.name || entry.hotelId}</b><small className="partner-sub-meta">{entry.room} · {entry.quantity} ใบ</small></td>
                        <td>
                          <span className={`badge ${entry.kind === 'payout' ? 'status-received' : entry.kind === 'refund' ? 'status-disputed' : entry.kind === 'fee' ? 'status-pending' : 'status-sent'}`}>
                            {kindText}
                          </span>
                        </td>
                        <td><b className={entry.kind === 'payout' ? 'green-num' : ''}>{money(entry.amount)}</b></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="partner-stack seller-list-cards">
              {filteredLedger.map(entry => (
                <article className="partner-card partner-stack" key={entry.id}>
                  <div className="row">
                    <Link className="text-link" href={`/orders/${entry.orderId}`}>{shortOrderRef(entry.orderId)}</Link>
                    <b>{money(entry.amount)}</b>
                  </div>
                  <small className="muted">{hotelMap.get(entry.hotelId)?.name || entry.hotelId} · {entry.room} · {date(entry.createdAt)}</small>
                </article>
              ))}
            </div>
          </>
        ) : activeOrders.length ? (
          <div className="seller-list-table">
            <table className="partner-table">
              <thead><tr><th>วันที่</th><th>คำสั่งซื้อ</th><th>โรงแรม</th><th>ยอดขาย</th><th>ค่าธรรมเนียม</th><th>ยอดรับสุทธิ</th><th>สถานะ</th></tr></thead>
              <tbody>
                {activeOrders.map(o => (
                  <tr key={o.id}>
                    <td>{date(o.paidAt || o.createdAt)}</td>
                    <td><Link className="text-link" href={`/orders/${o.id}`}>{shortOrderRef(o.id)}</Link></td>
                    <td>{hotelMap.get(o.snapshot.hotelId)?.name || o.snapshot.hotelId}</td>
                    <td>{money(o.total)}</td>
                    <td>{money(o.fee)}</td>
                    <td><b>{money(o.net)}</b></td>
                    <td><Badge status={o.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">ยังไม่มีรายการรับเงินในช่วงเวลาที่เลือก</p>
        )}
      </section>
    </div>
  );
}
