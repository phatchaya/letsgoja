'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Badge, Icon, money, type AppState, type Mutate, type Order } from './ui';
import { AdminVoucherDispatch, DeliveryForm } from './transactions';
import { bangkokToday, formatTimeBangkok, isoBangkokDate, shortOrderRef, type PartnerUnit } from './partner-helpers';

type OrderFilter = 'all' | 'today' | 'reserved' | 'payment_review' | 'paid' | 'sent' | 'received' | 'cancelled';

export function PartnerOrders({
  state,
  orders,
  units,
  mutate,
  initialFilter = 'all',
}: {
  state: AppState;
  orders: Order[];
  units: PartnerUnit[];
  mutate: Mutate;
  initialFilter?: string;
}) {
  const today = bangkokToday();
  const [filter, setFilter] = useState<OrderFilter>(
    (['all', 'today', 'reserved', 'payment_review', 'paid', 'sent', 'received', 'cancelled'].includes(initialFilter)
      ? initialFilter
      : 'all') as OrderFilter,
  );
  const [query, setQuery] = useState('');
  const [openDispatchId, setOpenDispatchId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const hotelMap = useMemo(() => new Map(state.hotels.map(h => [h.id, h])), [state.hotels]);
  const unitsByOrder = useMemo(() => {
    const map = new Map<string, PartnerUnit[]>();
    for (const u of units) {
      if (!u.orderId) continue;
      const list = map.get(u.orderId) ?? [];
      list.push(u);
      map.set(u.orderId, list);
    }
    return map;
  }, [units]);

  const counts = useMemo(() => ({
    reserved: orders.filter(o => o.status === 'reserved').length,
    payment_review: orders.filter(o => o.status === 'payment_review').length,
    paid: orders.filter(o => o.status === 'paid').length,
    sent: orders.filter(o => o.status === 'sent').length,
    received: orders.filter(o => o.status === 'received').length,
    cancelled: orders.filter(o => ['cancelled', 'expired', 'refunded'].includes(o.status)).length,
  }), [orders]);

  const urgentOrders = useMemo(() => orders.filter(o => o.status === 'paid'), [orders]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return orders.filter(o => {
      if (filter === 'today' && isoBangkokDate(o.createdAt) !== today) return false;
      if (filter === 'cancelled' && !['cancelled', 'expired', 'refunded'].includes(o.status)) return false;
      if (!['all', 'today', 'cancelled'].includes(filter) && o.status !== filter) return false;
      if (!needle) return true;
      const hotel = hotelMap.get(o.snapshot.hotelId);
      return [o.id, shortOrderRef(o.id), o.buyerName, hotel?.name, hotel?.thai, o.snapshot.room]
        .join(' ')
        .toLocaleLowerCase()
        .includes(needle);
    });
  }, [orders, filter, query, today, hotelMap]);

  function copyId(orderId: string) {
    void navigator.clipboard?.writeText(orderId);
    setCopiedId(orderId);
    setTimeout(() => setCopiedId(c => (c === orderId ? null : c)), 2000);
  }

  return (
    <div className="partner-stack">
      <div className="partner-page-head">
        <div>
          <h1>คำสั่งซื้อ</h1>
          <p>ติดตามออเดอร์ ส่งวอยเชอร์ และปิดงานได้ในหน้าเดียว</p>
        </div>
      </div>

      <div className="partner-orders-layout">
        <div className="partner-stack">
          <section className="partner-order-status-grid" aria-label="สถานะคำสั่งซื้อ">
            {([
              ['reserved', 'รอชำระ', 'wallet', 'blue'],
              ['payment_review', 'รอตรวจสอบ', 'calendar', 'amber'],
              ['paid', 'รอจัดส่ง', 'send', 'orange'],
              ['sent', 'ส่งแล้ว', 'ticket', 'purple'],
              ['received', 'สำเร็จ', 'check', 'green'],
              ['cancelled', 'ยกเลิก', 'close', 'gray'],
            ] as const).map(([key, label, icon, tone]) => (
              <button
                key={key}
                type="button"
                className={`partner-mini-stat ${filter === key ? 'selected' : ''}`}
                onClick={() => setFilter(cur => (cur === key ? 'all' : key))}
              >
                <span className={`partner-kpi-icon ${tone}`}><Icon name={icon} size={18} /></span>
                <div>
                  <small>{label}</small>
                  <strong>{counts[key]} รายการ</strong>
                </div>
              </button>
            ))}
          </section>

          {urgentOrders.length > 0 && (
            <section className="partner-urgent-card">
              <div className="partner-section-title">
                <Icon name="bolt" size={18} />
                <h2>งานด่วนวันนี้ ({urgentOrders.length} รายการรอส่ง)</h2>
              </div>
              <div className="partner-stack">
                {urgentOrders.slice(0, 2).map(o => {
                  const hotel = hotelMap.get(o.snapshot.hotelId);
                  return (
                    <div key={o.id} className="partner-urgent-row">
                      {hotel?.img && <img src={hotel.img} alt="" />}
                      <div className="partner-urgent-info">
                        <div><b>{shortOrderRef(o.id)}</b> <Badge status={o.status} /></div>
                        <p>{hotel?.thai || hotel?.name} — {o.snapshot.room}</p>
                        <small>{o.buyerName ? `ผู้ซื้อ: ${o.buyerName} · ` : ''}จำนวน: {o.quantity} ใบ · #{o.id}</small>
                      </div>
                      <button
                        type="button"
                        className="partner-btn-primary"
                        onClick={() => {
                          setFilter('paid');
                          setOpenDispatchId(cur => (cur === o.id ? null : o.id));
                        }}
                      >
                        <Icon name="send" size={16} />
                        {o.snapshot.type === 'paper' ? 'จัดส่งพัสดุ' : 'ส่ง E-Voucher'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <div className="partner-toolbar">
            <label className="partner-search">
              <Icon name="search" size={18} />
              <input
                aria-label="ค้นหาเลขคำสั่งซื้อ ชื่อลูกค้า หรือโรงแรม"
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="ค้นหาเลขคำสั่งซื้อ, ชื่อลูกค้า, โรงแรม หรือห้องพัก"
              />
            </label>
            <div className="partner-filter-pills" role="group" aria-label="ตัวกรองคำสั่งซื้อ">
              {([
                ['all', 'ทั้งหมด'],
                ['today', 'วันนี้'],
                ['paid', 'รอส่ง'],
                ['received', 'สำเร็จแล้ว'],
              ] as const).map(([key, label]) => (
                <button key={key} type="button" className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filtered.length ? (
            <div className="partner-stack">
              {filtered.map(o => {
                const hotel = hotelMap.get(o.snapshot.hotelId);
                const orderUnits = unitsByOrder.get(o.id) ?? [];
                const isDispatchOpen = openDispatchId === o.id;
                const payDone = Boolean(o.paidAt);
                return (
                  <article key={o.id} className={`partner-order-row ${o.status === 'paid' ? 'highlight' : ''}`}>
                    <div className="partner-order-main">
                      {hotel?.img && <img src={hotel.img} alt="" loading="lazy" />}
                      <div className="partner-order-idblock">
                        <div className="partner-order-ref">
                          <b title={o.id}>{shortOrderRef(o.id)}</b>
                          <button type="button" className="partner-copy-btn" aria-label={`คัดลอกรหัส ${o.id}`} onClick={() => copyId(o.id)}>
                            <Icon name="copy" size={14} />
                          </button>
                          {copiedId === o.id && <small className="success-text">คัดลอกแล้ว</small>}
                        </div>
                        <small className="partner-full-id">#{o.id}</small>
                        {o.buyerName && <small className="partner-buyer-name"><Icon name="user" size={13} /> {o.buyerName}</small>}
                        <p className="partner-order-hotel">{hotel?.thai || hotel?.name || o.snapshot.hotelId}</p>
                        <small className="muted">{o.snapshot.room}</small>
                      </div>
                    </div>

                    <div className="partner-order-cols">
                      <div><small>จำนวน</small><b>{o.quantity} ใบ</b></div>
                      <div><small>ยอดรวม</small><b>{money(o.total)}</b></div>
                      <div>
                        <small>สถานะชำระเงิน</small>
                        <span className={`partner-pay-pill ${payDone ? 'paid' : o.status === 'payment_review' ? 'review' : ''}`}>
                          {payDone ? 'ชำระแล้ว' : o.status === 'payment_review' ? 'รอแอดมินตรวจ' : 'ยังไม่ชำระ'}
                        </span>
                      </div>
                      <div>
                        <small>สถานะการส่ง</small>
                        <Badge status={o.status} />
                        <small className="partner-sub-meta">{formatTimeBangkok(o.delivery?.sentAt || o.receivedAt || o.createdAt)}</small>
                      </div>
                    </div>

                    <div className="partner-order-actions">
                      {o.status === 'paid' && (
                        <button type="button" className="partner-btn-primary" onClick={() => setOpenDispatchId(isDispatchOpen ? null : o.id)}>
                          <Icon name="send" size={15} /> {o.snapshot.type === 'paper' ? 'จัดส่งพัสดุ' : 'ส่ง E-Voucher'}
                        </button>
                      )}
                      <Link className="partner-btn-outline" href={`/orders/${o.id}`}>
                        <Icon name="eye" size={15} /> ดูรายละเอียด
                      </Link>
                    </div>

                    {orderUnits.length > 0 && (
                      <div className="partner-order-serials">
                        <small>เลขที่ส่งมอบ:</small>
                        {orderUnits.map(u => <code key={u.id}>{u.number || u.id}</code>)}
                      </div>
                    )}

                    {isDispatchOpen && o.status === 'paid' && (
                      <div className="partner-order-dispatch">
                        {o.allocationMode === 'manual' ? (
                          <AdminVoucherDispatch order={o} csrf={state.csrf} />
                        ) : (
                          <DeliveryForm order={o} mutate={mutate} />
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="partner-card"><p className="muted">ไม่พบคำสั่งซื้อที่ตรงกับเงื่อนไข</p></div>
          )}
        </div>

        <aside className="partner-card partner-workflow-guide" aria-label="ขั้นตอนการทำงาน">
          <h2><Icon name="layers" size={18} /> ขั้นตอนการทำงาน</h2>
          <ol className="partner-step-list">
            <li>
              <span className="partner-kpi-icon blue">1</span>
              <div><b>ตรวจยอดชำระ</b><small>แอดมินตรวจสอบยอดเงินโอนให้เรียบร้อยก่อนส่ง</small></div>
            </li>
            <li>
              <span className="partner-kpi-icon orange">2</span>
              <div><b>เลือกเลขวอยเชอร์</b><small>เลือก Voucher No. ตามจำนวนที่ลูกค้าซื้อ</small></div>
            </li>
            <li>
              <span className="partner-kpi-icon purple">3</span>
              <div><b>ส่งวอยเชอร์</b><small>ส่ง E-Voucher หรือบันทึก Tracking พัสดุ</small></div>
            </li>
            <li>
              <span className="partner-kpi-icon green">4</span>
              <div><b>รอลูกค้ายืนยันรับ</b><small>เมื่อลูกค้ายืนยันรับ ระบบจะปล่อยยอดรายได้สุทธิ</small></div>
            </li>
          </ol>
        </aside>
      </div>
    </div>
  );
}
