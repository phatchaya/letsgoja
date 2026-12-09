'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge, date, Icon, money, statusText, typeText, type Hotel, type Mutate, type Offer } from './ui';
import { bangkokToday, daysUntil, isExpiringSoon, offerDisplayStatus } from './partner-helpers';

type VoucherFilter = 'all' | 'active' | 'paused' | 'archived' | 'expiring' | 'pending';

export function PartnerVouchers({
  offers,
  hotels,
  mutate,
  canChangePrice,
  initialFilter = 'all',
  onCreateOffer,
  onAddStock,
  onEditOffer,
  onCopyOffer,
}: {
  offers: Offer[];
  hotels: Hotel[];
  mutate: Mutate;
  canChangePrice?: boolean;
  initialFilter?: string;
  onCreateOffer: () => void;
  onAddStock: (offer?: Offer) => void;
  onEditOffer: (offer: Offer) => void;
  onCopyOffer: (offer: Offer) => void;
}) {
  const today = bangkokToday();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<VoucherFilter>(
    (['all', 'active', 'paused', 'archived', 'expiring', 'pending'].includes(initialFilter)
      ? initialFilter
      : 'all') as VoucherFilter,
  );
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);

  const hotelMap = new Map(hotels.map(h => [h.id, h]));

  const digitalAvail = offers
    .filter(o => o.status === 'approved' && o.type !== 'paper')
    .reduce((sum, o) => sum + (o.available || 0), 0);
  const paperAvail = offers
    .filter(o => o.status === 'approved' && o.type === 'paper')
    .reduce((sum, o) => sum + (o.available || 0), 0);

  const counts = {
    active: offers.filter(o => ['active', 'sold-out'].includes(offerDisplayStatus(o, today))).length,
    paused: offers.filter(o => ['paused', 'ready'].includes(offerDisplayStatus(o, today))).length,
    archived: offers.filter(o => o.status === 'archived').length,
    expiring: offers.filter(o => isExpiringSoon(o, today, 14)).length,
  };

  const filtered = offers.filter(offer => {
    const dStatus = offerDisplayStatus(offer, today);
    if (filter === 'active' && !['active', 'sold-out'].includes(dStatus)) return false;
    if (filter === 'paused' && !['paused', 'ready'].includes(dStatus)) return false;
    if (filter === 'archived' && offer.status !== 'archived') return false;
    if (filter === 'expiring' && !isExpiringSoon(offer, today, 14)) return false;
    if (filter === 'pending' && !['draft', 'pending', 'changes', 'rejected'].includes(offer.status)) return false;
    const hotel = hotelMap.get(offer.hotelId);
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return true;
    return [hotel?.name, hotel?.thai, hotel?.city, offer.room, offer.id].join(' ').toLocaleLowerCase().includes(needle);
  }).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));

  const pages = Math.max(1, Math.ceil(filtered.length / 10));
  const current = Math.min(page, pages);
  const shown = filtered.slice((current - 1) * 10, current * 10);

  async function runAction(name: 'pause' | 'resume' | 'archive' | 'unarchive' | 'price', offer: Offer) {
    if (busy) return;
    if (name === 'price') {
      const value = window.prompt('ราคาขายต่อใบ (บาท)', String(offer.price / 100));
      if (value === null || !/^\d+(\.\d{1,2})?$/.test(value.trim())) return;
      setBusy(true);
      try { await mutate('offer.price', { offerId: offer.id, price: Math.round(Number(value) * 100) }); }
      finally { setBusy(false); }
      return;
    }
    if (name === 'pause' && !window.confirm('หยุดขายวอยเชอร์รายการนี้ชั่วคราว? ลูกค้าจะไม่เห็นในหน้าร้าน')) return;
    if (name === 'archive' && !window.confirm('เก็บรายการเข้าคลังและปิดการขาย?')) return;
    setBusy(true);
    try { await mutate(`offer.${name}`, { offerId: offer.id }); }
    finally { setBusy(false); }
  }

  function renderActions(offer: Offer) {
    const dStatus = offerDisplayStatus(offer, today);
    return (
      <div className="partner-row-actions">
        {!['draft', 'archived', 'suspended'].includes(offer.status) && (
          <button type="button" className="partner-act-primary" disabled={busy} onClick={() => onAddStock(offer)}>
            <Icon name="plus" size={14} /> เพิ่มสต็อก
          </button>
        )}
        {!['archived', 'suspended'].includes(offer.status) && (
          <button type="button" className="partner-act-btn" disabled={busy} onClick={() => onEditOffer(offer)}>
            {offer.status === 'draft' ? 'แก้ไขและส่งตรวจ' : 'แก้ไข'}
          </button>
        )}
        <button type="button" className="partner-act-btn" disabled={busy} onClick={() => onCopyOffer(offer)}>
          <Icon name="copy" size={14} /> คัดลอกล็อต
        </button>
        {canChangePrice && ['approved', 'paused', 'ready'].includes(offer.status) && (
          <button type="button" className="partner-act-btn" disabled={busy} onClick={() => runAction('price', offer)}>
            เปลี่ยนราคา
          </button>
        )}
        {offer.status === 'approved' && (
          <button type="button" className="partner-act-ghost" disabled={busy} onClick={() => runAction('pause', offer)}>
            <Icon name="pause" size={14} /> หยุดขาย
          </button>
        )}
        {['paused', 'ready'].includes(offer.status) && (
          <button type="button" className="partner-act-ghost" disabled={busy} onClick={() => runAction('resume', offer)}>
            <Icon name="play" size={14} /> เปิดขายอีกครั้ง
          </button>
        )}
        {['draft', 'paused', 'ready', 'changes', 'rejected', 'approved'].includes(offer.status) && (
          <button type="button" className="partner-act-ghost" disabled={busy} onClick={() => runAction('archive', offer)}>
            <Icon name="archive" size={14} /> เก็บเข้าคลัง
          </button>
        )}
        {offer.status === 'archived' && (
          <button type="button" className="partner-act-ghost" disabled={busy} onClick={() => runAction('unarchive', offer)}>
            <Icon name="play" size={14} /> นำออกจากคลัง
          </button>
        )}
        {['active', 'sold-out'].includes(dStatus) && (
          <Link className="partner-act-ghost" href={`/offers/${offer.id}`}>
            <Icon name="eye" size={14} /> ดูหน้าร้าน
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="partner-stack">
      <div className="partner-page-head">
        <div>
          <h1>วอยเชอร์ที่ลงขาย</h1>
          <p>จัดการสินค้า สต็อก และสถานะการขายได้ในหน้าเดียว</p>
          <div className="stock-type-pills" aria-label="สรุปสต็อกแยกตามประเภท">
            <span className="stock-type-pill">พร้อมขายรวม <b>{digitalAvail + paperAvail}</b> ใบ</span>
            <span className="stock-type-pill digital">E-Voucher เหลือ <b>{digitalAvail}</b> ใบ</span>
            <span className="stock-type-pill paper">ฉบับกระดาษ เหลือ <b>{paperAvail}</b> ใบ</span>
          </div>
        </div>
        <div className="partner-head-actions">
          <button type="button" className="partner-btn-primary" onClick={onCreateOffer}>
            <Icon name="plus" size={18} /> ลงขายวอยเชอร์ใหม่
          </button>
          <button type="button" className="partner-btn-outline" onClick={() => onAddStock(offers.find(o => !['archived', 'suspended'].includes(o.status)))}>
            <Icon name="plus" size={18} /> เพิ่มสต็อก
          </button>
        </div>
      </div>

      <section className="partner-kpi-grid" aria-label="สรุปสถานะวอยเชอร์">
        <button type="button" className={`partner-kpi-card ${filter === 'active' ? 'selected' : ''}`} onClick={() => { setFilter('active'); setPage(1); }}>
          <span className="partner-kpi-icon green"><Icon name="ticket" size={22} /></span>
          <div><small>กำลังขาย</small><strong>{counts.active}</strong></div>
          <Icon name="right" size={16} />
        </button>
        <button type="button" className={`partner-kpi-card ${filter === 'paused' ? 'selected' : ''}`} onClick={() => { setFilter('paused'); setPage(1); }}>
          <span className="partner-kpi-icon amber"><Icon name="pause" size={22} /></span>
          <div><small>หยุดขาย</small><strong>{counts.paused}</strong></div>
          <Icon name="right" size={16} />
        </button>
        <button type="button" className={`partner-kpi-card ${filter === 'archived' ? 'selected' : ''}`} onClick={() => { setFilter('archived'); setPage(1); }}>
          <span className="partner-kpi-icon purple"><Icon name="archive" size={22} /></span>
          <div><small>ในคลัง</small><strong>{counts.archived}</strong></div>
          <Icon name="right" size={16} />
        </button>
        <button type="button" className={`partner-kpi-card ${filter === 'expiring' ? 'selected' : ''}`} onClick={() => { setFilter('expiring'); setPage(1); }}>
          <span className="partner-kpi-icon orange"><Icon name="calendar" size={22} /></span>
          <div><small>ใกล้หมดอายุ</small><strong>{counts.expiring}</strong></div>
          <Icon name="right" size={16} />
        </button>
      </section>

      <div className="partner-toolbar">
        <label className="partner-search">
          <Icon name="search" size={18} />
          <input
            aria-label="ค้นหาโรงแรม ห้องพัก หรือชื่อวอยเชอร์"
            type="search"
            value={query}
            onChange={e => { setQuery(e.target.value); setPage(1); }}
            placeholder="ค้นหาโรงแรม ห้องพัก หรือรหัสล็อต"
          />
        </label>
        <div className="partner-filter-pills" role="group" aria-label="กรองสถานะ">
          {([
            ['all', 'ทั้งหมด'],
            ['active', 'กำลังขาย'],
            ['paused', 'หยุดขาย'],
            ['archived', 'ในคลัง'],
            ['pending', 'ร่าง / รอตรวจ'],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" className={filter === key ? 'active' : ''} onClick={() => { setFilter(key); setPage(1); }}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {shown.length ? (
        <>
          <div className="partner-card partner-table-card seller-list-table">
            <table className="partner-table">
              <thead>
                <tr>
                  <th>โรงแรมและห้อง</th>
                  <th>ราคาขาย</th>
                  <th>สต็อก</th>
                  <th>วันหมดอายุ</th>
                  <th>สถานะ</th>
                  <th>จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {shown.map(offer => {
                  const hotel = hotelMap.get(offer.hotelId);
                  const dStatus = offerDisplayStatus(offer, today);
                  const left = daysUntil(offer.expires, today);
                  const soon = isExpiringSoon(offer, today, 14);
                  return (
                    <tr key={offer.id}>
                      <td>
                        <div className="partner-hotel-cell">
                          {hotel?.img && <img src={hotel.img} alt="" loading="lazy" />}
                          <div>
                            <b>{hotel?.thai || hotel?.name || 'ยังไม่ได้เลือกโรงแรม'}</b>
                            <small>
                              {offer.room || 'ยังไม่ได้ระบุห้อง'} ·{' '}
                              <span className={`stock-type-pill ${offer.type === 'paper' ? 'paper' : 'digital'}`}>
                                {offer.type === 'paper' ? `ฉบับกระดาษ (+${money(offer.shippingFee)})` : 'E-Voucher'}
                              </span>
                            </small>
                          </div>
                        </div>
                      </td>
                      <td><strong>{offer.price ? money(offer.price) : '—'}</strong></td>
                      <td>
                        <span className={`partner-stock-chip ${offer.available <= 3 ? 'warn' : ''}`}>
                          {offer.status === 'approved' ? offer.available : 0} ใบ
                        </span>
                        <small className="partner-sub-meta">จอง {offer.reservedCount ?? 0} · ขาย {offer.soldCount ?? 0}</small>
                      </td>
                      <td>
                        <b>{date(offer.expires)}</b>
                        {offer.expires && <small className={`partner-sub-meta ${soon ? 'danger-text' : ''}`}>{left >= 0 ? `(อีก ${left} วัน)` : 'หมดอายุ'}</small>}
                      </td>
                      <td>
                        <Badge status={soon && dStatus === 'active' ? 'pending' : dStatus} />
                        {soon && dStatus === 'active' && <small className="partner-sub-meta">ใกล้หมดอายุ</small>}
                        {offer.reason && <small className="partner-sub-meta danger-text">{offer.reason}</small>}
                      </td>
                      <td>{renderActions(offer)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="partner-stack seller-list-cards">
            {shown.map(offer => {
              const hotel = hotelMap.get(offer.hotelId);
              const dStatus = offerDisplayStatus(offer, today);
              return (
                <article className="partner-card partner-stack" key={offer.id}>
                  <div className="row">
                    <div className="partner-hotel-cell">
                      {hotel?.img && <img src={hotel.img} alt="" loading="lazy" />}
                      <div>
                        <b>{hotel?.thai || hotel?.name || 'ยังไม่ได้เลือกโรงแรม'}</b>
                        <small>
                          {offer.room || 'ยังไม่ได้ระบุห้อง'} ·{' '}
                          <span className={`stock-type-pill ${offer.type === 'paper' ? 'paper' : 'digital'}`}>
                            {offer.type === 'paper' ? `ฉบับกระดาษ (+${money(offer.shippingFee)})` : 'E-Voucher'}
                          </span>
                        </small>
                      </div>
                    </div>
                    <Badge status={dStatus} />
                  </div>
                  <div className="partner-card-meta-row">
                    <span>ราคา: <b>{offer.price ? money(offer.price) : '—'}</b></span>
                    <span>พร้อมขาย: <b>{offer.status === 'approved' ? offer.available : 0} ใบ</b></span>
                    <span>หมดอายุ: <b>{date(offer.expires)}</b></span>
                  </div>
                  {offer.reason && <p className="error">{offer.reason}</p>}
                  {renderActions(offer)}
                </article>
              );
            })}
          </div>

          <div className="row">
            <button type="button" className="secondary button" disabled={current <= 1} onClick={() => setPage(current - 1)}>ก่อนหน้า</button>
            <span aria-live="polite" className="muted">หน้า {current} / {pages} · {filtered.length} รายการ</span>
            <button type="button" className="secondary button" disabled={current >= pages} onClick={() => setPage(current + 1)}>ถัดไป</button>
          </div>
        </>
      ) : (
        <div className="partner-card">
          <p className="muted" role="status">{offers.length ? 'ไม่พบวอยเชอร์ที่ตรงกับตัวกรอง' : 'ยังไม่มีวอยเชอร์ที่ลงขาย'}</p>
        </div>
      )}

      <section className="partner-guide-bar" aria-label="วิธีใช้งานเร็ว">
        <div className="partner-guide-head">
          <span className="partner-kpi-icon orange"><Icon name="bolt" size={18} /></span>
          <b>วิธีใช้งานเร็ว</b>
        </div>
        <div className="partner-guide-items">
          <div><b>เพิ่มวอยเชอร์ใหม่</b><small>ลงขายห้องพักหรือแพ็กเกจใหม่</small></div>
          <div><b>เพิ่มสต็อก / เติมล็อต</b><small>เติมใบใหม่เข้าล็อตเดิมทันที</small></div>
          <div><b>คัดลอกล็อตเดิม</b><small>สร้างรายการใหม่จากข้อมูลเดิมได้เร็ว</small></div>
          <div><b>หยุดขายชั่วคราว</b><small>ซ่อนจากหน้าขายโดยไม่ลบข้อมูล</small></div>
          <div><b>เก็บเข้าคลัง</b><small>นำออกจากหน้าขายและนำกลับได้</small></div>
        </div>
      </section>
    </div>
  );
}
