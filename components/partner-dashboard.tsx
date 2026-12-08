'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { date, Icon, money, type AppState, type Offer, type Order } from './ui';
import { addDaysIso, bangkokToday, daysUntil, isoBangkokDate, isExpiringSoon, type PartnerSection } from './partner-helpers';

type DateRangePreset = 'today' | '7d' | '30d' | 'custom';

function buildChartPoints(values: number[], width: number, height: number, padX: number, padY: number) {
  const max = Math.max(...values, 100);
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;
  const pts = values.map((v, i) => ({
    x: padX + (values.length === 1 ? usableW / 2 : (i / (values.length - 1)) * usableW),
    y: padY + usableH - (v / max) * usableH,
    v,
  }));
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = pts.length
    ? `${line} L${pts[pts.length - 1].x.toFixed(1)},${(height - padY).toFixed(1)} L${pts[0].x.toFixed(1)},${(height - padY).toFixed(1)} Z`
    : '';
  return { pts, line, area, max };
}

export function PartnerDashboard({
  state,
  offers,
  orders,
  onNavigate,
  onCreateOffer,
  onOpenStockDrawer,
}: {
  state: AppState;
  offers: Offer[];
  orders: Order[];
  onNavigate: (section: PartnerSection, filter?: string) => void;
  onCreateOffer: () => void;
  onOpenStockDrawer: (offer?: Offer) => void;
}) {
  const today = bangkokToday();
  const [preset, setPreset] = useState<DateRangePreset>('7d');
  const [customStart, setCustomStart] = useState(() => addDaysIso(today, -6));
  const [customEnd, setCustomEnd] = useState(() => today);

  const range = useMemo(() => {
    if (preset === 'today') return { start: today, end: today, label: 'วันนี้' };
    if (preset === '7d') return { start: addDaysIso(today, -6), end: today, label: '7 วันล่าสุด' };
    if (preset === '30d') return { start: addDaysIso(today, -29), end: today, label: '30 วันล่าสุด' };
    const start = customStart <= customEnd ? customStart : customEnd;
    const end = customStart <= customEnd ? customEnd : customStart;
    return { start, end, label: `${date(start)} – ${date(end)}` };
  }, [preset, today, customStart, customEnd]);

  const paidOrders = useMemo(
    () => orders.filter(o => ['paid', 'sent', 'received', 'disputed'].includes(o.status)),
    [orders],
  );
  const pendingOrders = useMemo(() => orders.filter(o => o.status === 'paid'), [orders]);
  const activeOffers = useMemo(
    () => offers.filter(o => o.status === 'approved' && (!o.expires || o.expires >= today)),
    [offers, today],
  );
  const totalAvailableStock = useMemo(
    () => activeOffers.reduce((sum, o) => sum + (o.available || 0), 0),
    [activeOffers],
  );
  const receivedTotal = useMemo(
    () => orders.filter(o => o.status === 'received').reduce((sum, o) => sum + o.net, 0),
    [orders],
  );

  const expiringOffers = useMemo(
    () => offers.filter(o => isExpiringSoon(o, today, 14)).sort((a, b) => a.expires.localeCompare(b.expires)),
    [offers, today],
  );
  const lowStockOffers = useMemo(
    () => activeOffers.filter(o => o.available > 0 && o.available <= 5).sort((a, b) => a.available - b.available),
    [activeOffers],
  );

  const chartDays = useMemo(() => {
    const days: string[] = [];
    let cursor = range.start;
    let guard = 0;
    while (cursor <= range.end && guard < 45) {
      days.push(cursor);
      cursor = addDaysIso(cursor, 1);
      guard++;
    }
    return days;
  }, [range]);

  const salesByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of chartDays) map.set(d, 0);
    for (const o of paidOrders) {
      const day = isoBangkokDate(o.paidAt || o.createdAt);
      if (map.has(day)) map.set(day, (map.get(day) || 0) + o.total);
    }
    return chartDays.map(d => ({ day: d, amount: map.get(d) || 0 }));
  }, [paidOrders, chartDays]);

  const rangeSales = useMemo(
    () => salesByDay.reduce((sum, d) => sum + d.amount, 0),
    [salesByDay],
  );

  const prevGrowth = useMemo(() => {
    const span = Math.max(1, chartDays.length);
    const prevEnd = addDaysIso(range.start, -1);
    const prevStart = addDaysIso(prevEnd, -(span - 1));
    const prevTotal = paidOrders
      .filter(o => {
        const d = isoBangkokDate(o.paidAt || o.createdAt);
        return d >= prevStart && d <= prevEnd;
      })
      .reduce((sum, o) => sum + o.total, 0);
    if (prevTotal === 0) return rangeSales > 0 ? 100 : 0;
    return Math.round(((rangeSales - prevTotal) / prevTotal) * 1000) / 10;
  }, [paidOrders, range.start, chartDays.length, rangeSales]);

  const hotelsById = useMemo(() => new Map(state.hotels.map(h => [h.id, h])), [state.hotels]);
  const topRooms = useMemo(() => {
    const grouped = new Map<string, { hotelId: string; room: string; sold: number; revenue: number }>();
    for (const o of paidOrders) {
      const key = `${o.snapshot.hotelId}::${o.snapshot.room}`;
      const cur = grouped.get(key) ?? { hotelId: o.snapshot.hotelId, room: o.snapshot.room, sold: 0, revenue: 0 };
      cur.sold += o.quantity;
      cur.revenue += o.total;
      grouped.set(key, cur);
    }
    return [...grouped.values()].sort((a, b) => b.sold - a.sold || b.revenue - a.revenue).slice(0, 4);
  }, [paidOrders]);

  const chart = useMemo(() => buildChartPoints(salesByDay.map(d => d.amount / 100), 520, 170, 18, 16), [salesByDay]);

  const urgentStockAlerts = useMemo(() => {
    const combined = new Map<string, Offer>();
    for (const o of [...lowStockOffers, ...expiringOffers]) combined.set(o.id, o);
    return [...combined.values()].slice(0, 5);
  }, [lowStockOffers, expiringOffers]);

  return (
    <div className="partner-stack">
      <div className="partner-page-head">
        <div>
          <h1>แดชบอร์ดพาร์ตเนอร์</h1>
          <p>ภาพรวมร้านและงานเร่งด่วนของคุณวันนี้</p>
        </div>
        <div className="partner-date-bar">
          <div className="partner-segmented" role="group" aria-label="ช่วงวันที่">
            {([['today', 'วันนี้'], ['7d', '7 วันล่าสุด'], ['30d', '30 วันล่าสุด'], ['custom', 'กำหนดเอง']] as const).map(([key, label]) => (
              <button key={key} type="button" className={preset === key ? 'active' : ''} onClick={() => setPreset(key)}>
                {label}
              </button>
            ))}
          </div>
          {preset === 'custom' && (
            <div className="partner-custom-dates">
              <input aria-label="วันที่เริ่มต้น" type="date" value={customStart} onChange={e => setCustomStart(e.target.value)} />
              <span>–</span>
              <input aria-label="วันที่สิ้นสุด" type="date" value={customEnd} onChange={e => setCustomEnd(e.target.value)} />
            </div>
          )}
        </div>
      </div>

      <section className="partner-kpi-grid" aria-label="ตัวชี้วัดหลัก">
        <button type="button" className="partner-kpi-card" onClick={() => onNavigate('orders', 'paid')}>
          <span className="partner-kpi-icon blue"><Icon name="bag" size={22} /></span>
          <div>
            <small>คำสั่งซื้อรอจัดส่ง</small>
            <strong>{pendingOrders.length} รายการ</strong>
          </div>
          <Icon name="right" size={16} />
        </button>
        <button type="button" className="partner-kpi-card" onClick={() => onNavigate('vouchers', 'active')}>
          <span className="partner-kpi-icon orange"><Icon name="ticket" size={22} /></span>
          <div>
            <small>วอยเชอร์ที่ขายอยู่</small>
            <strong>{activeOffers.length} รายการ</strong>
          </div>
          <Icon name="right" size={16} />
        </button>
        <button type="button" className="partner-kpi-card" onClick={() => onNavigate('stock')}>
          <span className="partner-kpi-icon purple"><Icon name="layers" size={22} /></span>
          <div>
            <small>สต็อกพร้อมขาย</small>
            <strong>{totalAvailableStock} ใบ</strong>
          </div>
          <Icon name="right" size={16} />
        </button>
        <button type="button" className="partner-kpi-card" onClick={() => onNavigate('revenue')}>
          <span className="partner-kpi-icon green"><Icon name="wallet" size={22} /></span>
          <div>
            <small>รายได้รับแล้ว</small>
            <strong className="green-num">{money(receivedTotal)}</strong>
          </div>
          <Icon name="right" size={16} />
        </button>
      </section>

      <section className="partner-block">
        <div className="partner-section-title">
          <Icon name="calendar" size={18} />
          <h2>งานที่ต้องทำวันนี้</h2>
        </div>
        <div className="partner-todo-grid">
          <div className="partner-todo-card">
            <span className="partner-kpi-icon blue"><Icon name="send" size={20} /></span>
            <div className="partner-todo-body">
              <b>ส่งวอยเชอร์ให้ลูกค้า</b>
              <p>
                {pendingOrders.length
                  ? <>มีคำสั่งซื้อที่รอจัดส่ง {pendingOrders.length} รายการ {pendingOrders.slice(0, 2).map(o => <span key={o.id}>#{o.id}</span>)}</>
                  : 'ไม่มีคำสั่งซื้อค้างส่ง'}
              </p>
            </div>
            <button type="button" className="partner-pill-btn orange" onClick={() => onNavigate('orders', 'paid')}>
              ดำเนินการเลย <Icon name="right" size={14} />
            </button>
          </div>
          <div className="partner-todo-card">
            <span className="partner-kpi-icon amber"><Icon name="clock" size={20} /></span>
            <div className="partner-todo-body">
              <b>ตรวจรายการใกล้หมดอายุ</b>
              <p>{expiringOffers.length ? `มีวอยเชอร์ ${expiringOffers.length} รายการหมดอายุภายใน 14 วัน` : 'ยังไม่มีรายการใกล้หมดอายุ'}</p>
            </div>
            <button type="button" className="partner-pill-btn" onClick={() => onNavigate('vouchers', 'expiring')}>
              ตรวจสอบ <Icon name="right" size={14} />
            </button>
          </div>
          <div className="partner-todo-card">
            <span className="partner-kpi-icon purple"><Icon name="layers" size={20} /></span>
            <div className="partner-todo-body">
              <b>เติมสต็อกสินค้ายอดนิยม</b>
              <p>
                {lowStockOffers[0]
                  ? `${hotelsById.get(lowStockOffers[0].hotelId)?.name || ''} ${lowStockOffers[0].room} เหลือ ${lowStockOffers[0].available} ใบ`
                  : 'สต็อกทุกรายการยังเพียงพอ'}
              </p>
            </div>
            <button
              type="button"
              className="partner-pill-btn"
              onClick={() => onOpenStockDrawer(lowStockOffers[0] || activeOffers[0])}
            >
              เติมสต็อก <Icon name="right" size={14} />
            </button>
          </div>
        </div>
      </section>

      <section className="partner-block">
        <div className="partner-section-title">
          <Icon name="bolt" size={18} />
          <h2>ทางลัด</h2>
        </div>
        <div className="partner-shortcut-row">
          <button type="button" className="partner-btn-primary" onClick={onCreateOffer}>
            <Icon name="plus" size={18} /> ลงขายวอยเชอร์ใหม่
          </button>
          <button type="button" className="partner-btn-outline" onClick={() => onOpenStockDrawer(activeOffers[0])}>
            <Icon name="plus" size={18} /> เพิ่มสต็อก
          </button>
          <button type="button" className="partner-btn-outline" onClick={() => onNavigate('orders')}>
            <Icon name="bag" size={18} /> ดูคำสั่งซื้อ
          </button>
          <button type="button" className="partner-btn-outline" onClick={() => onNavigate('vouchers', 'paused')}>
            <Icon name="pause" size={18} /> ดูรายการหยุดขาย
          </button>
        </div>
      </section>

      <div className="partner-two-col">
        <section className="partner-card">
          <div className="partner-card-head">
            <h2><Icon name="chart" size={18} /> ยอดขาย ({range.label})</h2>
          </div>
          <div className="partner-sales-figure">
            <strong>{money(rangeSales)}</strong>
            <span className={`partner-delta ${prevGrowth >= 0 ? 'up' : 'down'}`}>
              {prevGrowth >= 0 ? `+${prevGrowth}%` : `${prevGrowth}%`} เทียบกับช่วงก่อนหน้า
            </span>
          </div>
          <div className="partner-chart-wrap" aria-label="กราฟยอดขาย">
            <svg viewBox="0 0 520 170" className="partner-svg-chart">
              <defs>
                <linearGradient id="partnerSalesFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1b4d89" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#1b4d89" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              {[0.25, 0.5, 0.75, 1].map(step => (
                <line key={step} x1="18" x2="502" y1={16 + (1 - step) * 138} y2={16 + (1 - step) * 138} stroke="#e7ecf4" strokeDasharray="3 3" />
              ))}
              {chart.area && <path d={chart.area} fill="url(#partnerSalesFill)" />}
              {chart.line && <path d={chart.line} fill="none" stroke="#112c84" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
              {chart.pts.map((pt, i) => (
                <circle key={i} cx={pt.x} cy={pt.y} r="3.5" fill="#ffffff" stroke="#112c84" strokeWidth="2">
                  <title>{`${date(salesByDay[i]?.day)}: ${money(salesByDay[i]?.amount || 0)}`}</title>
                </circle>
              ))}
            </svg>
            <div className="partner-chart-axis">
              <span>{date(range.start)}</span>
              {chartDays.length > 2 && <span>{date(chartDays[Math.floor(chartDays.length / 2)])}</span>}
              <span>{date(range.end)}</span>
            </div>
          </div>
        </section>

        <section className="partner-card">
          <div className="partner-card-head">
            <h2><Icon name="trophy" size={18} /> โรงแรมและห้องพักขายดี</h2>
            <button type="button" className="partner-link-btn" onClick={() => onNavigate('vouchers')}>ดูทั้งหมด <Icon name="right" size={14} /></button>
          </div>
          {topRooms.length ? (
            <div className="partner-list">
              {topRooms.map(item => {
                const hotel = hotelsById.get(item.hotelId);
                return (
                  <button key={`${item.hotelId}-${item.room}`} type="button" className="partner-list-item" onClick={() => onNavigate('vouchers')}>
                    {hotel?.img && <img src={hotel.img} alt="" />}
                    <div className="partner-list-main">
                      <b>{hotel?.thai || hotel?.name || item.hotelId}</b>
                      <small>{item.room}</small>
                    </div>
                    <div className="partner-list-right">
                      <small>ขายแล้ว</small>
                      <strong>{item.sold} ใบ</strong>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="muted">ยังไม่มีข้อมูลการขาย</p>
          )}
        </section>
      </div>

      <div className="partner-two-col">
        <section className="partner-card">
          <div className="partner-card-head">
            <h2><Icon name="bell" size={18} /> การแจ้งเตือน</h2>
            <button type="button" className="partner-link-btn" onClick={() => onNavigate('orders')}>ดูคำสั่งซื้อ <Icon name="right" size={14} /></button>
          </div>
          {state.notifications?.length ? (
            <div className="partner-list">
              {state.notifications.slice(0, 4).map(n => (
                n.orderId ? (
                  <Link key={n.id} href={`/orders/${n.orderId}`} className="partner-notice-row">
                    <span className="partner-notice-dot orange"><Icon name="bell" size={16} /></span>
                    <div>
                      <b>{n.message || n.title || `อัปเดตออเดอร์ ${n.orderId}`}</b>
                      <small>{date(n.createdAt)}</small>
                    </div>
                    <Icon name="right" size={14} />
                  </Link>
                ) : (
                  <button key={n.id} type="button" className="partner-notice-row" onClick={() => onNavigate('vouchers')}>
                    <span className="partner-notice-dot green"><Icon name="check" size={16} /></span>
                    <div>
                      <b>{n.message || n.title}</b>
                      <small>{date(n.createdAt)}</small>
                    </div>
                    <Icon name="right" size={14} />
                  </button>
                )
              ))}
            </div>
          ) : (
            <p className="muted">ยังไม่มีการแจ้งเตือนใหม่</p>
          )}
        </section>

        <section className="partner-card">
          <div className="partner-card-head">
            <h2><Icon name="alert" size={18} /> สต็อกใกล้หมดและใกล้หมดอายุ</h2>
            <button type="button" className="partner-link-btn" onClick={() => onNavigate('stock')}>ดูทั้งหมด <Icon name="right" size={14} /></button>
          </div>
          {urgentStockAlerts.length ? (
            <div className="partner-list">
              {urgentStockAlerts.map(o => {
                const hotel = hotelsById.get(o.hotelId);
                const left = daysUntil(o.expires, today);
                return (
                  <button key={o.id} type="button" className="partner-list-item" onClick={() => onNavigate('stock', o.id)}>
                    {hotel?.img && <img src={hotel.img} alt="" />}
                    <div className="partner-list-main">
                      <b>{hotel?.thai || hotel?.name}</b>
                      <small>{o.room}</small>
                    </div>
                    <span className="partner-stock-chip warn">{o.available} ใบ</span>
                    <div className="partner-list-right">
                      <b>{date(o.expires)}</b>
                      <small className={left <= 14 ? 'danger-text' : ''}>{left >= 0 ? `(อีก ${left} วัน)` : 'หมดอายุ'}</small>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="muted">สต็อกและวันหมดอายุทุกรายการอยู่ในเกณฑ์ปกติ</p>
          )}
        </section>
      </div>
    </div>
  );
}
