'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Brand, Empty, Icon, AuthNeeded } from './ui';
import { Hotels, HotelDetail, OfferDetail } from './catalog';
import { AuthForm, Profile, LineConnect } from './account';
import { Checkout, VoucherList, OrderDetail, Support } from './transactions';
import { Merchant } from './merchant';
import { Admin } from './admin';
export default function Marketplace() {
    const pathname = usePathname() || '/hotels', router = useRouter();
    const [state, setState] = useState<AppState | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState(''), [loading, setLoading] = useState(true);
    const refreshSequence = useRef(0);
    const refresh = useCallback(async () => { const sequence = ++refreshSequence.current; const response = await fetch('/api/state', { cache: 'no-store' }); const data = await response.json(); if (!response.ok)
        throw new Error(data.error || 'โหลดข้อมูลไม่สำเร็จ'); if (sequence === refreshSequence.current) {
        setState(data);
        setLoading(false);
    } }, []);
    useEffect(() => { refresh().catch(err => { setError(err.message); setLoading(false); }); const interval = setInterval(() => { if (document.visibilityState === 'visible')
        refresh().catch(() => { }); }, 3000); const focus = () => refresh().catch(() => { }); window.addEventListener('focus', focus); return () => { clearInterval(interval); window.removeEventListener('focus', focus); }; }, [refresh]);
    useEffect(() => { setError(''); setNotice(''); window.scrollTo(0, 0); }, [pathname]);
    const request = useCallback(async (url: string, input: Record<string, unknown>) => { const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(state?.csrf ? { 'x-csrf-token': state.csrf } : {}) }, body: JSON.stringify(input) }); const data = await response.json(); if (!response.ok)
        throw new Error(data.error || 'ดำเนินการไม่สำเร็จ กรุณาลองใหม่'); return data; }, [state?.csrf]);
    const mutate = useCallback(async (action: string, input: Record<string, unknown> = {}) => { setError(''); setNotice(''); try {
        const data = await request('/api/actions', { action, ...input });
        await refresh();
        setNotice('บันทึกการเปลี่ยนแปลงเรียบร้อยแล้ว');
        return data.result;
    }
    catch (err) {
        setError((err as Error).message);
        return undefined;
    } }, [request, refresh]);
    const common = state ? { state, mutate } : null;
    let content;
    if (!state) {
        content = <div className="shell inner">{loading ? <div className="loading" role="status"><span className="spinner"/>กำลังเตรียมทริปของคุณ…</div> : <Empty title="ยังโหลดข้อมูลไม่ได้" body="ตรวจสอบการเชื่อมต่อแล้วโหลดหน้านี้อีกครั้ง"/>}</div>;
    }
    else {
        const parts = pathname.split('/').filter(Boolean);
        const hotel = state.hotels.find(h => h.id === parts[1]), offer = state.offers.find(o => o.id === parts[1]), order = state.orders.find(o => o.id === parts[1]);
        if (pathname === '/' || pathname === '/hotels')
            content = <Hotels {...common!}/>;
        else if (pathname === '/saved')
            content = <Hotels {...common!} saved/>;
        else if (parts[0] === 'hotels' && hotel)
            content = <HotelDetail {...common!} hotel={hotel}/>;
        else if (parts[0] === 'offers' && offer)
            content = <OfferDetail state={state} offer={offer}/>;
        else if (parts[0] === 'checkout' && offer)
            content = <Checkout {...common!} offer={offer}/>;
        else if (pathname === '/me/vouchers')
            content = <VoucherList state={state}/>;
        else if (parts[0] === 'orders' && !state.me)
        content = <div className="shell inner"><AuthNeeded path={pathname}/></div>;
    else if (parts[0] === 'orders' && order)
            content = <OrderDetail {...common!} order={order}/>;
        else if (pathname === '/merchant')
            content = <Merchant {...common!}/>;
        else if (pathname === '/admin')
            content = <Admin {...common!}/>;
        else if (pathname === '/support')
            content = <Support {...common!}/>;
        else if (pathname === '/profile')
            content = <Profile state={state} refresh={refresh} request={request}/>;
        else if (pathname === '/login' || pathname === '/register')
            content = <AuthForm register={pathname === '/register'} state={state} refresh={refresh} request={request}/>;
        else if (pathname === '/line')
            content = <LineConnect state={state} refresh={refresh} request={request}/>;
        else
            content = <div className="shell inner"><Empty title={parts[0] === 'orders' ? 'ไม่พบคำสั่งซื้อที่คุณเข้าถึงได้' : 'ไม่พบหน้าที่ต้องการ'} body={parts[0] === 'orders' ? 'เข้าสู่บัญชีเจ้าของออเดอร์ หรือเปิดรายการวอยเชอร์ของคุณ' : 'ลิงก์อาจเปลี่ยนไป ลองกลับไปเลือกโรงแรมอีกครั้ง'} href={parts[0] === 'orders' ? '/me/vouchers' : '/hotels'} label={parts[0] === 'orders' ? 'วอยเชอร์ของฉัน' : 'ค้นหาโรงแรม'}/></div>;
    }
    const nav = (href: string, name: string, label: string, extra = '') => <Link href={href} className={`${pathname === href || href === '/hotels' && (pathname.startsWith('/hotels/') || pathname.startsWith('/offers/')) ? 'active ' : ''}${extra}`}><Icon name={name} size={19}/><span>{label}</span></Link>;
    return <><a className="skip" href="#content">ข้ามไปเนื้อหา</a><header id="header"><div className="shell bar"><Link href="/hotels" aria-label="Let's Go Ja หน้าแรก"><Brand /></Link><nav className="main-nav" aria-label="เมนูหลัก">{nav('/hotels', 'search', 'ค้นหาโรงแรม')}{nav('/saved', 'heart', 'ที่บันทึกไว้')}</nav><div className="right-nav">{nav('/me/vouchers', 'bag', 'วอยเชอร์ของฉัน')}{state?.me?.role === 'admin' ? nav('/admin', 'shield', 'แอดมิน') : nav('/merchant', 'shop', 'ศูนย์ผู้ขาย', 'seller-nav')}{state?.me ? <div className="account-nav"><Link href="/profile"><Icon name="user" size={18}/><span>{state.me.name}</span></Link><button className="logout-button" onClick={async () => { try {
        await request('/api/auth', { action: 'logout' });
        await refresh();
        router.push('/hotels');
    }
    catch (err) {
        setError((err as Error).message);
    } }}>ออกจากระบบ</button></div> : nav('/login', 'user', 'เข้าสู่ระบบ')}</div></div></header><main id="content" tabIndex={-1}>{content}</main>{error ? <div className="toast error-toast" role="alert"><span>{error}</span><button aria-label="ปิดข้อความผิดพลาด" onClick={() => setError('')}><Icon name="close" size={18}/></button></div> : notice ? <div className="toast" role="status"><Icon name="check" size={18}/><span>{notice}</span><button aria-label="ปิดข้อความ" onClick={() => setNotice('')}><Icon name="close" size={18}/></button></div> : null}<footer><div className="shell foot"><Link href="/hotels"><Brand /></Link><p>LetsGoJa.com · ราคา จำนวนวอยเชอร์ ผู้ขาย เงินและบัตรเป็นข้อมูลจำลอง</p><Link href="/support" className="credit-link">ติดต่อแอดมิน</Link><Link href="/line" className="credit-link">เชื่อมบัญชี LINE</Link></div></footer><nav className="mobile-nav" aria-label="เมนูบนมือถือ">{nav('/hotels', 'search', 'ค้นหา')}{nav('/me/vouchers', 'ticket', 'วอยเชอร์')}{nav(state?.me?.role === 'admin' ? '/admin' : '/merchant', state?.me?.role === 'admin' ? 'shield' : 'shop', state?.me?.role === 'admin' ? 'แอดมิน' : 'ผู้ขาย')}{nav(state?.me ? '/profile' : '/login', 'user', state?.me ? 'โปรไฟล์' : 'เข้าบัญชี')}</nav></>;
}
