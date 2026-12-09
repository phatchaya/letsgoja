'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppState, Field, Head, AuthNeeded, safeReturn, Icon, Demo, date, money } from './ui';
import { getWalletCounts } from '../lib/voucher-wallet';
import { formatThaiAddress, parseThaiAddress } from '../lib/thai-address';
type AccountProps = {
    state: AppState;
    refresh: () => Promise<void>;
    request: (url: string, input: Record<string, unknown>) => Promise<any>;
};
export function AuthForm({ register = false, state, refresh, request }: AccountProps & {
    register?: boolean;
}) { const router = useRouter(); const [error, setError] = useState(''), [busy, setBusy] = useState(false), [loginMode,setLoginMode]=useState<'buyer'|'partner'>('buyer'); return <div className="auth-wrap"><div className="auth-story"><span className="lead-kicker">LET&apos;S GO TO YOUR NEXT TRIP</span><h1>ทริปที่ดี<br />เริ่มจากที่พักที่ใช่</h1><p>เข้าบัญชีเพื่อเก็บวอยเชอร์ ติดตามการส่งมอบ และเริ่มทริปถัดไปของคุณ</p><div className="auth-perks"><p><Icon name="shield"/> พักเงินจนกว่าจะยืนยันรับ</p><p><Icon name="ticket"/> วอยเชอร์ของคุณอยู่ในบัญชีเดียว</p><p><Icon name="users"/> เลือกร้านและอ่านรีวิวก่อนซื้อ</p></div></div><section className="auth-panel"><Head title={register ? 'สร้างบัญชีของคุณ' : 'ยินดีต้อนรับกลับมา'} body={register ? 'สมัครเป็นผู้ซื้อ' : 'เข้าบัญชี Let’s Go Ja เพื่อเดินทางต่อ'}/>{!register&&<div className="tabs" aria-label="ประเภทการเข้าสู่ระบบ"><button type="button" className={loginMode==='buyer'?'active':''} aria-pressed={loginMode==='buyer'} onClick={()=>setLoginMode('buyer')}>ผู้ซื้อ</button><button type="button" className={loginMode==='partner'?'active':''} aria-pressed={loginMode==='partner'} onClick={()=>setLoginMode('partner')}>พาร์ตเนอร์</button></div>}<form className="stack" onSubmit={async (e) => { e.preventDefault(); setError(''); setBusy(true); const f = new FormData(e.currentTarget); try {
    const res = await request('/api/auth', { action: register ? 'register' : 'login', email: f.get('email'), password: f.get('password'), name: f.get('name'), ...(!register ? { loginMode } : {}) });
    await refresh();
    router.push(res?.me?.role === 'admin' ? '/admin' : !register && loginMode==='partner' ? '/merchant' : safeReturn(new URLSearchParams(window.location.search).get('returnTo')));
}
catch (err) {
    setError((err as Error).message);
}
finally {
    setBusy(false);
} }}>{register ? <Field label="ชื่อที่แสดง"><input name="name" autoComplete="name" maxLength={80} required/></Field> : null}<Field label="อีเมล"><input name="email" type="email" autoComplete="email" required placeholder="you@example.com"/></Field><Field label="รหัสผ่าน"><input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={10} maxLength={128} required placeholder={register ? 'อย่างน้อย 10 ตัวอักษร' : 'รหัสผ่านของคุณ'}/></Field>{error ? <p className="error" role="alert">{error}</p> : null}<button className="blue-button" disabled={busy}>{busy ? 'กำลังดำเนินการ…' : register ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}</button></form><div className="auth-separator">หรือ</div><Link className="line-button" href={'/line?returnTo=' + encodeURIComponent(typeof window !== 'undefined' ? safeReturn(new URLSearchParams(window.location.search).get('returnTo')) : '/hotels')}>เข้าสู่ระบบ / เชื่อมบัญชีด้วย LINE</Link><p className="auth-switch">{register ? 'มีบัญชีแล้ว?' : 'ยังไม่มีบัญชี?'} <Link href={(register ? '/login' : '/register') + (typeof window !== 'undefined' ? window.location.search : '')}>{register ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก'}</Link></p>{state.config?.appEnv === 'local' ? <details className="demo-accounts"><summary>บัญชีสำหรับทดลองในเครื่อง</summary><p>รหัสผ่านทุกบัญชี <code>LetsGoJa!2026</code></p><p>ผู้ซื้อ <code>buyer@letsgoja.test</code></p><p>ผู้ขาย <code>seller@letsgoja.test</code></p><p>แอดมิน <code>admin@letsgoja.test</code></p></details> : null}{state.me ? <p className="notice">กำลังเข้าบัญชี {state.me.email}</p> : null}</section></div>; }
function formatLastLogin(value?: string): string {
    if (!value) return '';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return '';
    const dayPart = parsed.toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Bangkok',
    });
    const timePart = parsed.toLocaleTimeString('th-TH', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Bangkok',
    });
    return `${dayPart} เวลา ${timePart} น.`;
}

