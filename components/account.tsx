'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppState, Field, Head, AuthNeeded, safeReturn, Icon, Demo } from './ui';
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
export function Profile({ state, refresh, request }: AccountProps) { const router = useRouter(); const [message, setMessage] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false); const me = state.me; if (!me)
    return <div className="shell inner"><AuthNeeded path="/profile"/></div>; return <div className="shell inner"><Head title="โปรไฟล์ของฉัน" body="ข้อมูลติดต่อสำหรับการซื้อและรับวอยเชอร์"/><div className="split-grid"><section className="panel"><div className="profile-heading"><span className="avatar large">{me.avatar || me.name.slice(0, 2)}</span><div><h2>{me.name}</h2><p className="muted">{me.email} · {me.role === 'admin' ? 'แอดมิน' : me.role === 'seller' ? 'ผู้ขาย' : 'ผู้ซื้อ'}</p></div></div><form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(''); setMessage(''); const f = new FormData(e.currentTarget); try {
    await request('/api/auth', { action: 'profile', name: f.get('name'), phone: f.get('phone'), address: f.get('address'), avatar: f.get('avatar') });
    await refresh();
    setMessage('บันทึกโปรไฟล์เรียบร้อยแล้ว');
}
catch (err) {
    setError((err as Error).message);
}
finally {
    setBusy(false);
} }}><Field label="ชื่อที่แสดง"><input name="name" defaultValue={me.name} required maxLength={80}/></Field><Field label="อักษรย่อหรืออีโมจิสำหรับโปรไฟล์"><input name="avatar" defaultValue={me.avatar || me.name.slice(0, 2)} maxLength={10}/></Field><Field label="เบอร์โทรศัพท์"><input name="phone" type="tel" autoComplete="tel" defaultValue={me.phone} maxLength={30}/></Field><Field label="ที่อยู่สำหรับรับบัตรกระดาษ"><textarea name="address" defaultValue={me.address} rows={3} maxLength={500} autoComplete="street-address"/></Field>{message ? <p className="success" role="status">{message}</p> : null}{error ? <p className="error" role="alert">{error}</p> : null}<button className="blue-button" disabled={busy}>บันทึกโปรไฟล์</button></form></section><aside className="stack"><section className="safety"><Icon name="ticket" size={30}/><h3>วอยเชอร์ของคุณ</h3><p>ติดตามออเดอร์ เปิดบัตรส่วนตัว และยืนยันรับได้จากบัญชีนี้</p><Link className="text-link" href="/me/vouchers">ไปที่วอยเชอร์ของฉัน <Icon name="right" size={15}/></Link></section><section className="panel"><h3>เชื่อมบัญชี LINE</h3><p className="muted">กลับมาดูออเดอร์เดิมจากเว็บหรือเมนูใน LINE ด้วยบัญชีเดียว</p><Link className="line-button" href="/line?returnTo=%2Fprofile">จัดการการเชื่อม LINE</Link></section><Link className="secondary button" href="/merchant">{me.role === 'buyer' ? 'ยื่นเปิดร้านบล็อกเกอร์ / เอเจนซี่' : 'ไปศูนย์ผู้ขาย'}</Link><button className="danger button" onClick={async () => { try { await request('/api/auth', {action:'logout'}); await refresh(); router.push('/hotels'); } catch (err) {setError((err as Error).message)} }}>ออกจากระบบ</button></aside></div></div>; }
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
