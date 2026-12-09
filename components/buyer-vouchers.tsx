'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Demo, Hotel, Icon, Order, date, money, typeText } from './ui';
import {
  getOrderUsageSummary,
  getOrderVoucherExpiry,
  getWalletCounts,
  getWalletDisplayStatus,
  getWalletTab,
  sortWalletOrders,
  type WalletSortBy,
  type WalletTab,
} from '../lib/voucher-wallet';

type TypeFilter = 'all' | 'digital' | 'paper';

const TAB_META: Record<
  WalletTab,
  {
    label: string;
    heading: string;
    emptyTitle: string;
    emptyBody: string;
    statuses: { value: string; label: string }[];
  }
> = {
  received: {
    label: 'ได้รับแล้ว',
    heading: 'วอยเชอร์ที่ได้รับแล้ว',
    emptyTitle: 'ยังไม่มีวอยเชอร์ที่พร้อมใช้งาน',
    emptyBody: 'เมื่อคุณได้รับและยืนยันรับวอยเชอร์แล้ว รายการจะแสดงในกระเป๋าวอยเชอร์ที่นี่',
    statuses: [],
  },
  pending_delivery: {
    label: 'รอรับวอยเชอร์',
    heading: 'คำสั่งซื้อที่รอรับวอยเชอร์',
    emptyTitle: 'ไม่มีคำสั่งซื้อที่รอรับวอยเชอร์',
    emptyBody: 'คำสั่งซื้อที่ชำระเงินแล้วและอยู่ระหว่างร้านจัดส่งหรือรอยืนยันรับจะแสดงที่นี่',
    statuses: [
      { value: 'paid', label: 'รอส่งมอบ' },
      { value: 'sent', label: 'จัดส่งแล้ว · รอยืนยันรับ' },
    ],
  },
  pending_payment: {
    label: 'รอชำระเงิน',
    heading: 'คำสั่งซื้อที่รอชำระเงิน',
    emptyTitle: 'ไม่มีรายการรอชำระเงิน',
    emptyBody: 'หากคุณสร้างคำสั่งซื้อใหม่ที่ยังไม่ได้โอนเงินหรือกำลังตรวจสลิปจะแสดงที่นี่',
    statuses: [
      { value: 'reserved', label: 'รอชำระเงิน' },
      { value: 'payment_review', label: 'กำลังตรวจสอบการชำระเงิน' },
    ],
  },
  history: {
    label: 'ประวัติ',
    heading: 'ประวัติคำสั่งซื้อและวอยเชอร์หมดอายุ',
    emptyTitle: 'ยังไม่มีประวัติคำสั่งซื้อที่ผ่านมา',
    emptyBody: 'รายการวอยเชอร์ที่หมดอายุ หมดเวลาชำระ ยกเลิก หรือคืนเงินจะแสดงที่นี่',
    statuses: [
      { value: 'buyer_used', label: 'ใช้งานแล้ว' },
      { value: 'voucher_expired', label: 'วอยเชอร์หมดอายุ' },
      { value: 'expired', label: 'หมดเวลาชำระเงิน' },
      { value: 'cancelled', label: 'ยกเลิก' },
      { value: 'refunded', label: 'คืนเงิน' },
      { value: 'disputed', label: 'กำลังตรวจสอบปัญหา' },
    ],
  },
};

function getPageSizeForWidth(width: number): number {
  if (width < 768) return 6;
  if (width < 1024) return 8;
  return 12;
}

function getActionSpec(order: Order, tab: WalletTab): { label: string; variant: 'navy' | 'orange' | 'secondary' } {
  if (tab === 'received') {
    return {
      label: order.quantity > 1 ? `ดูวอยเชอร์ ${order.quantity} ใบ` : 'เปิดวอยเชอร์',
      variant: 'navy',
    };
  }
  switch (order.status) {
    case 'paid':
      return { label: 'ติดตามสถานะ', variant: 'secondary' };
    case 'sent':
      return {
        label: order.snapshot.type === 'paper' ? 'ยืนยันได้รับวอยเชอร์' : 'ดูวอยเชอร์ · ยืนยันรับ',
        variant: 'orange',
      };
    case 'reserved':
      return { label: 'ชำระเงิน', variant: 'orange' };
    case 'payment_review':
      return { label: 'ดูสถานะการชำระเงิน', variant: 'secondary' };
    default:
      return { label: 'ดูรายละเอียด', variant: 'secondary' };
  }
}

