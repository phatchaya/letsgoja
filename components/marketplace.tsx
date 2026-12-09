'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Empty, Icon, AuthNeeded } from './ui';
import { BrandHome, BrandLoading, BrandMark } from './brand';
import { Hotels, HotelDetail, OfferDetail } from './catalog';
import { AuthForm, Profile, LineConnect } from './account';
import { Checkout, VoucherList, OrderDetail, Support } from './transactions';
import { VoucherListSkeleton } from './buyer-vouchers';
import { Merchant } from './merchant';
import { Admin } from './admin';
import { loadMarketplace, postMarketplace } from './marketplace-api';
export default function Marketplace() {
    const pathname = usePathname() || '/hotels', router = useRouter();
    const [state, setState] = useState<AppState | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState(''), [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const activeLoad = useRef<AbortController | null>(null);

    const refresh = useCallback(async (background = false) => {
        if (background && activeLoad.current) return;
        // An explicit refresh after a write must supersede any pre-write snapshot.
        activeLoad.current?.abort();
        const controller = new AbortController();
        activeLoad.current = controller;
        const timeout = setTimeout(() => controller.abort(), 20000);
        try {
            const data = await loadMarketplace(controller.signal);
            if (activeLoad.current === controller) {
                setState(data);
                setLoadError('');
            }
        } catch (err) {
            // Background polling must never replace a usable snapshot with a transient toast.
            if (activeLoad.current === controller && !background) setLoadError((err as Error).message);
        } finally {
            clearTimeout(timeout);
            if (activeLoad.current === controller) {
                activeLoad.current = null;
                setLoading(false);
            }
        }
    }, []);
    useEffect(() => {
        void refresh();
        return () => {
            activeLoad.current?.abort();
            activeLoad.current = null;
        };
    }, [refresh]);
    const pollDelay = 30000;
    useEffect(() => {
        const poll = () => {
            if (document.visibilityState === 'visible') void refresh(true);
        };
        const interval = setInterval(poll, pollDelay);
        window.addEventListener('focus', poll);
        return () => {
            clearInterval(interval);
            window.removeEventListener('focus', poll);
        };
    }, [refresh, pollDelay]);
    useEffect(() => { setError(''); setNotice(''); window.scrollTo(0, 0); }, [pathname]);
    const request = useCallback(async (url: string, input: Record<string, unknown>) => {
        const data = await postMarketplace(url, input, state?.csrf);
        if ('me' in data && data.me?.id !== state?.me?.id) {
            // An account change invalidates the previous account's private snapshot.
            activeLoad.current?.abort();
            activeLoad.current = null;
            setState(null);
            setLoading(true);
            setLoadError('');
        }
        return data;
    }, [state?.csrf, state?.me?.id]);
    const mutate = useCallback(async (action: string, input: Record<string, unknown> = {}) => {
        setError('');
        setNotice('');
        try {
            const data = await request('/api/actions', { action, ...input });
            setNotice('บันทึกการเปลี่ยนแปลงเรียบร้อยแล้ว');
            await refresh();
            return data.result;
        } catch (err) {
            setError((err as Error).message);
            return undefined;
        }
    }, [request, refresh]);
    const common = state ? { state, mutate } : null;
    let content;
    if (!state) {
        if (loading && pathname === '/me/vouchers') {
            content = <VoucherListSkeleton />;
        } else {
            content = <div className="shell inner">{loading ? <BrandLoading /> : <div className="empty" role="status">
                <BrandMark /><h3>ยังโหลดข้อมูลไม่ได้</h3><p>{loadError}</p>
                <button className="blue-button" onClick={() => { setLoading(true); void refresh(); }}>ลองโหลดอีกครั้ง</button>
            </div>}</div>;
        }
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
        else if (parts[0] === 'offers' && offer && state.hotels.some(h=>h.id===offer.hotelId))
            content = <OfferDetail state={state} offer={offer}/>;
        else if (parts[0] === 'checkout' && offer && offer.status==='approved' && !offer.requiresRealPayment)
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
    const visibleError = error || (state ? loadError : '');
    const dismissError = () => error ? setError('') : setLoadError('');
    const isApprovedPartner = Boolean(
        state?.me
        && state.stores.some(s => s.ownerId === state.me?.id && s.type === 'agency' && s.status === 'approved')
    );
    const isPartnerShell = Boolean(pathname === '/merchant' && isApprovedPartner);
    const isAdminShell = Boolean(pathname === '/admin' && state?.me?.role === 'admin');
    async function handleLogout() {
        try {
            await request('/api/auth', { action: 'logout' });
            await refresh();
            router.push('/hotels');
        }
        catch (err) {
            setError((err as Error).message);
        }
    }
    if ((isPartnerShell || isAdminShell) && common) {
        return <>
            {isAdminShell ? <Admin {...common} onLogout={handleLogout} /> : <Merchant {...common} onLogout={handleLogout} />}
            {visibleError ? <div className="toast error-toast" role="alert"><span>{visibleError}</span><button aria-label="ปิดข้อความผิดพลาด" onClick={dismissError}><Icon name="close" size={18}/></button></div> : notice ? <div className="toast" role="status"><Icon name="check" size={18}/><span>{notice}</span><button aria-label="ปิดข้อความ" onClick={() => setNotice('')}><Icon name="close" size={18}/></button></div> : null}
        </>;
    }
    const authenticated = Boolean(state?.me);
    return <><a className="skip" href="#content">ข้ามไปเนื้อหา</a><header id="header"><div className="shell bar"><BrandHome /><nav className="main-nav" aria-label="เมนูหลัก">{nav('/hotels', 'search', 'ค้นหาโรงแรม')}{authenticated ? nav('/saved', 'heart', 'ที่บันทึกไว้') : null}</nav><div className="right-nav">{authenticated ? nav('/me/vouchers', 'bag', 'วอยเชอร์ของฉัน') : null}{isApprovedPartner ? nav('/merchant', 'shop', 'ศูนย์พาร์ตเนอร์', 'seller-nav') : null}{state?.me?.role === 'admin' ? nav('/admin', 'shield', 'แอดมิน') : null}{authenticated ? <div className="account-nav"><Link href="/profile"><Icon name="user" size={18}/><span>{state?.me?.name}</span></Link><button className="logout-button" onClick={handleLogout}>ออกจากระบบ</button></div> : nav('/login', 'user', 'เข้าสู่ระบบ')}</div></div></header><main id="content" tabIndex={-1}>{content}</main>{visibleError ? <div className="toast error-toast" role="alert"><span>{visibleError}</span><button aria-label="ปิดข้อความผิดพลาด" onClick={dismissError}><Icon name="close" size={18}/></button></div> : notice ? <div className="toast" role="status"><Icon name="check" size={18}/><span>{notice}</span><button aria-label="ปิดข้อความ" onClick={() => setNotice('')}><Icon name="close" size={18}/></button></div> : null}<footer><div className="shell foot"><BrandHome surface="dark" /><p>{state?.config?.appEnv==='production'?`LetsGoJa.app · โอนเงินเข้า${state.settings.receivingBank?.bankName || 'ธนาคารกสิกรไทย'}และแนบสลิปเพื่อให้แอดมินตรวจสอบ`:'LetsGoJa.app · ราคา จำนวนวอยเชอร์ ผู้ขาย เงินและบัตรเป็นข้อมูลจำลอง'}</p><Link href="/support" className="credit-link">ติดต่อแอดมิน</Link><Link href="/line" className="credit-link">เชื่อมบัญชี LINE</Link></div></footer><nav className="mobile-nav" aria-label="เมนูบนมือถือ">{nav('/hotels', 'search', 'ค้นหา')}{authenticated ? nav('/me/vouchers', 'ticket', 'วอยเชอร์') : null}{isApprovedPartner ? nav('/merchant', 'shop', 'พาร์ตเนอร์') : null}{state?.me?.role === 'admin' ? nav('/admin', 'shield', 'แอดมิน') : null}{nav(state?.me ? '/profile' : '/login', 'user', state?.me ? 'โปรไฟล์' : 'เข้าบัญชี')}</nav></>;
}
