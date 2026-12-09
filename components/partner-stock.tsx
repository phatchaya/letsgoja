'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge, date, Field, Icon, money, typeText, type AppState, type Mutate, type Offer } from './ui';
import { uploadVoucherFiles } from './voucher-files';
import { voucherFileLimitMB, voucherFileTypes, voucherImageLimitMB, voucherPdfLimitMB } from '../lib/voucher-file-format';
import { parseVoucherSerialFile } from '../lib/voucher-serial-import';
import { variantGroupKey } from '../lib/batch-package';
import { DEFAULT_PAPER_SHIPPING_FEE_SATANG } from '../lib/shipping';
import { bangkokToday, daysUntil, offerDisplayStatus, shortLotRef, type PartnerUnit } from './partner-helpers';

export type StockDrawerMode = 'replenish' | 'copy' | 'new';

const unitStatusLabel: Record<string, string> = {
  pending: 'รอแอดมินตรวจ',
  available: 'พร้อมขาย',
  reserved: 'จองแล้ว',
  sold: 'ขายแล้ว รอส่ง',
  delivered: 'ส่งมอบแล้ว',
  quarantined: 'กักตรวจหลังคืนเงิน',
  expired: 'หมดอายุ',
  blocked: 'ระงับ',
};

export function PartnerStock({
  state,
  offers,
  units,
  loading,
  selectedOfferId,
  onOpenDrawer,
  onCopyLot,
  onNewLot,
  onBackToVouchers,
}: {
  state: AppState;
  offers: Offer[];
  units: PartnerUnit[];
  loading: boolean;
  selectedOfferId?: string;
  onOpenDrawer: (offer: Offer, mode?: StockDrawerMode) => void;
  onCopyLot: (offer: Offer) => void;
  onNewLot: (offer: Offer) => void;
  onBackToVouchers: () => void;
}) {
  const today = bangkokToday();
  const hotelMap = useMemo(() => new Map(state.hotels.map(h => [h.id, h])), [state.hotels]);
  const [selectedHotelId, setSelectedHotelId] = useState<string>(() => {
    const found = offers.find(o => o.id === selectedOfferId);
    return found?.hotelId || offers.find(o => o.hotelId)?.hotelId || '';
  });
  const [selectedRoom, setSelectedRoom] = useState<string>(() => {
    const found = offers.find(o => o.id === selectedOfferId);
    return found?.room || '';
  });
  const [lotQuery, setLotQuery] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'expiry' | 'stock'>('recent');
  const [expandedLotId, setExpandedLotId] = useState<string | null>(selectedOfferId || null);

  const hotelsWithOffers = useMemo(() => {
    const ids = Array.from(new Set(offers.map(o => o.hotelId).filter(Boolean)));
    return ids.map(id => ({ id, name: hotelMap.get(id)?.thai || hotelMap.get(id)?.name || id }));
  }, [offers, hotelMap]);

  const activeHotelId = hotelsWithOffers.some(h => h.id === selectedHotelId)
    ? selectedHotelId
    : hotelsWithOffers[0]?.id || '';

  const roomsForHotel = useMemo(() => {
    return Array.from(new Set(offers.filter(o => o.hotelId === activeHotelId && o.room).map(o => o.room)));
  }, [offers, activeHotelId]);

  const activeRoom = roomsForHotel.includes(selectedRoom) ? selectedRoom : roomsForHotel[0] || '';

  const groupLots = useMemo(() => {
    const q = lotQuery.trim().toLocaleLowerCase();
    return offers
      .filter(o => (!activeHotelId || o.hotelId === activeHotelId) && (!activeRoom || o.room === activeRoom))
      .filter(o => !q || o.id.toLocaleLowerCase().includes(q) || shortLotRef(o.id).toLocaleLowerCase().includes(q) || (o.expires || '').includes(q))
      .sort((a, b) => sortBy === 'expiry'
        ? (a.expires || '9999').localeCompare(b.expires || '9999')
        : sortBy === 'stock'
          ? b.available - a.available
          : (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  }, [offers, activeHotelId, activeRoom, lotQuery, sortBy]);

  const unitsByOffer = useMemo(() => {
    const map = new Map<string, PartnerUnit[]>();
    for (const u of units) {
      const list = map.get(u.offerId) ?? [];
      list.push(u);
      map.set(u.offerId, list);
    }
    return map;
  }, [units]);

  const primaryLot = groupLots[0] || offers[0];
  const hotel = hotelMap.get(activeHotelId);
  const summary = groupLots.reduce((acc, o) => {
    const lotUnits = unitsByOffer.get(o.id) ?? [];
    acc.total += lotUnits.length || o.quantity || 0;
    if (o.status === 'approved') {
      const avail = o.available || 0;
      acc.available += avail;
      if (o.type === 'paper') acc.paperAvailable += avail;
      else acc.digitalAvailable += avail;
    }
    acc.reserved += o.reservedCount ?? 0;
    acc.sold += o.soldCount ?? 0;
    acc.expired += o.expiredCount ?? 0;
    return acc;
  }, { total: 0, available: 0, digitalAvailable: 0, paperAvailable: 0, reserved: 0, sold: 0, expired: 0 });

  return (
    <div className="partner-stack">
      <div className="partner-page-head">
        <div className="partner-head-with-back">
          <button type="button" className="partner-icon-btn" aria-label="กลับไปวอยเชอร์ที่ลงขาย" onClick={onBackToVouchers}>
            <Icon name="chevron" size={18} />
          </button>
          <div>
            <h1>สต็อกและคลัง</h1>
            <p>{hotel ? `${hotel.thai || hotel.name} · ${activeRoom || 'ทุกห้องพัก'}` : 'จัดการล็อตและหมายเลขวอยเชอร์รายใบ'}</p>
          </div>
        </div>
        {primaryLot && (
          <button type="button" className="partner-btn-primary" onClick={() => onOpenDrawer(primaryLot, 'replenish')}>
            <Icon name="plus" size={18} /> เพิ่มสต็อก
          </button>
        )}
      </div>

      {hotelsWithOffers.length > 0 && (
        <div className="partner-group-selectors">
          <Field label="โรงแรม">
            <select value={activeHotelId} onChange={e => { setSelectedHotelId(e.target.value); setSelectedRoom(''); }}>
              {hotelsWithOffers.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </Field>
          <Field label="ประเภทห้องพัก (Room Type)">
            <select value={activeRoom} onChange={e => setSelectedRoom(e.target.value)}>
              {roomsForHotel.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </Field>
        </div>
      )}

      {primaryLot ? (
        <>
          <section className="partner-card partner-stock-summary">
            <div className="partner-hotel-cell large">
              {hotel?.img && <img src={hotel.img} alt="" />}
              <div>
                <b>{hotel?.thai || hotel?.name}</b>
                <small>{activeRoom} · {typeText(primaryLot)}</small>
              </div>
            </div>
            <div className="partner-stock-figures">
              <div><small>ราคาขายล่าสุด</small><strong>{money(primaryLot.price)}</strong></div>
              <div><small>ต้นทุนล่าสุด</small><strong>{primaryLot.cost != null ? money(primaryLot.cost) : '—'}</strong></div>
              <div><small>สถานะ</small><Badge status={offerDisplayStatus(primaryLot, today)} /></div>
            </div>
            <div className="partner-stock-strip">
              <span>ทั้งหมด <b>{summary.total}</b></span>
              <span>พร้อมขายรวม <b>{summary.available}</b></span>
              <span>E-Voucher <b>{summary.digitalAvailable}</b></span>
              <span>ฉบับกระดาษ <b>{summary.paperAvailable}</b></span>
              <span>จองแล้ว <b>{summary.reserved}</b></span>
              <span>ขายแล้ว <b>{summary.sold}</b></span>
              <span>หมดอายุ <b>{summary.expired}</b></span>
              <span>วันหมดอายุล็อตล่าสุด <b>{date(primaryLot.expires)}</b></span>
            </div>
          </section>

          <section className="partner-mode-cards" aria-label="วิธีเพิ่มสต็อก">
            <button type="button" className="partner-mode-card" onClick={() => onOpenDrawer(primaryLot, 'replenish')}>
              <span className="partner-kpi-icon orange"><Icon name="layers" size={20} /></span>
              <div>
                <b>เติมล็อตเดิม</b>
                <small>เพิ่มจำนวนในล็อตเดิมเมื่อราคา ต้นทุน และเงื่อนไขเหมือนเดิม</small>
              </div>
              <Icon name="right" size={16} />
            </button>
            <button type="button" className="partner-mode-card" onClick={() => onCopyLot(primaryLot)}>
              <span className="partner-kpi-icon purple"><Icon name="copy" size={20} /></span>
              <div>
                <b>คัดลอกจากล็อตเดิม</b>
                <small>Prefill เงื่อนไขเดิม เพื่อปรับราคา ต้นทุน หรือวันหมดอายุเป็นล็อตใหม่</small>
              </div>
              <Icon name="right" size={16} />
            </button>
            <button type="button" className="partner-mode-card" onClick={() => onNewLot(primaryLot)}>
              <span className="partner-kpi-icon blue"><Icon name="plus" size={20} /></span>
              <div>
                <b>สร้างล็อตใหม่</b>
                <small>ใช้โรงแรมและ Room Type เดิม กำหนดราคาและเงื่อนไขใหม่ทั้งหมด</small>
              </div>
              <Icon name="right" size={16} />
            </button>
          </section>

          <section className="partner-card partner-stack">
            <div className="partner-card-head">
              <h2><Icon name="layers" size={18} /> ล็อตวอยเชอร์ทั้งหมด ({groupLots.length})</h2>
              <div className="partner-toolbar compact">
                <label className="partner-search">
                  <Icon name="search" size={16} />
                  <input type="search" value={lotQuery} onChange={e => setLotQuery(e.target.value)} placeholder="ค้นหารหัสล็อตหรือวันหมดอายุ" />
                </label>
                <select aria-label="เรียงล็อต" className="partner-select" value={sortBy} onChange={e => setSortBy(e.target.value as 'recent' | 'expiry' | 'stock')}>
                  <option value="recent">ล่าสุดก่อน</option>
                  <option value="expiry">ใกล้หมดอายุ</option>
                  <option value="stock">สต็อกมากก่อน</option>
                </select>
              </div>
            </div>

            {loading && <p className="muted">กำลังโหลดหมายเลขวอยเชอร์รายใบ…</p>}

            <div className="seller-list-table">
              <table className="partner-table">
                <thead>
                  <tr>
                    <th>รหัสล็อต</th>
                    <th>ทุน / ขาย</th>
                    <th>ทั้งหมด</th>
                    <th>พร้อมขาย</th>
                    <th>จอง / ขายแล้ว</th>
                    <th>หมดอายุ</th>
                    <th>สถานะ</th>
                    <th>จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {groupLots.map(lot => {
                    const lotUnits = unitsByOffer.get(lot.id) ?? [];
                    const dStatus = offerDisplayStatus(lot, today);
                    const left = daysUntil(lot.expires, today);
                    const isOpen = expandedLotId === lot.id;
                    return (
                      <>
                        <tr key={lot.id}>
                          <td>
                            <b>{shortLotRef(lot.id)}</b>
                            <small className="partner-sub-meta">
                              <span className={`stock-type-pill ${lot.type === 'paper' ? 'paper' : 'digital'}`}>
                                {lot.type === 'paper' ? `ฉบับกระดาษ (+${money(lot.shippingFee)})` : 'E-Voucher'}
                              </span> · {lotUnits.length} เลขในคลัง
                            </small>
                          </td>
                          <td>
                            <small className="partner-sub-meta">ทุน {lot.cost != null ? money(lot.cost) : '—'}</small>
                            <b>ขาย {money(lot.price)}</b>
                          </td>
                          <td>{lotUnits.length || lot.quantity}</td>
                          <td><b>{lot.status === 'approved' ? lot.available : 0}</b></td>
                          <td>{lot.reservedCount ?? 0} / {lot.soldCount ?? 0}</td>
                          <td>
                            <b>{date(lot.expires)}</b>
                            {lot.expires && <small className={`partner-sub-meta ${left <= 14 ? 'danger-text' : ''}`}>{left >= 0 ? `(อีก ${left} วัน)` : 'หมดอายุ'}</small>}
                          </td>
                          <td><Badge status={dStatus} /></td>
                          <td>
                            <div className="partner-row-actions">
                              {!['archived', 'suspended'].includes(lot.status) && (
                                <button type="button" className="partner-act-primary" onClick={() => onOpenDrawer(lot, 'replenish')}>เพิ่มสต็อก</button>
                              )}
                              <button type="button" className="partner-act-btn" onClick={() => setExpandedLotId(isOpen ? null : lot.id)}>
                                {isOpen ? 'ซ่อนเลข No.' : `ดูเลข No. (${lotUnits.length})`}
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr key={`${lot.id}-units`} className="partner-units-expand">
                            <td colSpan={8}>
                              {lotUnits.length ? (
                                <div className="partner-unit-chips">
                                  {lotUnits.map(u => (
                                    <div key={u.id} className={`partner-unit-item status-${u.status}`}>
                                      <code>{u.number || u.id}</code>
                                      <span>{unitStatusLabel[u.status] || u.status}</span>
                                      {u.orderId && <Link href={`/orders/${u.orderId}`}>#{u.orderId.slice(0, 12)}</Link>}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="muted">ยังไม่มีหมายเลขวอยเชอร์ที่บันทึกไว้ในล็อตนี้</p>
                              )}
                            </td>
                          </tr>
                        )}
                      </>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="partner-stack seller-list-cards">
              {groupLots.map(lot => {
                const lotUnits = unitsByOffer.get(lot.id) ?? [];
                const isOpen = expandedLotId === lot.id;
                return (
                  <article className="partner-card partner-stack" key={lot.id}>
                    <div className="row">
                      <div>
                        <b>{shortLotRef(lot.id)}</b>{' '}
                        <span className={`stock-type-pill ${lot.type === 'paper' ? 'paper' : 'digital'}`}>
                          {lot.type === 'paper' ? `ฉบับกระดาษ (+${money(lot.shippingFee)})` : 'E-Voucher'}
                        </span>
                      </div>
                      <Badge status={offerDisplayStatus(lot, today)} />
                    </div>
                    <div className="partner-card-meta-row">
                      <span>ทุน: <b>{lot.cost != null ? money(lot.cost) : '—'}</b></span>
                      <span>ขาย: <b>{money(lot.price)}</b></span>
                      <span>พร้อมขาย: <b>{lot.status === 'approved' ? lot.available : 0}</b></span>
                      <span>หมดอายุ: <b>{date(lot.expires)}</b></span>
                    </div>
                    <div className="partner-row-actions">
                      {!['archived', 'suspended'].includes(lot.status) && (
                        <button type="button" className="partner-act-primary" onClick={() => onOpenDrawer(lot, 'replenish')}>เพิ่มสต็อก</button>
                      )}
                      <button type="button" className="partner-act-btn" onClick={() => setExpandedLotId(isOpen ? null : lot.id)}>
                        {isOpen ? 'ซ่อนเลข No.' : `ดูเลข No. (${lotUnits.length})`}
                      </button>
                    </div>
                    {isOpen && lotUnits.length > 0 && (
                      <div className="partner-unit-chips">
                        {lotUnits.map(u => (
                          <div key={u.id} className={`partner-unit-item status-${u.status}`}>
                            <code>{u.number || u.id}</code>
                            <span>{unitStatusLabel[u.status] || u.status}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        </>
      ) : (
        <div className="partner-card"><p className="muted">ยังไม่มีล็อตวอยเชอร์ในระบบ กด "ลงขายวอยเชอร์ใหม่" เพื่อเริ่มต้น</p></div>
      )}
    </div>
  );
}

export function StockDrawer({
  open,
  mode,
  lot,
  offers,
  state,
  mutate,
  onClose,
  onSelectLot,
  onModeChange,
  onLaunchCopy,
  onLaunchNew,
  onSuccess,
}: {
  open: boolean;
  mode: StockDrawerMode;
  lot?: Offer;
  offers: Offer[];
  state: AppState;
  mutate: Mutate;
  onClose: () => void;
  onSelectLot: (offer: Offer) => void;
  onModeChange: (mode: StockDrawerMode) => void;
  onLaunchCopy: (offer: Offer) => void;
  onLaunchNew: (offer: Offer) => void;
  onSuccess: () => void;
}) {
  const activeLots = offers.filter(o => !['archived', 'suspended', 'draft'].includes(o.status));
  const currentLot = lot && !['archived', 'suspended', 'draft'].includes(lot.status) ? lot : activeLots[0];
  const hotelMap = new Map(state.hotels.map(h => [h.id, h]));

  const [stockType, setStockType] = useState<'digital' | 'paper'>(currentLot?.type === 'paper' ? 'paper' : 'digital');
  const [addQty, setAddQty] = useState(1);
  const [serialText, setSerialText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const uploadRef = useRef<Awaited<ReturnType<typeof uploadVoucherFiles>> | null>(null);

  useEffect(() => {
    if (!open) return;
    setStockType(currentLot?.type === 'paper' ? 'paper' : 'digital');
    uploadRef.current = null;
  }, [open, currentLot?.id, currentLot?.type]);

  if (!open) return null;

  const siblingLot = currentLot && stockType !== currentLot.type
    ? activeLots.find(o =>
      o.type === stockType
      && variantGroupKey(o) === variantGroupKey(currentLot)
      && (o.cost ?? null) === (currentLot.cost ?? null))
    : undefined;
  const targetLot = currentLot
    ? (stockType === currentLot.type ? currentLot : siblingLot)
    : undefined;
  const isParallelNew = Boolean(currentLot && stockType !== currentLot.type && !siblingLot);

  const managedCount = targetLot?.managedDocumentCount ?? 0;
  const isAppend = Boolean(targetLot && managedCount > 0);
  const requiredFileCount = !targetLot ? addQty : (isAppend ? addQty : targetLot.quantity + addQty);

  const parsedSerials = serialText.split(/\r?\n/).map(s => s.trim()).filter(Boolean);

  function resetInputs() {
    setAddQty(1);
    setSerialText('');
    setFiles([]);
    setNote('');
    setError('');
    uploadRef.current = null;
  }

  async function submitReplenish(keepOpen: boolean) {
    if (!currentLot) { setError('กรุณาเลือกล็อตที่ต้องการเติมสต็อก'); return; }
    if (!Number.isInteger(addQty) || addQty < 1 || addQty > 1000) { setError('จำนวนที่เพิ่มต้องอยู่ระหว่าง 1–1,000 ใบ'); return; }
    if (files.length !== requiredFileCount) {
      setError(`กรุณาแนบไฟล์วอยเชอร์ให้ครบ ${requiredFileCount} ไฟล์`);
      return;
    }
    if (parsedSerials.length !== requiredFileCount) {
      setError(`กรุณากรอกเลข Voucher No. ให้ครบ ${requiredFileCount} บรรทัด (1 หมายเลขต่อบรรทัด)`);
      return;
    }
    if (new Set(parsedSerials.map(s => s.toUpperCase())).size !== parsedSerials.length) {
      setError('พบเลข Voucher No. ซ้ำกัน กรุณาตรวจสอบอีกครั้ง');
      return;
    }

    const store = state.stores.find(s => s.ownerId === state.me?.id);
    const baseLot = targetLot || currentLot;
    setBusy(true);
    setError('');
    setSavedMsg('');
    try {
      const batch = await uploadVoucherFiles(files, state.csrf || '', targetLot?.id, uploadRef.current, next => {
        uploadRef.current = next;
      });
      const newQuantity = !targetLot ? addQty : (isAppend ? managedCount + addQty : targetLot.quantity + addQty);
      const shippingFee = targetLot
        ? (targetLot.type === 'paper' ? (targetLot.shippingFee || DEFAULT_PAPER_SHIPPING_FEE_SATANG) : 0)
        : (stockType === 'paper' ? DEFAULT_PAPER_SHIPPING_FEE_SATANG : 0);
      const result = await mutate('offer.save', {
        offerId: targetLot?.id ?? batch.offerId,
        hotelId: baseLot.hotelId,
        room: baseLot.room,
        type: stockType,
        price: baseLot.price,
        cost: baseLot.cost ?? 0,
        quantity: newQuantity,
        expires: baseLot.expires,
        validFrom: baseLot.validFrom || '',
        stayDays: baseLot.stayDays ?? [],
        stayExclusions: baseLot.stayExclusions || '',
        bookingEmail: baseLot.bookingEmail || '',
        nights: baseLot.nights,
        guests: baseLot.guests,
        breakfast: Boolean(baseLot.breakfast),
        weekend: Boolean(baseLot.weekend),
        terms: baseLot.terms || 'ตามเงื่อนไขโรงแรม',
        review: baseLot.review || '',
        reviewOwner: baseLot.reviewOwner || store?.reviewOwner || '',
        source: baseLot.source || store?.source || 'โรงแรมออกให้',
        blackouts: baseLot.blackouts ?? [],
        mandatoryFees: baseLot.mandatoryFees ?? 0,
        shippingFee,
        shippingFeeType: 'per-order',
        dispatchDays: stockType === 'paper' ? (baseLot.dispatchDays || 2) : 0,
        deliveryMode: stockType === 'paper' ? 'manual' : (baseLot.deliveryMode || 'manual'),
        children: baseLot.children || 'สอบถามโรงแรม',
        bookingNotice: baseLot.bookingNotice || 'สอบถามโรงแรม',
        transfer: baseLot.transfer || 'ตามเงื่อนไขโรงแรม',
        rooms: baseLot.rooms ?? 1,
        childCount: baseLot.childCount ?? 0,
        inclusions: baseLot.inclusions || '',
        bookBy: baseLot.bookBy || '',
        cancellationTerms: baseLot.cancellationTerms || '',
        weekendSurcharge: baseLot.weekendSurcharge ?? 0,
        extraBedCharge: baseLot.extraBedCharge ?? 0,
        childSurcharge: baseLot.childSurcharge ?? 0,
        reviewPhotos: baseLot.reviewPhotos ?? [],
        photoSourceOfferId: !targetLot ? baseLot.id : undefined,
        resaleConfirmed: true,
        publishOnApproval: baseLot.publishOnApproval !== false,
        voucherUploadToken: batch.token,
        voucherSerials: parsedSerials,
      });
      if (result !== undefined) {
        onSuccess();
        const msg = isParallelNew
          ? `สร้างล็อต${stockType === 'paper' ? 'ฉบับกระดาษ (+฿50)' : ' E-Voucher'} คู่ขนานใหม่เรียบร้อยแล้ว (ส่งรอแอดมินอนุมัติ)`
          : `เพิ่มสต็อกเข้า ${shortLotRef((targetLot || currentLot).id)} เรียบร้อยแล้ว`;
        if (keepOpen) {
          resetInputs();
          setSavedMsg(msg);
        } else {
          resetInputs();
          onClose();
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'เพิ่มสต็อกไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="partner-drawer-backdrop" role="presentation" onClick={onClose}>
      <aside className="partner-drawer" role="dialog" aria-modal="true" aria-labelledby="stock-drawer-title" onClick={e => e.stopPropagation()}>
        <div className="partner-drawer-head">
          <div className="partner-drawer-title">
            <span className="partner-kpi-icon orange"><Icon name="layers" size={18} /></span>
            <h2 id="stock-drawer-title">เพิ่มสต็อก</h2>
          </div>
          <button type="button" className="partner-icon-btn" aria-label="ปิดหน้าต่างเพิ่มสต็อก" onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="partner-drawer-body partner-stack">
          <div className="notice">
            <Icon name="bell" size={18} />
            <span>ถ้าเงื่อนไข ราคา และต้นทุนเดิม ใช้ <b>เติมล็อตเดิม</b> ได้เลยเพื่อกรอกข้อมูลให้น้อยที่สุด</span>
          </div>

          <fieldset className="partner-mode-fieldset">
            <legend>เลือกวิธีเพิ่ม *</legend>
            <label className={`partner-radio-card ${mode === 'replenish' ? 'active' : ''}`}>
              <input type="radio" name="stock-mode" checked={mode === 'replenish'} onChange={() => onModeChange('replenish')} />
              <div>
                <b>A. เติมล็อตเดิม</b>
                <small>ราคา ต้นทุน เงื่อนไข และวันหมดอายุเหมือนเดิมทั้งหมด</small>
              </div>
            </label>
            <label className={`partner-radio-card ${mode === 'copy' ? 'active' : ''}`}>
              <input type="radio" name="stock-mode" checked={mode === 'copy'} onChange={() => onModeChange('copy')} />
              <div>
                <b>B. คัดลอกจากล็อตเดิม</b>
                <small>Prefill ข้อมูลเดิม แก้ทุน ราคา วันใช้งาน และสร้างล็อตใหม่</small>
              </div>
            </label>
            <label className={`partner-radio-card ${mode === 'new' ? 'active' : ''}`}>
              <input type="radio" name="stock-mode" checked={mode === 'new'} onChange={() => onModeChange('new')} />
              <div>
                <b>C. สร้างล็อตใหม่</b>
                <small>ใช้โรงแรมและ Room Type เดิม กำหนดราคาและเงื่อนไขใหม่</small>
              </div>
            </label>
          </fieldset>

          {activeLots.length ? (
            <Field label="เลือกรายการ / ล็อต">
              <select
                value={currentLot?.id || ''}
                onChange={e => {
                  const picked = activeLots.find(o => o.id === e.target.value);
                  if (picked) { onSelectLot(picked); uploadRef.current = null; }
                }}
              >
                {activeLots.map(o => (
                  <option key={o.id} value={o.id}>
                    {hotelMap.get(o.hotelId)?.thai || hotelMap.get(o.hotelId)?.name} · {o.room} [{typeText(o)} · {shortLotRef(o.id)} · คงเหลือ {o.available}]
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <p className="error">ยังไม่มีล็อตที่ใช้งานได้ กรุณาสร้างวอยเชอร์ใหม่ก่อน</p>
          )}

          {currentLot && mode === 'replenish' && (
            <>
              <div className="partner-lot-readonly">
                <span>ประเภท: <b>{typeText(currentLot)}</b></span>
                <span>ราคาขาย: <b>{money(currentLot.price)}</b></span>
                <span>ต้นทุน: <b>{currentLot.cost != null ? money(currentLot.cost) : '—'}</b></span>
                <span>วันหมดอายุ: <b>{date(currentLot.expires)}</b></span>
              </div>

              <fieldset className="partner-mode-fieldset">
                <legend>รูปแบบวอยเชอร์ที่ต้องการเพิ่มสต็อก *</legend>
                <label className={`partner-radio-card ${stockType === 'digital' ? 'active' : ''}`}>
                  <input type="radio" name="stock-voucher-type" checked={stockType === 'digital'} onChange={() => { setStockType('digital'); uploadRef.current = null; }} />
                  <div>
                    <b>E-Voucher (ส่งออนไลน์ผ่านระบบ)</b>
                    <small>ค่าจัดส่ง ฿0 · ส่งเลข No. และไฟล์เข้าบัญชีผู้ซื้อ</small>
                  </div>
                </label>
                <label className={`partner-radio-card ${stockType === 'paper' ? 'active' : ''}`}>
                  <input type="radio" name="stock-voucher-type" checked={stockType === 'paper'} onChange={() => { setStockType('paper'); uploadRef.current = null; }} />
                  <div>
                    <b>ฉบับกระดาษ (ส่งทางไปรษณีย์ / พัสดุ)</b>
                    <small>คิดค่าจัดส่ง +฿50 ต่อคำสั่งซื้อ · รูปใช้ให้แอดมินตรวจสต็อกเท่านั้น</small>
                  </div>
                </label>
              </fieldset>

              {siblingLot && (
                <p className="notice">จะเติมสต็อกเข้าล็อตคู่ขนาน {typeText(siblingLot)} ({shortLotRef(siblingLot.id)} · คงเหลือ {siblingLot.available} ใบ)</p>
              )}
              {isParallelNew && (
                <p className="notice">
                  ยังไม่มีล็อต{stockType === 'paper' ? 'ฉบับกระดาษ' : ' E-Voucher'} ของแพ็กเกจนี้ ระบบจะสร้างล็อตคู่ขนานใหม่ด้วยราคา/เงื่อนไขเดิม
                  {stockType === 'paper' ? ' พร้อมค่าจัดส่ง +฿50 ต่อคำสั่งซื้อ' : ''}
                </p>
              )}
              {!isParallelNew && !isAppend && targetLot && (
                <p className="notice">ล็อตนี้ยังไม่มีไฟล์รายใบที่ผูกไว้ ระบบต้องแนบไฟล์ครบทั้งล็อต ({requiredFileCount} ไฟล์) หรือเลือก "คัดลอกจากล็อตเดิม" เพื่อขึ้นล็อตใหม่</p>
              )}

              <Field label="จำนวนที่เพิ่ม *">
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={addQty}
                  onChange={e => { setAddQty(Math.max(1, Number(e.target.value) || 1)); uploadRef.current = null; }}
                />
              </Field>

              <Field label={`หมายเลขวอยเชอร์ (Voucher No.) * — ${parsedSerials.length} / ${requiredFileCount} เลข`}>
                <textarea
                  rows={4}
                  value={serialText}
                  onChange={e => setSerialText(e.target.value)}
                  placeholder="กรอกทีละบรรทัด เช่น&#10;ABG001&#10;ABG002"
                />
              </Field>

              <div className="partner-import-row">
                <label className="secondary button">
                  นำเข้า CSV / Excel
                  <input
                    type="file"
                    hidden
                    accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={async e => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      try {
                        const list = await parseVoucherSerialFile(file);
                        setSerialText(list.join('\n'));
                        setError('');
                      } catch (cause) {
                        setError(cause instanceof Error ? cause.message : 'อ่านไฟล์ไม่สำเร็จ');
                      }
                    }}
                  />
                </label>
                <small className="muted">รองรับ .csv และ .xlsx</small>
              </div>

              <div className="partner-stack">
                <Field label={`ไฟล์วอยเชอร์จริง * (${files.length} / ${requiredFileCount} ไฟล์)`}>
                  <input
                    type="file"
                    accept={voucherFileTypes.join(',')}
                    multiple
                    onChange={e => {
                      const picked = Array.from(e.target.files ?? []);
                      e.target.value = '';
                      for (const f of picked) {
                        const lim = voucherFileLimitMB(f.type);
                        if (lim === undefined || !f.size) { setError('รองรับเฉพาะ PDF, JPG, PNG หรือ WebP'); return; }
                        if (f.size > lim * 1024 * 1024) { setError(`ไฟล์ ${f.name} เกิน ${lim} MB`); return; }
                      }
                      uploadRef.current = null;
                      setFiles(picked.slice(0, requiredFileCount));
                      setError('');
                    }}
                  />
                </Field>
                <small className="muted">ภาพสูงสุด {voucherImageLimitMB} MB · PDF สูงสุด {voucherPdfLimitMB} MB</small>
              </div>

              <Field label="หมายเหตุ (ไม่บังคับ)">
                <input type="text" value={note} onChange={e => setNote(e.target.value)} placeholder="เช่น เพิ่มสต็อกสำหรับช่วงวันหยุด" maxLength={200} />
              </Field>

              {savedMsg && <p className="success" role="status">{savedMsg}</p>}
              {error && <p className="error" role="alert">{error}</p>}

              <div className="partner-drawer-actions">
                <button type="button" className="partner-btn-outline" disabled={busy} onClick={() => submitReplenish(true)}>
                  บันทึกและเพิ่มต่อ
                </button>
                <button type="button" className="partner-btn-primary" disabled={busy} onClick={() => submitReplenish(false)}>
                  {busy ? 'กำลังบันทึก…' : 'บันทึก'}
                </button>
              </div>
            </>
          )}

          {currentLot && mode === 'copy' && (
            <div className="partner-stack">
              <p className="muted">ระบบจะเปิดฟอร์มตั้งราคาเดิมโดยคัดลอกเงื่อนไขจาก <b>{shortLotRef(currentLot.id)}</b> ให้แก้ไขต้นทุน ราคา วันหมดอายุ และสร้างเป็นล็อตใหม่ (ไม่คัดลอก Voucher No. เดิม)</p>
              <button type="button" className="partner-btn-primary" onClick={() => { onClose(); onLaunchCopy(currentLot); }}>
                เปิดฟอร์มคัดลอกจากล็อตเดิม
              </button>
            </div>
          )}

          {currentLot && mode === 'new' && (
            <div className="partner-stack">
              <p className="muted">ระบบจะเปิดฟอร์มตั้งราคาเดิมโดยใช้ <b>{hotelMap.get(currentLot.hotelId)?.thai || hotelMap.get(currentLot.hotelId)?.name}</b> และห้อง <b>{currentLot.room}</b> เพื่อกำหนดราคา ต้นทุน และเงื่อนไขใหม่ทั้งหมด</p>
              <button type="button" className="partner-btn-primary" onClick={() => { onClose(); onLaunchNew(currentLot); }}>
                เปิดฟอร์มสร้างล็อตใหม่
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