function matchesHotelQuery(order: Order, hotel: Hotel | undefined, needle: string): boolean {
  if (!needle) return true;
  const haystacks = [
    hotel?.name,
    hotel?.thai,
    hotel?.aliases,
    hotel?.city,
    hotel?.area,
    order.snapshot.room,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystacks.includes(needle);
}

function formatPaymentDeadline(expiresAt: string): string {
  const parsed = new Date(expiresAt);
  if (Number.isNaN(parsed.getTime())) return '';
  return `${date(expiresAt)} · ${parsed.toLocaleTimeString('th-TH', {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    minute: '2-digit',
  })} น.`;
}

export function VoucherListSkeleton() {
  return (
    <div className="shell inner vw-root" aria-busy="true" aria-label="กำลังโหลดวอยเชอร์ของฉัน">
      <div className="vw-header">
        <div className="vw-header-main">
          <div className="vw-skeleton vw-sk-icon" />
          <div className="vw-sk-titles">
            <div className="vw-skeleton vw-sk-line lg" />
            <div className="vw-skeleton vw-sk-line sm" />
          </div>
        </div>
      </div>
      <div className="vw-summary-grid">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="vw-skeleton vw-sk-summary" />
        ))}
      </div>
      <div className="vw-skeleton vw-sk-bar" />
      <div className="vw-cards-grid">
        {[0, 1, 2].map((i) => (
          <div key={i} className="vw-skeleton vw-sk-card" />
        ))}
      </div>
    </div>
  );
}

