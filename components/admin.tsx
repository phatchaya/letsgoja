'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { BrandHome } from './brand';
import { AppState, AuthNeeded, Empty, Icon, Mutate, money } from './ui';
import type { AdminSection } from './admin-helpers';
import { AdminDashboard } from './admin-dashboard';
import { AdminOrders } from './admin-orders';
import { AdminAgencies } from './admin-agencies';
import { AdminVouchers } from './admin-vouchers';
import { AdminHotels } from './admin-hotels';
import { AdminStock } from './admin-stock';
import { AdminBuyers } from './admin-buyers';
import { AdminFinance } from './admin-finance';
import { AdminDisputes } from './admin-disputes';
import { AdminReports } from './admin-reports';
import { AdminAudit } from './admin-audit';
import { AdminSettings } from './admin-settings';

export function Admin({
    state,
    mutate,
    onLogout,
}: {
    state: AppState;
    mutate: Mutate;
    onLogout?: () => Promise<void> | void;
}) {
    const [section, setSection] = useState<AdminSection>('dashboard');
    const [navOpts, setNavOpts] = useState<{ statusFilter?: string; search?: string; targetId?: string }>({});
    const [globalSearch, setGlobalSearch] = useState('');
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [showNotices, setShowNotices] = useState(false);
    const [showHelp, setShowHelp] = useState(false);
    const [showProfileMenu, setShowProfileMenu] = useState(false);

    if (!state.me) return <div className="shell inner"><AuthNeeded path="/admin" /></div>;
    if (state.me.role !== 'admin') {
        return <div className="shell inner"><Empty title="หน้านี้สำหรับเจ้าหน้าที่" body="บัญชีของคุณไม่มีสิทธิ์เข้าถึงงานแอดมิน" href="/profile" label="กลับโปรไฟล์" /></div>;
    }

    const pendingSlips = useMemo(() => state.orders.filter(o => o.status === 'payment_review'), [state.orders]);
    const pendingVouchers = useMemo(() => state.offers.filter(o => o.status === 'pending' || (o.status === 'draft' && (o.draftData?.requestedHotel || o.draftData?.requestedRoom))), [state.offers]);
    const pendingAgencies = useMemo(() => state.stores.filter(s => s.status !== 'approved'), [state.stores]);
    const openDisputes = useMemo(() => state.cases.filter(c => c.status === 'open'), [state.cases]);
    const pendingBanks = state.admin?.pendingBanks ?? [];
    const pendingWithdrawals = state.admin?.pendingWithdrawals ?? [];
    const hotelNameById = useMemo(() => new Map(state.hotels.map(h => [h.id, h.thai || h.name])), [state.hotels]);
    const orderById = useMemo(() => new Map(state.orders.map(o => [o.id, o])), [state.orders]);

    const badges = useMemo(() => ({
        orders: pendingSlips.length,
        vouchers: pendingVouchers.length,
        agencies: pendingAgencies.length,
        disputes: openDisputes.length,
        finance: pendingBanks.length + pendingWithdrawals.length,
    }), [pendingSlips.length, pendingVouchers.length, pendingAgencies.length, openDisputes.length, pendingBanks.length, pendingWithdrawals.length]);

    const actionableFeed = useMemo(() => {
        const items: {
            key: string;
            source: 'ผู้ซื้อ' | 'ผู้ขาย';
            title: string;
            sub: string;
            section: AdminSection;
            statusFilter: string;
            targetId: string;
            search?: string;
            time: number;
        }[] = [];
        for (const o of pendingSlips) {
            items.push({
                key: 'slip-' + o.id,
                source: 'ผู้ซื้อ',
                title: `ตรวจสลิปโอนเงิน #${o.id.slice(0, 12)}`,
                sub: `${o.buyerName || 'ผู้ซื้อ'} · ${money(o.total)}`,
                section: 'orders',
                statusFilter: 'payment_review',
                targetId: o.id,
                search: o.id,
                time: new Date(o.createdAt).getTime() || 0,
            });
        }
        for (const v of pendingVouchers) {
            const isReq = v.status === 'draft';
            const hotelTitle = isReq ? String(v.draftData?.requestedHotel || 'คำขอเพิ่มโรงแรม/ห้อง') : (hotelNameById.get(v.hotelId) || v.hotelId);
            items.push({
                key: 'vch-' + v.id,
                source: 'ผู้ขาย',
                title: isReq ? `คำขอโรงแรม/ห้อง: ${hotelTitle}` : `ตรวจวอยเชอร์: ${hotelTitle}`,
                sub: `${v.room || String(v.draftData?.room || '—')} · ${v.storeName || v.storeId}`,
                section: 'vouchers',
                statusFilter: 'pending',
                targetId: v.id,
                time: new Date(v.createdAt || 0).getTime() || 0,
            });
        }
        for (const b of pendingBanks) {
            items.push({
                key: 'bank-' + b.id,
                source: 'ผู้ขาย',
                title: `ตรวจบัญชีธนาคาร: ${b.storeName}`,
                sub: `${b.bankCode} · ${b.accountNumberMasked}`,
                section: 'finance',
                statusFilter: 'banks',
                targetId: b.id,
                time: new Date(b.updatedAt).getTime() || 0,
            });
        }
        for (const w of pendingWithdrawals) {
            items.push({
                key: 'wd-' + w.id,
                source: 'ผู้ขาย',
                title: `คำขอถอนเงิน ${w.referenceNo}`,
                sub: `${w.storeName} · ${money(w.netAmount)} (${w.status})`,
                section: 'finance',
                statusFilter: 'withdrawals',
                targetId: w.id,
                time: new Date(w.createdAt).getTime() || 0,
            });
        }
        for (const s of pendingAgencies) {
            items.push({
                key: 'ag-' + s.id,
                source: 'ผู้ขาย',
                title: `อนุมัติเอเจนซี่: ${s.name}`,
                sub: `สถานะ ${s.status}`,
                section: 'agencies',
                statusFilter: 'pending',
                targetId: s.id,
                time: 0,
            });
        }
        for (const c of openDisputes) {
            const o = orderById.get(c.orderId);
            items.push({
                key: 'case-' + c.id,
                source: 'ผู้ซื้อ',
                title: `ข้อร้องเรียน #${c.orderId.slice(0, 12)}`,
                sub: `${c.reason.slice(0, 48)}${o ? ` · ${money(o.total)}` : ''}`,
                section: 'disputes',
                statusFilter: 'open',
                targetId: c.orderId,
                time: new Date(c.createdAt).getTime() || 0,
            });
        }
        return items.sort((a, b) => b.time - a.time);
    }, [pendingSlips, pendingVouchers, pendingBanks, pendingWithdrawals, pendingAgencies, openDisputes, hotelNameById, orderById]);

    function navigate(next: AdminSection, opts: { statusFilter?: string; search?: string; targetId?: string } = {}) {
        setSection(next);
        setNavOpts(opts);
        setDrawerOpen(false);
    }

    function handleGlobalSearchSubmit(e: React.FormEvent) {
        e.preventDefault();
        const q = globalSearch.trim();
        if (!q) return;
        const ql = q.toLowerCase();
        const orderHit = state.orders.find(o => o.id.toLowerCase().includes(ql));
        if (orderHit || ql.startsWith('#lgj') || ql.startsWith('lgj-')) {
            navigate('orders', { search: q, targetId: orderHit?.id });
            return;
        }
        const offerHit = state.offers.find(o => o.id.toLowerCase().includes(ql));
        if (offerHit || ql.startsWith('vch-')) {
            navigate('vouchers', { targetId: offerHit?.id, statusFilter: offerHit?.status === 'pending' ? 'pending' : 'approved' });
            return;
        }
        const storeHit = state.stores.find(s => s.name.toLowerCase().includes(ql));
        if (storeHit) {
            navigate('agencies');
            return;
        }
        navigate('orders', { search: q });
    }

    const menuItems: { key: AdminSection; label: string; icon: string; badge?: number; sub?: { label: string; status: string }[] }[] = [
        { key: 'dashboard', label: 'แดชบอร์ด', icon: 'home' },
        { key: 'orders', label: 'จัดการคำสั่งซื้อ', icon: 'bag', badge: badges.orders },
        {
            key: 'vouchers',
            label: 'ตรวจสอบวอยเชอร์',
            icon: 'ticket',
            badge: badges.vouchers,
            sub: [
                { label: 'รอตรวจสอบ', status: 'pending' },
                { label: 'อนุมัติแล้ว', status: 'approved' },
                { label: 'ไม่ผ่าน', status: 'rejected' },
            ],
        },
        { key: 'agencies', label: 'จัดการเอเจนซี่', icon: 'shop', badge: badges.agencies },
        { key: 'hotels', label: 'โรงแรมและห้องพัก', icon: 'building' },
        { key: 'stock', label: 'สต็อกและคลัง', icon: 'layers' },
        { key: 'buyers', label: 'จัดการผู้ซื้อ', icon: 'users' },
        { key: 'finance', label: 'การเงินและค่าธรรมเนียม', icon: 'creditCard', badge: badges.finance },
        { key: 'disputes', label: 'ข้อร้องเรียนและปัญหา', icon: 'headphones', badge: badges.disputes },
        { key: 'reports', label: 'รายงานและสถิติ', icon: 'chart' },
        { key: 'audit', label: 'ประวัติการดำเนินการ', icon: 'history' },
        { key: 'settings', label: 'ตั้งค่าระบบ', icon: 'settings' },
    ];

    const totalNotices = badges.orders + badges.vouchers + badges.agencies + badges.disputes + badges.finance;

    return (
        <div className="admin-app">
            {drawerOpen && <div className="admin-sidebar-backdrop" onClick={() => setDrawerOpen(false)} />}
            <aside className={`admin-sidebar ${drawerOpen ? 'is-open' : ''}`} aria-label="เมนูศูนย์จัดการแอดมิน">
                <div className="admin-sidebar-brand">
                    <BrandHome surface="dark" />
                    <div className="admin-brand-sub">
                        <strong>ศูนย์จัดการแอดมิน</strong>
                        <small>ADMIN CENTER</small>
                    </div>
                </div>
                <nav className="admin-nav">
                    {menuItems.map(item => {
                        const active = section === item.key;
                        return (
                            <div key={item.key} className="admin-nav-group">
                                <button
                                    type="button"
                                    className={`admin-nav-item ${active ? 'is-active' : ''}`}
                                    onClick={() => navigate(item.key)}
                                >
                                    <span className="admin-nav-left">
                                        <Icon name={item.icon} size={18} />
                                        <span>{item.label}</span>
                                    </span>
                                    {item.badge ? <span className="admin-nav-badge">{item.badge}</span> : null}
                                </button>
                                {active && item.sub && (
                                    <div className="admin-nav-sub">
                                        {item.sub.map(s => (
                                            <button
                                                key={s.status}
                                                type="button"
                                                className={navOpts.statusFilter === s.status || (!navOpts.statusFilter && s.status === 'pending') ? 'is-current' : ''}
                                                onClick={() => navigate('vouchers', { statusFilter: s.status })}
                                            >
                                                &bull; {s.label}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </nav>
                <div className="admin-sidebar-foot">
                    <Link href="/hotels" className="admin-nav-item">
                        <span className="admin-nav-left"><Icon name="externalLink" size={17} /><span>กลับหน้าเว็บผู้ซื้อ</span></span>
                    </Link>
                </div>
            </aside>

            <div className="admin-workspace">
                <header className="admin-topbar">
                    <div className="admin-topbar-left">
                        <button type="button" className="admin-mobile-menu" onClick={() => setDrawerOpen(v => !v)} aria-label="เปิดเมนูแอดมิน">
                            <Icon name="menu" size={20} />
                        </button>
                        <form className="admin-global-search" onSubmit={handleGlobalSearchSubmit}>
                            <Icon name="search" size={16} />
                            <input
                                type="search"
                                value={globalSearch}
                                onChange={e => setGlobalSearch(e.target.value)}
                                placeholder="ค้นหา Order, วอยเชอร์, เอเจนซี่, โรงแรม..."
                            />
                        </form>
                    </div>
                    <div className="admin-topbar-right">
                        <div className="admin-popover-wrap">
                            <button type="button" className="admin-top-icon-btn" onClick={() => { setShowNotices(v => !v); setShowProfileMenu(false); }} aria-label="การแจ้งเตือน">
                                <Icon name="bell" size={19} />
                                {totalNotices > 0 && <span className="admin-top-badge">{totalNotices}</span>}
                            </button>
                            {showNotices && (
                                <div className="admin-popover admin-popover-wide">
                                    <div className="admin-row-between"><strong>งานที่รอแอดมินตรวจสอบ ({totalNotices})</strong><button type="button" className="admin-icon-btn" onClick={() => setShowNotices(false)}><Icon name="close" size={15} /></button></div>
                                    <button type="button" className="admin-pop-item" onClick={() => { setShowNotices(false); navigate('orders', { statusFilter: 'payment_review' }); }}>
                                        <span>สลิปโอนเงินรอตรวจสอบ (ผู้ซื้อ)</span><b>{badges.orders}</b>
                                    </button>
                                    <button type="button" className="admin-pop-item" onClick={() => { setShowNotices(false); navigate('vouchers', { statusFilter: 'pending' }); }}>
                                        <span>วอยเชอร์ / คำขอโรงแรมรอตรวจ (ผู้ขาย)</span><b>{badges.vouchers}</b>
                                    </button>
                                    <button type="button" className="admin-pop-item" onClick={() => { setShowNotices(false); navigate('finance', { statusFilter: 'banks' }); }}>
                                        <span>บัญชีธนาคาร Agency รอตรวจสอบ (ผู้ขาย)</span><b>{pendingBanks.length}</b>
                                    </button>
                                    <button type="button" className="admin-pop-item" onClick={() => { setShowNotices(false); navigate('finance', { statusFilter: 'withdrawals' }); }}>
                                        <span>คำขอถอนเงิน Agency รอดำเนินการ (ผู้ขาย)</span><b>{pendingWithdrawals.length}</b>
                                    </button>
                                    <button type="button" className="admin-pop-item" onClick={() => { setShowNotices(false); navigate('agencies', { statusFilter: 'pending' }); }}>
                                        <span>เอเจนซี่รออนุมัติ (ผู้ขาย)</span><b>{badges.agencies}</b>
                                    </button>
                                    <button type="button" className="admin-pop-item" onClick={() => { setShowNotices(false); navigate('disputes', { statusFilter: 'open' }); }}>
                                        <span>ข้อร้องเรียนค้างอยู่ (ผู้ซื้อ)</span><b>{badges.disputes}</b>
                                    </button>
                                    {actionableFeed.length > 0 && (
                                        <>
                                            <div className="admin-pop-section-title">กดรายการเพื่อเปิดตรวจสอบทันที</div>
                                            <div className="admin-pop-feed">
                                                {actionableFeed.map(item => (
                                                    <button
                                                        key={item.key}
                                                        type="button"
                                                        className="admin-pop-feed-item"
                                                        onClick={() => {
                                                            setShowNotices(false);
                                                            navigate(item.section, {
                                                                statusFilter: item.statusFilter,
                                                                targetId: item.targetId,
                                                                search: item.search,
                                                            });
                                                        }}
                                                    >
                                                        <div className="admin-pop-feed-top">
                                                            <span className={`admin-pop-tag ${item.source === 'ผู้ซื้อ' ? 'is-buyer' : 'is-seller'}`}>{item.source}</span>
                                                            <strong>{item.title}</strong>
                                                        </div>
                                                        <small className="admin-muted">{item.sub}</small>
                                                    </button>
                                                ))}
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>

                        <button type="button" className="admin-top-icon-btn" onClick={() => setShowHelp(true)} aria-label="ขอบเขตและคู่มือแอดมิน">
                            <Icon name="help" size={19} />
                        </button>

                        <div className="admin-popover-wrap">
                            <button type="button" className="admin-profile-btn" onClick={() => { setShowProfileMenu(v => !v); setShowNotices(false); }}>
                                <span className="admin-avatar">{state.me.name.slice(0, 1).toUpperCase()}</span>
                                <span>{state.me.name}</span>
                                <Icon name="chevron" size={15} />
                            </button>
                            {showProfileMenu && (
                                <div className="admin-popover">
                                    <div className="admin-pop-head">
                                        <strong>{state.me.name}</strong>
                                        <small className="admin-muted">{state.me.email}</small>
                                    </div>
                                    <Link href="/profile" className="admin-pop-item">โปรไฟล์บัญชี</Link>
                                    <Link href="/hotels" className="admin-pop-item">หน้าเว็บผู้ซื้อ</Link>
                                    {onLogout && (
                                        <button type="button" className="admin-pop-item is-danger" onClick={() => void onLogout()}>
                                            <span>ออกจากระบบ</span>
                                            <Icon name="logout" size={15} />
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                <main className="admin-main" id="content" tabIndex={-1}>
                    {section === 'dashboard' && <AdminDashboard state={state} onNavigate={navigate} />}
                    {section === 'orders' && (
                        <AdminOrders
                            state={state}
                            mutate={mutate}
                            initialStatus={navOpts.statusFilter}
                            initialSearch={navOpts.search}
                            initialTargetId={navOpts.targetId}
                            onOpenCase={orderId => navigate('disputes', { statusFilter: 'open', targetId: orderId })}
                        />
                    )}
                    {section === 'agencies' && <AdminAgencies state={state} mutate={mutate} initialStatus={navOpts.statusFilter} initialTargetId={navOpts.targetId} />}
                    {section === 'vouchers' && <AdminVouchers state={state} mutate={mutate} initialStatus={navOpts.statusFilter} initialTargetId={navOpts.targetId} />}
                    {section === 'hotels' && <AdminHotels state={state} mutate={mutate} />}
                    {section === 'stock' && <AdminStock state={state} />}
                    {section === 'buyers' && <AdminBuyers state={state} />}
                    {section === 'finance' && <AdminFinance state={state} mutate={mutate} initialStatus={navOpts.statusFilter} initialTargetId={navOpts.targetId} />}
                    {section === 'disputes' && <AdminDisputes state={state} mutate={mutate} initialStatus={navOpts.statusFilter} initialTargetId={navOpts.targetId} />}
                    {section === 'reports' && <AdminReports state={state} />}
                    {section === 'audit' && <AdminAudit state={state} />}
                    {section === 'settings' && <AdminSettings state={state} mutate={mutate} />}
                </main>
            </div>

            {showHelp && (
                <div className="admin-drawer-backdrop" onClick={() => setShowHelp(false)}>
                    <div className="admin-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label="ขอบเขตหน้าที่แอดมิน">
                        <div className="admin-row-between">
                            <h3><Icon name="shieldAlert" size={18} /> ขอบเขตการทำงานและสิทธิ์ของแอดมิน</h3>
                            <button type="button" className="admin-icon-btn" onClick={() => setShowHelp(false)}><Icon name="close" size={18} /></button>
                        </div>
                        <ul className="admin-help-list">
                            <li>แอดมินตรวจสอบยอดโอน อนุมัติเอเจนซี่ อนุมัติรายการวอยเชอร์ จัดการข้อมูลกลางโรงแรม และแก้ไขข้อร้องเรียน</li>
                            <li>ห้ามเลือกเลข Voucher No. หรือกดส่งวอยเชอร์แทนเอเจนซี่ผู้ขาย</li>
                            <li>ห้ามเพิ่มหรือตัดสต็อกแทนเอเจนซี่ และห้ามแก้ราคาขายหรือต้นทุนโดยพลการ</li>
                            <li>ห้ามยืนยันรับวอยเชอร์แทนผู้ซื้อ และห้ามแก้ไขหรือลบประวัติการดำเนินการ (Audit Log)</li>
                        </ul>
                    </div>
                </div>
            )}
        </div>
    );
}