export function Profile({ state, refresh, request }: AccountProps) {
    const router = useRouter();
    const [activeView, setActiveView] = useState<'profile' | 'notifications'>('profile');
    const [editing, setEditing] = useState(false);
    const [focusTarget, setFocusTarget] = useState<'name' | 'avatar' | 'phone' | null>(null);
    const [personalOpen, setPersonalOpen] = useState(false);
    const [securityOpen, setSecurityOpen] = useState(false);
    const [noticesOpen, setNoticesOpen] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const nameRef = useRef<HTMLInputElement>(null);
    const avatarRef = useRef<HTMLInputElement>(null);
    const phoneRef = useRef<HTMLInputElement>(null);

    const me = state.me;

    const { walletCounts, totalOrders, savedCount, refundedTotal } = useMemo(() => {
        if (!me) {
            return {
                walletCounts: { receivedVouchers: 0, receivedOrders: 0, pendingDeliveryOrders: 0, pendingPaymentOrders: 0, historyOrders: 0 },
                totalOrders: 0,
                savedCount: 0,
                refundedTotal: 0,
            };
        }
        const orders = state.orders.filter((o) => o.buyerId === me.id);
        const counts = getWalletCounts(orders);
        const saved = state.favorites.filter((id) => state.hotels.some((h) => h.id === id)).length;
        const refunded = orders.filter((o) => o.status === 'refunded').reduce((sum, o) => sum + (o.total || 0), 0);
        return {
            walletCounts: counts,
            totalOrders: orders.length,
            savedCount: saved,
            refundedTotal: refunded,
        };
    }, [me, state.orders, state.favorites, state.hotels]);

    useEffect(() => {
        if (!editing || !focusTarget) return;
        const targetMap = { name: nameRef.current, avatar: avatarRef.current, phone: phoneRef.current };
        const el = targetMap[focusTarget];
        if (el) {
            el.focus();
            el.select?.();
        }
        setFocusTarget(null);
    }, [editing, focusTarget]);

    const addressParts = useMemo(() => parseThaiAddress(me?.address), [me?.address]);

    if (!me) {
        return <div className="shell inner"><AuthNeeded path="/profile" /></div>;
    }

    const notifications = state.notifications;
    const memberSince = me.created_at ? date(me.created_at) : null;
    const lastLoginLabel = formatLastLogin(me.last_login_at);
    const avatarText = me.avatar || me.name.slice(0, 2);

    function openEdit(target: 'name' | 'avatar' | 'phone' = 'name') {
        setActiveView('profile');
        setPersonalOpen(true);
        setEditing(true);
        setFocusTarget(target);
        setMessage('');
        setError('');
    }

    function scrollToSettings() {
        setActiveView('profile');
        requestAnimationFrame(() => {
            document.getElementById('bp-settings')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    }

    async function handleLogout() {
        setBusy(true);
        setError('');
        try {
            await request('/api/auth', { action: 'logout' });
            await refresh();
            router.push('/hotels');
        } catch (err) {
            setError((err as Error).message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="shell inner bp-shell">
            <aside className="bp-sidebar" aria-label="เมนูบัญชีของฉัน">
                <div className="bp-sidebar-title">
                    <Icon name="user" size={20} />
                    <span>บัญชีของฉัน</span>
                </div>
                <nav className="bp-sidebar-nav">
                    <button
                        type="button"
                        className={`bp-nav-item ${activeView === 'profile' ? 'is-active' : ''}`}
                        onClick={() => setActiveView('profile')}
                    >
                        <Icon name="home" size={18} />
                        <span>โปรไฟล์ของฉัน</span>
                    </button>
                    <Link href="/me/vouchers" className="bp-nav-item">
                        <Icon name="ticket" size={18} />
                        <span>วอยเชอร์ของฉัน</span>
                        {walletCounts.receivedVouchers > 0 ? (
                            <span className="bp-nav-badge">{walletCounts.receivedVouchers}</span>
                        ) : null}
                    </Link>
                    <Link href="/me/vouchers" className="bp-nav-item">
                        <Icon name="fileText" size={18} />
                        <span>คำสั่งซื้อของฉัน</span>
                    </Link>
                    <Link href="/saved" className="bp-nav-item">
                        <Icon name="heart" size={18} />
                        <span>ที่บันทึกไว้</span>
                    </Link>
                    <button
                        type="button"
                        className={`bp-nav-item ${activeView === 'notifications' ? 'is-active' : ''}`}
                        onClick={() => setActiveView('notifications')}
                    >
                        <Icon name="bell" size={18} />
                        <span>การแจ้งเตือน</span>
                        {notifications.length > 0 ? (
                            <span className="bp-nav-badge">{notifications.length}</span>
                        ) : null}
                    </button>
                    <button type="button" className="bp-nav-item" onClick={scrollToSettings}>
                        <Icon name="settings" size={18} />
                        <span>ตั้งค่าบัญชีและความปลอดภัย</span>
                    </button>
                </nav>
                <div className="bp-sidebar-divider" />
                <button type="button" className="bp-nav-item bp-nav-logout" onClick={handleLogout} disabled={busy}>
                    <Icon name="logout" size={18} />
                    <span>ออกจากระบบ</span>
                </button>
            </aside>

            <div className="bp-main">
                <nav className="bp-tablet-nav" aria-label="เมนูบัญชีของฉัน">
                    <button
                        type="button"
                        className={`bp-tablet-pill ${activeView === 'profile' ? 'is-active' : ''}`}
                        onClick={() => setActiveView('profile')}
                    >
                        <Icon name="home" size={16} />
                        <span>โปรไฟล์</span>
                    </button>
                    <Link href="/me/vouchers" className="bp-tablet-pill">
                        <Icon name="ticket" size={16} />
                        <span>วอยเชอร์ ({walletCounts.receivedVouchers})</span>
                    </Link>
                    <Link href="/saved" className="bp-tablet-pill">
                        <Icon name="heart" size={16} />
                        <span>ที่บันทึกไว้ ({savedCount})</span>
                    </Link>
                    <button
                        type="button"
                        className={`bp-tablet-pill ${activeView === 'notifications' ? 'is-active' : ''}`}
                        onClick={() => setActiveView('notifications')}
                    >
                        <Icon name="bell" size={16} />
                        <span>แจ้งเตือน{notifications.length > 0 ? ` (${notifications.length})` : ''}</span>
                    </button>
                    <button type="button" className="bp-tablet-pill" onClick={scrollToSettings}>
                        <Icon name="settings" size={16} />
                        <span>ตั้งค่า</span>
                    </button>
                    <button type="button" className="bp-tablet-pill bp-tablet-logout" onClick={handleLogout} disabled={busy}>
                        <Icon name="logout" size={16} />
                        <span>ออกจากระบบ</span>
                    </button>
                </nav>

                <header className="bp-page-head">
                    <h1>โปรไฟล์ของฉัน</h1>
                    <p>จัดการข้อมูลส่วนตัว การติดต่อ และการตั้งค่าบัญชีของคุณ</p>
                </header>

                {activeView === 'notifications' ? (
                    <section className="bp-card bp-notices-panel">
                        <div className="bp-card-head">
                            <div className="bp-card-title">
                                <Icon name="bell" size={19} />
                                <h2>การแจ้งเตือน</h2>
                            </div>
                            <button
                                type="button"
                                className="bp-edit-btn"
                                onClick={() => setActiveView('profile')}
                            >
                                <span>กลับไปโปรไฟล์ของฉัน</span>
                            </button>
                        </div>
                        {notifications.length > 0 ? (
                            <div className="bp-notice-list">
                                {notifications.map((n) => (
                                    <div key={n.id} className="bp-notice-item">
                                        <div>
                                            <p className="bp-notice-msg">{n.message || n.title || 'แจ้งเตือนจากระบบ'}</p>
                                            <small className="bp-notice-date">{date(n.createdAt)}</small>
                                        </div>
                                        {n.orderId ? (
                                            <Link href={`/orders/${n.orderId}`} className="bp-notice-link">
                                                ดูคำสั่งซื้อ
                                                <Icon name="right" size={14} />
                                            </Link>
                                        ) : null}
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="bp-empty-text">ยังไม่มีการแจ้งเตือนใหม่</p>
                        )}
                    </section>
                ) : (
                    <>
                        <section className="bp-hero-card" aria-label="ข้อมูลสมาชิก">
                            <div className="bp-hero-identity">
                                <div className="bp-avatar-wrap">
                                    <span className="bp-avatar" aria-hidden="true">{avatarText}</span>
                                    <button
                                        type="button"
                                        className="bp-avatar-edit"
                                        aria-label="แก้ไขรูปย่อโปรไฟล์"
                                        onClick={() => openEdit('avatar')}
                                    >
                                        <Icon name="camera" size={14} />
                                    </button>
                                </div>
                                <div className="bp-identity-text">
                                    <h2>{me.name}</h2>
                                    <div className="bp-contact-row">
                                        <Icon name="mail" size={15} />
                                        <span className="bp-contact-value">{me.email}</span>
                                    </div>
                                    <div className="bp-contact-row">
                                        <Icon name="phone" size={15} />
                                        <span className="bp-contact-value">
                                            {me.phone || 'ยังไม่ได้ระบุเบอร์โทรศัพท์'}
                                        </span>
                                        {me.phone ? (
                                            <span className="bp-verified-pill">
                                                <Icon name="checkCircle" size={13} />
                                                <span>ระบุแล้ว</span>
                                            </span>
                                        ) : null}
                                    </div>
                                </div>
                            </div>
                            <div className="bp-member-box">
                                <span className="bp-tier-pill">
                                    <Icon name="crown" size={16} />
                                    <span>สมาชิกทั่วไป</span>
                                </span>
                                <span className="bp-member-since">
                                    {memberSince ? `เป็นสมาชิกตั้งแต่ ${memberSince}` : 'บัญชีสมาชิก LetsGoJa'}
                                </span>
                            </div>
                        </section>

                        <section className="bp-summary" aria-label="สรุปบัญชี">
                            <Link href="/me/vouchers" className="bp-summary-item">
                                <span className="bp-summary-icon">
                                    <Icon name="ticket" size={20} />
                                </span>
                                <span className="bp-summary-meta">
                                    <strong>{walletCounts.receivedVouchers} ใบ</strong>
                                    <small>วอยเชอร์ของฉัน</small>
                                </span>
                            </Link>
                            <Link href="/me/vouchers" className="bp-summary-item">
                                <span className="bp-summary-icon">
                                    <Icon name="bag" size={20} />
                                </span>
                                <span className="bp-summary-meta">
                                    <strong>{totalOrders} รายการ</strong>
                                    <small>คำสั่งซื้อทั้งหมด</small>
                                </span>
                            </Link>
                            <Link href="/saved" className="bp-summary-item">
                                <span className="bp-summary-icon">
                                    <Icon name="heart" size={20} />
                                </span>
                                <span className="bp-summary-meta">
                                    <strong>{savedCount} รายการ</strong>
                                    <small>ที่บันทึกไว้</small>
                                </span>
                            </Link>
                            <Link href="/me/vouchers" className="bp-summary-item">
                                <span className="bp-summary-icon">
                                    <Icon name="wallet" size={20} />
                                </span>
                                <span className="bp-summary-meta">
                                    <strong>{money(refundedTotal)}</strong>
                                    <small>ยอดคืนเงิน</small>
                                </span>
                            </Link>
                        </section>

                        <section className="bp-quick" aria-label="ทางลัดใช้งาน">
                            <h3>ทางลัดใช้งาน</h3>
                            <div className="bp-quick-grid">
                                <Link href="/me/vouchers" className="bp-quick-card">
                                    <span className="bp-quick-icon">
                                        <Icon name="ticket" size={18} />
                                    </span>
                                    <span className="bp-quick-label">ดูวอยเชอร์ของฉัน</span>
                                    <span className="bp-quick-chevron">
                                        <Icon name="right" size={16} />
                                    </span>
                                </Link>
                                <Link href="/me/vouchers" className="bp-quick-card">
                                    <span className="bp-quick-icon">
                                        <Icon name="bag" size={18} />
                                    </span>
                                    <span className="bp-quick-label">ดูคำสั่งซื้อของฉัน</span>
                                    <span className="bp-quick-chevron">
                                        <Icon name="right" size={16} />
                                    </span>
                                </Link>
                                <Link href="/saved" className="bp-quick-card">
                                    <span className="bp-quick-icon">
                                        <Icon name="heart" size={18} />
                                    </span>
                                    <span className="bp-quick-label">รายการที่บันทึกไว้</span>
                                    <span className="bp-quick-chevron">
                                        <Icon name="right" size={16} />
                                    </span>
                                </Link>
                                <Link href="/support" className="bp-quick-card">
                                    <span className="bp-quick-icon">
                                        <Icon name="headphones" size={18} />
                                    </span>
                                    <span className="bp-quick-label">ติดต่อฝ่ายบริการ</span>
                                    <span className="bp-quick-chevron">
                                        <Icon name="right" size={16} />
                                    </span>
                                </Link>
                            </div>
                        </section>

                        <div id="bp-settings" className="bp-settings-grid">
                            <section className={`bp-card bp-accordion ${personalOpen ? 'is-open' : ''}`}>
                                <div className="bp-card-head">
                                    <button
                                        type="button"
                                        className="bp-accordion-toggle"
                                        aria-expanded={personalOpen}
                                        onClick={() => setPersonalOpen((v) => !v)}
                                    >
                                        <span className="bp-card-title">
                                            <Icon name="user" size={19} />
                                            <span>ข้อมูลส่วนตัว</span>
                                        </span>
                                        <span className="bp-accordion-chevron">
                                            <Icon name="chevron" size={17} />
                                        </span>
                                    </button>
                                    <h2 className="bp-desktop-card-title">ข้อมูลส่วนตัว</h2>
                                    <button
                                        type="button"
                                        className="bp-edit-btn"
                                        onClick={() => {
                                            if (editing) {
                                                setEditing(false);
                                                setError('');
                                            } else {
                                                openEdit('name');
                                            }
                                        }}
                                    >
                                        <Icon name={editing ? 'close' : 'edit'} size={14} />
                                        <span>{editing ? 'ยกเลิก' : 'แก้ไขข้อมูล'}</span>
                                    </button>
                                </div>

                                <div className="bp-accordion-body">
                                    {message ? <p className="success bp-feedback" role="status">{message}</p> : null}
                                    {error ? <p className="error bp-feedback" role="alert">{error}</p> : null}

                                    {editing ? (
                                        <form
                                            className="stack bp-edit-form"
                                            onSubmit={async (e) => {
                                                e.preventDefault();
                                                setBusy(true);
                                                setError('');
                                                setMessage('');
                                                const f = new FormData(e.currentTarget);
                                                const address = formatThaiAddress({
                                                    houseNo: String(f.get('addrHouseNo') || ''),
                                                    soi: String(f.get('addrSoi') || ''),
                                                    road: String(f.get('addrRoad') || ''),
                                                    subdistrict: String(f.get('addrSubdistrict') || ''),
                                                    district: String(f.get('addrDistrict') || ''),
                                                    province: String(f.get('addrProvince') || ''),
                                                    postalCode: String(f.get('addrPostalCode') || ''),
                                                });
                                                try {
                                                    await request('/api/auth', {
                                                        action: 'profile',
                                                        name: f.get('name'),
                                                        phone: f.get('phone'),
                                                        address,
                                                        avatar: f.get('avatar'),
                                                    });
                                                    await refresh();
                                                    setMessage('บันทึกโปรไฟล์เรียบร้อยแล้ว');
                                                    setEditing(false);
                                                } catch (err) {
                                                    setError((err as Error).message);
                                                } finally {
                                                    setBusy(false);
                                                }
                                            }}
                                        >
                                            <Field label="ชื่อที่แสดง">
                                                <input ref={nameRef} name="name" defaultValue={me.name} required maxLength={80} />
                                            </Field>
                                            <Field label="อักษรย่อหรืออีโมจิสำหรับโปรไฟล์">
                                                <input ref={avatarRef} name="avatar" defaultValue={me.avatar || me.name.slice(0, 2)} maxLength={10} />
                                            </Field>
                                            <Field label="เบอร์โทรศัพท์">
                                                <input ref={phoneRef} name="phone" type="tel" autoComplete="tel" defaultValue={me.phone} maxLength={30} />
                                            </Field>
                                            <fieldset key={me.address} className="bp-address-group">
                                                <legend className="bp-address-legend">ที่อยู่สำหรับรับบัตรกระดาษ</legend>
                                                <div className="bp-address-grid">
                                                    <Field label="บ้านเลขที่ / อาคาร / หมู่บ้าน" className="bp-addr-full">
                                                        <input name="addrHouseNo" defaultValue={addressParts.houseNo} maxLength={160} placeholder="เช่น 123/4 หมู่บ้านสุขใจ" autoComplete="address-line1" />
                                                    </Field>
                                                    <Field label="ซอย / หมู่ที่">
                                                        <input name="addrSoi" defaultValue={addressParts.soi} maxLength={80} placeholder="เช่น สุขุมวิท 21 หรือ หมู่ 3" autoComplete="address-line2" />
                                                    </Field>
                                                    <Field label="ถนน">
                                                        <input name="addrRoad" defaultValue={addressParts.road} maxLength={80} placeholder="เช่น อโศกมนตรี" />
                                                    </Field>
                                                    <Field label="แขวง / ตำบล">
                                                        <input name="addrSubdistrict" defaultValue={addressParts.subdistrict} maxLength={80} placeholder="เช่น คลองเตยเหนือ" />
                                                    </Field>
                                                    <Field label="เขต / อำเภอ">
                                                        <input name="addrDistrict" defaultValue={addressParts.district} maxLength={80} placeholder="เช่น วัฒนา" />
                                                    </Field>
                                                    <Field label="จังหวัด">
                                                        <input name="addrProvince" defaultValue={addressParts.province} maxLength={80} placeholder="เช่น กรุงเทพมหานคร" autoComplete="address-level1" />
                                                    </Field>
                                                    <Field label="รหัสไปรษณีย์">
                                                        <input name="addrPostalCode" defaultValue={addressParts.postalCode} inputMode="numeric" maxLength={5} pattern="[0-9]{5}" placeholder="เช่น 10110" autoComplete="postal-code" />
                                                    </Field>
                                                </div>
                                            </fieldset>
                                            <div className="bp-form-actions">
                                                <button type="submit" className="blue-button" disabled={busy}>
                                                    {busy ? 'กำลังบันทึก…' : 'บันทึกโปรไฟล์'}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="secondary button"
                                                    onClick={() => {
                                                        setEditing(false);
                                                        setError('');
                                                    }}
                                                >
                                                    ยกเลิก
                                                </button>
                                            </div>
                                        </form>
                                    ) : (
                                        <div className="bp-info-list">
                                            <div className="bp-info-row">
                                                <span className="bp-info-label">
                                                    <Icon name="user" size={16} />
                                                    <span>ชื่อ - นามสกุล</span>
                                                </span>
                                                <span className="bp-info-value">{me.name}</span>
                                            </div>
                                            <div className="bp-info-row">
                                                <span className="bp-info-label">
                                                    <Icon name="mail" size={16} />
                                                    <span>อีเมล</span>
                                                </span>
                                                <span className="bp-info-value">
                                                    <span>{me.email}</span>
                                                    <span className="bp-verified-pill">ใช้งานอยู่</span>
                                                </span>
                                            </div>
                                            <div className="bp-info-row">
                                                <span className="bp-info-label">
                                                    <Icon name="phone" size={16} />
                                                    <span>เบอร์โทรศัพท์</span>
                                                </span>
                                                <span className="bp-info-value">
                                                    <span>{me.phone || 'ยังไม่ได้ระบุ'}</span>
                                                    {me.phone ? <span className="bp-verified-pill">ระบุแล้ว</span> : null}
                                                </span>
                                            </div>
                                            <div className="bp-info-row">
                                                <span className="bp-info-label">
                                                    <Icon name="pin" size={16} />
                                                    <span>ที่อยู่จัดส่ง</span>
                                                </span>
                                                <span className="bp-info-value preserve">
                                                    {me.address || 'ยังไม่ได้ระบุ'}
                                                </span>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </section>

                            <section className={`bp-card bp-accordion ${securityOpen ? 'is-open' : ''}`}>
                                <div className="bp-card-head">
                                    <button
                                        type="button"
                                        className="bp-accordion-toggle"
                                        aria-expanded={securityOpen}
                                        onClick={() => setSecurityOpen((v) => !v)}
                                    >
                                        <span className="bp-card-title">
                                            <Icon name="shield" size={19} />
                                            <span>ความปลอดภัยของบัญชี</span>
                                        </span>
                                        <span className="bp-accordion-chevron">
                                            <Icon name="chevron" size={17} />
                                        </span>
                                    </button>
                                    <h2 className="bp-desktop-card-title">
                                        <Icon name="shield" size={20} />
                                        <span>ความปลอดภัยของบัญชี</span>
                                    </h2>
                                </div>

                                <div className="bp-accordion-body">
                                    <div className="bp-sec-list">
                                        <Link href="/line?returnTo=%2Fprofile" className="bp-sec-row bp-sec-interactive">
                                            <span className="bp-sec-left">
                                                <Icon name="link" size={16} />
                                                <span>การเชื่อมบัญชี LINE</span>
                                            </span>
                                            <span className="bp-sec-right">
                                                <span className={me.line_linked ? 'bp-verified-pill' : 'bp-neutral-pill'}>
                                                    {me.line_linked ? 'เชื่อมแล้ว' : 'ยังไม่เชื่อม'}
                                                </span>
                                                <Icon name="right" size={15} />
                                            </span>
                                        </Link>

                                        <div className="bp-sec-row">
                                            <span className="bp-sec-left">
                                                <Icon name="mail" size={16} />
                                                <span>อีเมลเข้าสู่ระบบ</span>
                                            </span>
                                            <span className="bp-sec-right">
                                                <span className="bp-sec-subvalue">{me.email}</span>
                                                <span className="bp-verified-pill">ใช้งานอยู่</span>
                                            </span>
                                        </div>

                                        <button
                                            type="button"
                                            className="bp-sec-row bp-sec-interactive"
                                            onClick={() => openEdit('phone')}
                                        >
                                            <span className="bp-sec-left">
                                                <Icon name="phone" size={16} />
                                                <span>เบอร์โทรศัพท์ติดต่อ</span>
                                            </span>
                                            <span className="bp-sec-right">
                                                <span className={me.phone ? 'bp-verified-pill' : 'bp-neutral-pill'}>
                                                    {me.phone ? 'ระบุแล้ว' : 'ยังไม่ระบุ'}
                                                </span>
                                                <Icon name="right" size={15} />
                                            </span>
                                        </button>

                                        <div className="bp-sec-row">
                                            <span className="bp-sec-left">
                                                <Icon name="monitor" size={16} />
                                                <span>การเข้าสู่ระบบล่าสุด</span>
                                            </span>
                                            <span className="bp-sec-right">
                                                <span className="bp-sec-subvalue">{lastLoginLabel || 'เซสชันปัจจุบัน'}</span>
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </section>
                        </div>

                        <div className="bp-mobile-only">
                            <section className={`bp-card bp-accordion ${noticesOpen ? 'is-open' : ''}`}>
                                <div className="bp-card-head">
                                    <button
                                        type="button"
                                        className="bp-accordion-toggle"
                                        aria-expanded={noticesOpen}
                                        onClick={() => setNoticesOpen((v) => !v)}
                                    >
                                        <span className="bp-card-title">
                                            <Icon name="bell" size={19} />
                                            <span>การแจ้งเตือน</span>
                                            {notifications.length > 0 ? (
                                                <span className="bp-nav-badge">{notifications.length}</span>
                                            ) : null}
                                        </span>
                                        <span className="bp-accordion-chevron">
                                            <Icon name="chevron" size={17} />
                                        </span>
                                    </button>
                                </div>
                                <div className="bp-accordion-body">
                                    {notifications.length > 0 ? (
                                        <div className="bp-notice-list">
                                            {notifications.map((n) => (
                                                <div key={n.id} className="bp-notice-item">
                                                    <div>
                                                        <p className="bp-notice-msg">{n.message || n.title || 'แจ้งเตือนจากระบบ'}</p>
                                                        <small className="bp-notice-date">{date(n.createdAt)}</small>
                                                    </div>
                                                    {n.orderId ? (
                                                        <Link href={`/orders/${n.orderId}`} className="bp-notice-link">
                                                            ดูคำสั่งซื้อ
                                                            <Icon name="right" size={14} />
                                                        </Link>
                                                    ) : null}
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="bp-empty-text">ยังไม่มีการแจ้งเตือนใหม่</p>
                                    )}
                                </div>
                            </section>

                            <button
                                type="button"
                                className="bp-mobile-logout"
                                onClick={handleLogout}
                                disabled={busy}
                            >
                                <Icon name="logout" size={18} />
                                <span>ออกจากระบบ</span>
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
export function LineConnect({ state, refresh, request }: AccountProps) { const router = useRouter(), [subject, setSubject] = useState('line-demo-a'), [proof, setProof] = useState(''), [requiresLogin, setRequiresLogin] = useState(false), [message, setMessage] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''); const config = state.config; const destination = typeof window !== 'undefined' ? safeReturn(new URLSearchParams(window.location.search).get('returnTo')) : '/hotels'; const lineReturn = '/line?returnTo='+encodeURIComponent(destination); const mock = !config || config.lineMode === 'mock' || config.lineMode === 'local'; async function verify(idToken: string) { const result = await request('/api/line', { action: 'verify', idToken }); await refresh(); if (result.linked) {
    setMessage('เข้าสู่บัญชีที่เชื่อมกับ LINE เรียบร้อยแล้ว');
    router.push(safeReturn(new URLSearchParams(window.location.search).get('returnTo')));
}
else {
    setProof(result.proof || '');
    setRequiresLogin(Boolean(result.requiresLogin));
    setMessage('ยืนยันตัวตน LINE แล้ว กรุณาเข้าสู่บัญชีเว็บและยืนยันการเชื่อม');
} } async function begin() { setBusy(true); setError(''); try {
    if (mock) {
        const token = await request('/api/line', { action: 'mock-token', subject });
        await verify(token.token);
    }
    else {
        let liff = (window as any).liff;
        if (!liff) {
            await new Promise<void>((resolve, reject) => { const script = document.createElement('script'); script.src = 'https://static.line-scdn.net/liff/edge/2/sdk.js'; script.onload = () => resolve(); script.onerror = () => reject(new Error('โหลด LINE ไม่สำเร็จ กรุณาใช้บัญชีเว็บ')); document.head.appendChild(script); });
            liff = (window as any).liff;
        }
        await liff.init({ liffId: config?.lineLiffId });
        if (!liff.isLoggedIn()) {
            liff.login({ redirectUri: window.location.href });
            return;
        }
        const token = liff.getIDToken();
        if (!token)
            throw new Error('ยังไม่ได้ให้สิทธิ์ LINE กรุณาใช้บัญชีเว็บ');
        await verify(token);
    }
}
catch (err) {
    setError((err as Error).message);
}
finally {
    setBusy(false);
} } return <div className="shell inner"><div className="auth-panel line-panel"><span className="line-symbol">LINE</span><Head title={mock ? 'เชื่อมบัญชี LINE จำลอง' : 'เชื่อมบัญชี LINE'} body="ออเดอร์และวอยเชอร์เดิม ใช้งานได้ทั้งเว็บและ LINE"/>{mock ? <><Demo /><p className="notice">โหมดทดสอบเฉพาะในเครื่อง ใช้ตัวตนจำลอง ไม่มีการติดต่อบัญชี LINE จริง</p><Field label="ตัวตน LINE จำลอง"><select value={subject} onChange={e => { setSubject(e.target.value); setProof(''); setMessage(''); }}><option value="line-demo-a">LINE ทดสอบ A</option><option value="line-demo-b">LINE ทดสอบ B</option></select></Field></> : null}<button className="line-button" onClick={begin} disabled={busy || config?.lineMode === 'disabled'}>{busy ? 'กำลังตรวจสอบ…' : mock ? 'ยืนยันตัวตน LINE จำลอง' : 'ยืนยันตัวตนด้วย LINE'}</button>{config?.lineMode === 'disabled' ? <p className="notice">LINE รอตั้งค่า ใช้บัญชีเว็บเข้าสู่ระบบได้ตามปกติ</p> : null}{message ? <p className="notice" role="status">{message}</p> : null}{error ? <p className="error" role="alert">{error}</p> : null}{proof && state.me ? <form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(''); try {
    await request('/api/line', { action: 'link', proof, confirm: true });
    await refresh();
    setMessage('เชื่อม LINE กับบัญชีนี้เรียบร้อยแล้ว');
    setProof('');
    router.push(destination);
}
catch (err) {
    setError((err as Error).message);
}
finally {
    setBusy(false);
} }}><p>บัญชีที่จะเชื่อม: <b>{state.me.email}</b></p><label className="check-field"><input type="checkbox" required/>ฉันยืนยันให้เชื่อม LINE นี้กับบัญชีของฉัน</label><button className="blue-button" disabled={busy}>ยืนยันการเชื่อมบัญชี</button></form> : proof || requiresLogin ? <div className="stack"><Link className="blue-button" href={"/login?returnTo="+encodeURIComponent(lineReturn)}>เชื่อมบัญชีเดิม · เข้าสู่ระบบ</Link><Link className="secondary button" href={"/register?returnTo="+encodeURIComponent(lineReturn)}>สมัครบัญชีใหม่</Link><p className="mock-note">หลังเข้าบัญชี ให้ยืนยันตัวตน LINE อีกครั้งเพื่อเชื่อมอย่างปลอดภัย</p></div> : null}<hr /><div className="line-menu"><Link href="/hotels"><Icon name="search"/>ซื้อวอยเชอร์</Link><Link href="/me/vouchers"><Icon name="ticket"/>วอยเชอร์ของฉัน</Link><Link href="/support"><Icon name="user"/>ติดต่อแอดมิน</Link></div>{config?.addFriendUrl ? <a className="line-button" href={config.addFriendUrl} target="_blank" rel="noreferrer">เพิ่มเพื่อน LINE OA (ทางเลือก)</a> : null}<Link className="text-link" href={"/login?returnTo="+encodeURIComponent(destination)}>ใช้บัญชีเว็บเข้าสู่ระบบ</Link></div></div>; }