export function BuyerMyVouchers({ state }: { state: AppState }) {
  const [activeTab, setActiveTab] = useState<WalletTab>('received');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<WalletSortBy>('expiry_asc');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [pageSize, setPageSize] = useState(12);
  const [visibleCount, setVisibleCount] = useState(12);

  useEffect(() => {
    const syncWidth = () => {
      const nextSize = getPageSizeForWidth(window.innerWidth);
      setPageSize((prev) => {
        if (prev !== nextSize) {
          setVisibleCount(nextSize);
        }
        return nextSize;
      });
    };
    syncWidth();
    window.addEventListener('resize', syncWidth);
    return () => window.removeEventListener('resize', syncWidth);
  }, []);

  const myOrders = useMemo(
    () => state.orders.filter((o) => o.buyerId === state.me?.id),
    [state.orders, state.me?.id],
  );

  const hotelsById = useMemo(() => {
    const map = new Map<string, Hotel>();
    for (const hotel of state.hotels) {
      map.set(hotel.id, hotel);
    }
    return map;
  }, [state.hotels]);

  const counts = useMemo(() => getWalletCounts(myOrders), [myOrders]);

  const nearExpirySummary = useMemo(() => {
    let criticalVouchers = 0;
    let warningVouchers = 0;
    for (const order of myOrders) {
      if (getWalletTab(order) !== 'received') continue;
      const exp = getOrderVoucherExpiry(order);
      const remaining = getOrderUsageSummary(order).remainingCount;
      if (exp.severity === 'critical') criticalVouchers += remaining;
      else if (exp.severity === 'warning') warningVouchers += remaining;
    }
    return { criticalVouchers, warningVouchers, total: criticalVouchers + warningVouchers };
  }, [myOrders]);

  const tabOrders = useMemo(
    () => myOrders.filter((o) => getWalletTab(o) === activeTab),
    [myOrders, activeTab],
  );

  const filteredOrders = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const list = tabOrders.filter((order) => {
      if (typeFilter !== 'all' && order.snapshot.type !== typeFilter) return false;
      if (statusFilter !== 'all' && getWalletDisplayStatus(order).code !== statusFilter) return false;
      if (!matchesHotelQuery(order, hotelsById.get(order.snapshot.hotelId), needle)) return false;
      return true;
    });
    return sortWalletOrders(list, sortBy);
  }, [tabOrders, typeFilter, statusFilter, search, hotelsById, sortBy]);

  useEffect(() => {
    setVisibleCount(pageSize);
  }, [activeTab, search, typeFilter, statusFilter, sortBy, pageSize]);

  const shownOrders = filteredOrders.slice(0, visibleCount);
  const remainingCount = Math.max(0, filteredOrders.length - shownOrders.length);
  const totalFilteredVouchers = filteredOrders.reduce((sum, o) => sum + Number(o.quantity || 0), 0);

  function selectTab(nextTab: WalletTab) {
    setActiveTab(nextTab);
    setStatusFilter('all');
    setSortBy(nextTab === 'received' ? 'expiry_asc' : 'created_desc');
  }

  function resetFilters() {
    setSearch('');
    setTypeFilter('all');
    setStatusFilter('all');
    setSortBy(activeTab === 'received' ? 'expiry_asc' : 'created_desc');
  }

  const hasActiveFilter = Boolean(search.trim()) || typeFilter !== 'all' || statusFilter !== 'all';
  const meta = TAB_META[activeTab];

  return (
    <div className="shell inner vw-root">
      <header className="vw-header">
        <div className="vw-header-main">
          <div className="vw-wallet-badge" aria-hidden="true">
            <Icon name="wallet" size={24} />
          </div>
          <div>
            <h1>วอยเชอร์ของฉัน</h1>
            <p>จัดการวอยเชอร์และติดตามคำสั่งซื้อ</p>
          </div>
        </div>
        {state.config?.appEnv === 'production' ? null : <Demo />}
      </header>

      <section className="vw-summary-grid" aria-label="สรุปสถานะวอยเชอร์และคำสั่งซื้อ">
        <button
          type="button"
          className={`vw-summary-card tone-success ${activeTab === 'received' ? 'is-active' : ''}`}
          onClick={() => selectTab('received')}
          aria-pressed={activeTab === 'received'}
        >
          <span className="vw-summary-icon">
            <Icon name="ticket" size={20} />
          </span>
          <span className="vw-summary-text">
            <strong>{counts.receivedVouchers} ใบ</strong>
            <small>ได้รับแล้ว</small>
          </span>
        </button>

        <button
          type="button"
          className={`vw-summary-card tone-warning ${activeTab === 'pending_delivery' ? 'is-active' : ''}`}
          onClick={() => selectTab('pending_delivery')}
          aria-pressed={activeTab === 'pending_delivery'}
        >
          <span className="vw-summary-icon">
            <Icon name="truck" size={20} />
          </span>
          <span className="vw-summary-text">
            <strong>{counts.pendingDeliveryOrders} รายการ</strong>
            <small>รอรับวอยเชอร์</small>
          </span>
        </button>

        <button
          type="button"
          className={`vw-summary-card tone-info ${activeTab === 'pending_payment' ? 'is-active' : ''}`}
          onClick={() => selectTab('pending_payment')}
          aria-pressed={activeTab === 'pending_payment'}
        >
          <span className="vw-summary-icon">
            <Icon name="creditCard" size={20} />
          </span>
          <span className="vw-summary-text">
            <strong>{counts.pendingPaymentOrders} รายการ</strong>
            <small>รอชำระเงิน</small>
          </span>
        </button>

        <button
          type="button"
          className={`vw-summary-card tone-neutral ${activeTab === 'history' ? 'is-active' : ''}`}
          onClick={() => selectTab('history')}
          aria-pressed={activeTab === 'history'}
        >
          <span className="vw-summary-icon">
            <Icon name="history" size={20} />
          </span>
          <span className="vw-summary-text">
            <strong>{counts.historyOrders} รายการ</strong>
            <small>ประวัติ</small>
          </span>
        </button>
      </section>

      {activeTab === 'received' && nearExpirySummary.total > 0 ? (
        <div
          className={`vw-expiry-banner ${nearExpirySummary.criticalVouchers > 0 ? 'is-critical' : 'is-warning'}`}
          role="status"
        >
          <Icon name="alert" size={18} />
          <span>
            แจ้งเตือนใกล้หมดอายุภายใน 30 วัน:{' '}
            {nearExpirySummary.criticalVouchers > 0 ? (
              <strong>เหลือ 0–7 วัน จำนวน {nearExpirySummary.criticalVouchers} ใบ</strong>
            ) : null}
            {nearExpirySummary.criticalVouchers > 0 && nearExpirySummary.warningVouchers > 0 ? ' · ' : null}
            {nearExpirySummary.warningVouchers > 0 ? (
              <span>เหลือ 8–30 วัน จำนวน {nearExpirySummary.warningVouchers} ใบ</span>
            ) : null}
          </span>
        </div>
      ) : null}

      <nav className="vw-tabs" aria-label="หมวดหมู่วอยเชอร์">
        <button
          type="button"
          className={`vw-tab ${activeTab === 'received' ? 'is-active' : ''}`}
          onClick={() => selectTab('received')}
          aria-current={activeTab === 'received' ? 'page' : undefined}
        >
          ได้รับแล้ว ({counts.receivedVouchers} ใบ)
        </button>
        <button
          type="button"
          className={`vw-tab ${activeTab === 'pending_delivery' ? 'is-active' : ''}`}
          onClick={() => selectTab('pending_delivery')}
          aria-current={activeTab === 'pending_delivery' ? 'page' : undefined}
        >
          รอรับวอยเชอร์ ({counts.pendingDeliveryOrders})
        </button>
        <button
          type="button"
          className={`vw-tab ${activeTab === 'pending_payment' ? 'is-active' : ''}`}
          onClick={() => selectTab('pending_payment')}
          aria-current={activeTab === 'pending_payment' ? 'page' : undefined}
        >
          รอชำระเงิน ({counts.pendingPaymentOrders})
        </button>
        <button
          type="button"
          className={`vw-tab ${activeTab === 'history' ? 'is-active' : ''}`}
          onClick={() => selectTab('history')}
          aria-current={activeTab === 'history' ? 'page' : undefined}
        >
          ประวัติ ({counts.historyOrders})
        </button>
      </nav>

      <section className="vw-toolbar" aria-label="ค้นหาและตัวกรอง">
        <div className="vw-search-row">
          <label className="vw-search-input">
            <Icon name="search" size={18} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อโรงแรมหรือประเภทห้อง..."
              aria-label="ค้นหาชื่อโรงแรมหรือประเภทห้อง"
              maxLength={120}
            />
          </label>
          <button
            type="button"
            className={`vw-filter-toggle ${filtersOpen ? 'is-open' : ''}`}
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
          >
            <Icon name="sliders" size={18} />
            <span>ตัวกรอง</span>
          </button>
        </div>

        <div className={`vw-filter-controls ${filtersOpen ? 'is-open' : ''}`}>
          <label className="vw-select-wrap">
            <span className="vw-sr-only">ประเภทวอยเชอร์</span>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
              aria-label="ประเภทวอยเชอร์"
            >
              <option value="all">ประเภท: ทั้งหมด</option>
              <option value="digital">E-Voucher</option>
              <option value="paper">ฉบับกระดาษ</option>
            </select>
          </label>

          {meta.statuses.length > 0 ? (
            <label className="vw-select-wrap">
              <span className="vw-sr-only">สถานะ</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="สถานะคำสั่งซื้อ"
              >
                <option value="all">สถานะ: ทั้งหมด</option>
                {meta.statuses.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <label className="vw-select-wrap">
            <span className="vw-sr-only">เรียงลำดับ</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as WalletSortBy)}
              aria-label="เรียงลำดับ"
            >
              <option value="expiry_asc">เรียงตาม: วันหมดอายุ (ใกล้สุดก่อน)</option>
              <option value="created_desc">เรียงตาม: วันที่ซื้อล่าสุด</option>
              <option value="created_asc">เรียงตาม: วันที่ซื้อเก่าสุด</option>
            </select>
          </label>
        </div>
      </section>

      <div className="vw-section-head">
        <div>
          <h2>{meta.heading}</h2>
          <p className="vw-section-count">
            พบ {filteredOrders.length} รายการ · รวม {totalFilteredVouchers} ใบ
          </p>
        </div>
        {hasActiveFilter ? (
          <button type="button" className="vw-reset-link" onClick={resetFilters}>
            ล้างตัวกรอง
          </button>
        ) : null}
      </div>

      {shownOrders.length > 0 ? (
        <>
          <div className="vw-cards-grid">
            {shownOrders.map((order) => {
              const hotel = hotelsById.get(order.snapshot.hotelId);
              const hotelName = hotel?.name || order.snapshot.hotelId;
              const statusInfo = getWalletDisplayStatus(order);
              const usage = getOrderUsageSummary(order);
              const expiry = getOrderVoucherExpiry(order);
              const action = getActionSpec(order, activeTab);
              const isPaymentPending = order.status === 'reserved';
              const paymentDeadline = isPaymentPending ? formatPaymentDeadline(order.expiresAt) : '';

              return (
                <article key={order.id} className="vw-card">
                  <div className="vw-card-top">
                    <div className="vw-card-media">
                      {hotel?.img ? (
                        <img src={hotel.img} alt={hotelName} loading="lazy" />
                      ) : (
                        <div className="vw-card-media-fallback" aria-hidden="true">
                          <Icon name="building" size={24} />
                        </div>
                      )}
                      <span className="vw-type-chip on-media">{typeText(order.snapshot)}</span>
                    </div>

                    <div className="vw-card-body">
                      <div className="vw-card-badges">
                        <span className={`vw-status-pill tone-${statusInfo.tone}`}>
                          {statusInfo.label}
                        </span>
                        <span className="vw-type-chip inline">{typeText(order.snapshot)}</span>
                      </div>

                      <h3 className="vw-hotel-name">{hotelName}</h3>
                      <p className="vw-room-name">{order.snapshot.room}</p>

                      <div className="vw-meta-row">
                        <span>
                          <Icon name="moon" size={14} /> {order.snapshot.nights} คืน
                        </span>
                        <span>
                          <Icon name="users" size={14} /> {order.snapshot.guests} คน
                        </span>
                        <span className="vw-qty-pill">
                          <Icon name="ticket" size={14} />{' '}
                          {usage.partiallyUsed
                            ? `เหลือ ${usage.remainingCount} / ${usage.total} ใบ`
                            : `${order.quantity} ใบ`}
                        </span>
                      </div>

                      {order.snapshot.type === 'paper' && (order.delivery?.carrier || order.delivery?.tracking) ? (
                        <div className="vw-shipping-line">
                          <Icon name="truck" size={14} />
                          <span>
                            {[order.delivery.carrier, order.delivery.tracking].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                      ) : null}

                      {isPaymentPending && paymentDeadline ? (
                        <div className="vw-expiry-row is-payment">
                          <span className="vw-expiry-label">
                            <Icon name="clock" size={14} /> หมดเวลาชำระ
                          </span>
                          <span className="vw-expiry-date">{paymentDeadline}</span>
                        </div>
                      ) : expiry.earliestExpires ? (
                        <div className="vw-expiry-row">
                          <span className="vw-expiry-label">
                            <Icon name="calendar" size={14} />{' '}
                            {expiry.hasMultipleExpiryDates ? 'หมดอายุเร็วสุด (แยกตามล็อต)' : 'วันหมดอายุ'}
                          </span>
                          <span className="vw-expiry-value">
                            <span className="vw-expiry-date">{date(expiry.earliestExpires)}</span>
                            {activeTab === 'received' && expiry.daysRemaining !== null && expiry.severity === 'critical' ? (
                              <span className="vw-exp-badge critical">
                                {expiry.daysRemaining === 0 ? 'หมดอายุวันนี้' : `เหลือ ${expiry.daysRemaining} วัน`}
                              </span>
                            ) : null}
                            {activeTab === 'received' && expiry.daysRemaining !== null && expiry.severity === 'warning' ? (
                              <span className="vw-exp-badge warning">เหลือ {expiry.daysRemaining} วัน</span>
                            ) : null}
                            {statusInfo.code !== 'buyer_used' && expiry.severity === 'expired' ? (
                              <span className="vw-exp-badge expired">หมดอายุแล้ว</span>
                            ) : null}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="vw-card-foot">
                    <div className="vw-price-col">
                      <small>ยอดคำสั่งซื้อ</small>
                      <strong>{money(order.total)}</strong>
                    </div>
                    <Link href={`/orders/${encodeURIComponent(order.id)}`} className={`vw-action-btn ${action.variant}`}>
                      <span>{action.label}</span>
                      <Icon name="right" size={16} />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>

          {remainingCount > 0 ? (
            <div className="vw-load-more-wrap">
              <button
                type="button"
                className="vw-load-more-btn"
                onClick={() => setVisibleCount((c) => c + pageSize)}
              >
                <span>โหลดเพิ่มเติม (เหลืออีก {remainingCount} รายการ)</span>
                <Icon name="chevron" size={18} />
              </button>
            </div>
          ) : null}
        </>
      ) : hasActiveFilter ? (
        <div className="vw-empty-card">
          <Icon name="search" size={32} />
          <h3>ไม่พบวอยเชอร์ที่ตรงกับเงื่อนไข</h3>
          <p>ลองเปลี่ยนคำค้นหา ประเภทวอยเชอร์ หรือสถานะเพื่อดูรายการอื่น</p>
          <button type="button" className="blue-button" onClick={resetFilters}>
            ล้างตัวกรองทั้งหมด
          </button>
        </div>
      ) : (
        <div className="vw-empty-card">
          <Icon name="ticket" size={32} />
          <h3>{meta.emptyTitle}</h3>
          <p>{meta.emptyBody}</p>
          <Link href="/hotels" className="blue-button">
            เลือกชมวอยเชอร์โรงแรม
          </Link>
        </div>
      )}
    </div>
  );
}
