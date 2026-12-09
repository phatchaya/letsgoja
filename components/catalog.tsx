'use client';
import { VoucherDetailsRows } from './voucher-details';
import { StayGallery } from './stay-gallery';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Mutate, Hotel, Offer, Icon, Empty, money, date, typeText, safeExternal } from './ui';
import { batchPackageKey, variantGroupKey } from '../lib/batch-package';
import { DEFAULT_PAPER_SHIPPING_FEE_SATANG } from '../lib/shipping';
const normalize = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u0e47-\u0e4e\s’'\-ฯ]/g, '');
const available = (o: Offer) => o.status === 'approved' && o.available > 0 && o.expires >= new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
const featuredOrder = new Map(['movenpick', 'amari-phuket', 'salil', 'amari-huahin', 'amari-pattaya', 'amari-bangsaen', 'horizon', 'pullman-phuket', 'sofitel-krabi', 'amari-samui'].map((id, index) => [id, index]));
function Favorite({ id, state, mutate }: {
    id: string;
    state: AppState;
    mutate: Mutate;
}) { const on = state.favorites?.includes(id); return state.me ? <button className={`fav ${on ? 'on' : ''}`} onClick={() => mutate('favorite.toggle', { hotelId: id })} aria-label={on ? 'ลบโรงแรมที่บันทึกไว้' : 'บันทึกโรงแรม'} aria-pressed={on}><Icon name="heart" size={19}/></button> : <Link className="fav" aria-label="เข้าสู่ระบบเพื่อบันทึกโรงแรม" href="/login"><Icon name="heart" size={19}/></Link>; }
export function Hotels({ state, mutate, saved = false }: {
    state: AppState;
    mutate: Mutate;
    saved?: boolean;
}) {
    const [query, setQuery] = useState(''), [budget, setBudget] = useState(''), [type, setType] = useState(''), [city, setCity] = useState(''), [sort, setSort] = useState('featured');
    const hotels = useMemo(() => state.hotels.filter(h => saved ? state.favorites?.includes(h.id) : normalize([h.name, h.thai, h.city, h.area, h.aliases].join(' ')).includes(normalize(query)) && (!city || normalize(h.city).includes(normalize(city)))).map(h => ({ hotel: h, offers: state.offers.filter(o => o.hotelId === h.id && available(o) && (!type || o.type === type) && (!budget || o.price <= +budget)) })).filter(x => saved || x.offers.length || (!type && !budget)).sort((a, b) => sort === 'price' ? Math.min(...a.offers.map(o => o.price)) - Math.min(...b.offers.map(o => o.price)) : sort === 'stock' ? b.offers.reduce((n, o) => n + o.available, 0) - a.offers.reduce((n, o) => n + o.available, 0) : (featuredOrder.get(a.hotel.id) ?? 100) - (featuredOrder.get(b.hotel.id) ?? 100)), [state, query, budget, type, city, sort, saved]);
    return <>{!saved ? <section className="hero"><div className="hero-photo"/><div className="shell hero-wrap"><h1>วอยเชอร์โรงแรมราคาพิเศษ<br /><span>สำหรับทุกทริป</span></h1><p>เลือกห้องและแพ็กเกจ แล้วเก็บวอยเชอร์ไว้สำหรับทริปถัดไป</p><span className="hero-loc"><Icon name="pin" size={14}/> หาดในทอน ภูเก็ต</span></div></section> : null}<div className={`shell home-body ${saved ? 'inner' : ''}`}>{!saved ? <><form className="searchbox" onSubmit={e => { e.preventDefault(); document.getElementById('results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}><label className="find-field dest-field"><Icon name="pin" size={24}/><span><small>โรงแรมหรือจุดหมายปลายทาง</small><input aria-label="โรงแรมหรือจุดหมายปลายทาง" type="search" placeholder="ชื่อโรงแรม เมือง หรือจังหวัด" value={query} onChange={e => setQuery(e.target.value)}/></span></label><label className="find-field"><Icon name="wallet" size={23}/><span><small>งบประมาณต่อใบ</small><select aria-label="งบประมาณต่อใบ" value={budget} onChange={e => setBudget(e.target.value)}><option value="">ทุกช่วงราคา</option><option value="250000">ไม่เกิน ฿2,500</option><option value="350000">ไม่เกิน ฿3,500</option><option value="500000">ไม่เกิน ฿5,000</option></select></span><Icon name="chevron" size={15}/></label><label className="find-field"><Icon name="ticket" size={24}/><span><small>ประเภทวอยเชอร์</small><select aria-label="ประเภทวอยเชอร์" value={type} onChange={e => setType(e.target.value)}><option value="">ทุกประเภท</option><option value="digital">E-Voucher</option><option value="paper">ฉบับกระดาษ</option></select></span><Icon name="chevron" size={15}/></label><button className="search-button" type="submit"><Icon name="search"/> ค้นหา</button></form><div className="dest-row" aria-label="จุดหมาย">{['', 'พัทยา', 'ภูเก็ต', 'หัวหิน', 'กรุงเทพฯ', 'เชียงใหม่', 'บางแสน', 'กระบี่', 'เกาะสมุย'].map(c => <button key={c} className={`chip ${city === c ? 'selected' : ''}`} onClick={() => setCity(c)} aria-pressed={city === c}>{c || <><Icon name="grid" size={15}/> ทั้งหมด</>}</button>)}</div></> : null}<section id="results" aria-live="polite"><div className="list-top"><div><h2>{saved ? 'โรงแรมที่บันทึกไว้' : query || city || budget || type ? 'ผลการค้นหาโรงแรม' : 'โรงแรมแนะนำ'}</h2><p>{hotels.length} โรงแรม · เลือกประเภทห้องและแพ็กเกจ</p></div><label className="sorter"><Icon name="sort" size={16}/><select aria-label="เรียงโรงแรม" value={sort} onChange={e => setSort(e.target.value)}><option value="featured">แนะนำ</option><option value="price">ราคาต่ำสุด</option><option value="stock">จำนวนวอยเชอร์</option></select><Icon name="chevron" size={14}/></label></div>{hotels.length ? <div className="hotel-grid">{hotels.map(({ hotel: h, offers }) => <article className="hotel-card" key={h.id}><Link className="card-link" href={'/hotels/' + h.id}><div className="card-photo"><img src={h.img} alt={h.thai || h.name} loading="lazy"/><span className="stock"><Icon name="ticket" size={15}/> {offers.length ? `มี ${offers.reduce((n, o) => n + o.available, 0)} ใบ` : 'ขายหมดแล้ว'}</span></div><div className="card-info"><span className="card-location"><Icon name="pin" size={14}/>{h.city}</span><h3>{h.name}</h3><div className="card-price"><span>เริ่มต้น <b>{offers.length ? money(Math.min(...offers.map(o => o.price))) : '—'}</b><small> / ใบ</small></span></div><div className="card-foot"><span><Icon name="users" size={15}/>{new Set(offers.map(o => o.room)).size} ประเภทห้อง</span><span className="card-more">ดูห้องพัก <Icon name="right" size={13}/></span></div></div></Link><Favorite id={h.id} state={state} mutate={mutate}/></article>)}</div> : <Empty title={saved ? 'ยังไม่มีโรงแรมที่บันทึกไว้' : 'ยังไม่พบโรงแรมที่ตรงกับตัวเลือก'} body={saved ? 'แตะรูปหัวใจบนโรงแรมที่สนใจเพื่อเก็บไว้ดูภายหลัง' : 'ลองเปลี่ยนชื่อโรงแรม จุดหมาย หรืองบประมาณ'}/>}</section></div></>;
}
export function HotelDetail({ hotel: h, state, mutate }: {
    hotel: Hotel;
    state: AppState;
    mutate: Mutate;
}) {
    const [type, setType] = useState('');
    const [sort, setSort] = useState('recommended');
    const all = state.offers.filter(o => o.hotelId === h.id && available(o));
    const shown = all.filter(o => !type || o.type === type)
        .sort((a, b) => sort === 'price' ? a.price - b.price : 0);
    const roomGroups = new Map<string, Offer[]>();
    for (const offer of shown) {
        const packages = roomGroups.get(offer.room);
        if (packages) packages.push(offer);
        else roomGroups.set(offer.room, [offer]);
    }

    return <div className="shell inner">
        <div className="crumb"><Link href="/hotels">ค้นหาโรงแรม</Link><Icon name="right" size={13}/>{h.name}</div>
        <section className="hotel-lead">
            <div className="lead-photo"><img src={h.img} alt={h.name}/></div>
            <div className="lead-body">
                <span className="lead-kicker"><Icon name="pin" size={17}/>{h.area} · {h.city}</span>
                <h1>{h.name}</h1><p>{h.description}</p>
                <div className="lead-stats">
                    <span><Icon name="ticket"/>{all.reduce((n, o) => n + o.available, 0)} ใบในระบบ</span>
                    <span><Icon name="users"/>{new Set(all.map(o => o.room)).size} ประเภทห้อง</span>
                </div>
                <Favorite id={h.id} state={state} mutate={mutate}/>
            </div>
        </section>
        <div className="detail-layout">
            <section>
                <div className="offer-heading"><div><h2>ประเภทห้องพัก</h2><p>เลือกห้องพักและแพ็กเกจที่เหมาะกับทริปของคุณ</p></div></div>
                <div className="offer-tools">
                    <div className="tabs">
                        {([['', 'ทั้งหมด'], ['digital', 'E-Voucher'], ['paper', 'ฉบับกระดาษ']] as const).map(([value, label]) =>
                            <button key={value} className={type === value ? 'active' : ''} onClick={() => setType(value)}>{label}</button>)}
                    </div>
                    <label className="sorter"><Icon name="sort" size={16}/>
                        <select aria-label="เรียงข้อเสนอ" value={sort} onChange={e => setSort(e.target.value)}>
                            <option value="recommended">แนะนำ</option><option value="price">ราคาต่ำสุด</option>
                        </select><Icon name="chevron" size={14}/>
                    </label>
                </div>
                <div className="offers">
                    {roomGroups.size ? Array.from(roomGroups, ([room, batches]) => {
                        const grouped = new Map<string, Offer[]>();
                        for (const batch of batches) { const key=type?batchPackageKey(batch):variantGroupKey(batch); const matches=grouped.get(key); if(matches) matches.push(batch); else grouped.set(key,[batch]); }
                        const packages=Array.from(grouped.values()).map(lots=>lots.sort((a,b)=>a.expires.localeCompare(b.expires)||a.id.localeCompare(b.id)));
                        return <section key={room} aria-label={'ประเภทห้อง ' + room} style={{ border: '1px solid var(--lgj-line)', borderRadius: 14, overflow: 'hidden', background: 'var(--lgj-surface)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 14 }}>
                                <img src={batches[0].reviewPhotos?.[0] ? '/api/review-photos/' + batches[0].reviewPhotos[0] : h.img}
                                    alt={'รูปห้อง ' + room} loading="lazy" style={{ width: 76, height: 68, objectFit: 'cover', borderRadius: 8, flexShrink: 0 }}/>
                                <div><h3 style={{ margin: 0 }}>{room}</h3><small>{packages.length} แพ็กเกจให้เลือก</small></div>
                            </div>
                            {packages.map((lots, index) => {
                                const digitalLots = lots.filter(l => l.type !== 'paper');
                                const paperLots = lots.filter(l => l.type === 'paper');
                                const o = digitalLots[0] || paperLots[0] || lots[0];
                                const digitalAvail = digitalLots.reduce((n, lot) => n + lot.available, 0);
                                const paperAvail = paperLots.reduce((n, lot) => n + lot.available, 0);
                                const total = digitalAvail + paperAvail;
                                const paperShipping = paperLots[0]?.shippingFee ?? DEFAULT_PAPER_SHIPPING_FEE_SATANG;
                                return (
                                <article key={o.id} className="offer-row" style={{ border: 0, borderTop: '1px solid var(--lgj-line)', borderRadius: 0, gap: 0 }}>
                                    <div className="offer-main" style={{ padding: '14px 16px' }}>
                                        <h4 style={{ margin: 0, fontSize: 15 }}>แพ็กเกจ {index + 1} · {o.nights} คืน · {o.guests} คน</h4>
                                        <div className="minor-line"><Icon name="bed" size={16}/>{o.breakfast ? 'รวมอาหารเช้า' : 'ไม่รวมอาหารเช้า'} · ใช้ถึง {date(o.expires)}</div>
                                        <div className="stock-type-pills" style={{ marginTop: 8 }}>
                                            {digitalAvail > 0 ? <span className="stock-type-pill digital">E-Voucher เหลือ <b>{digitalAvail}</b> ใบ (ฟรีค่าส่ง)</span> : null}
                                            {paperAvail > 0 ? <span className="stock-type-pill paper">ฉบับกระดาษ เหลือ <b>{paperAvail}</b> ใบ (+{money(paperShipping)} ค่าส่ง)</span> : null}
                                        </div>
                                        <p style={{ margin: '8px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--lgj-text-muted)', whiteSpace: 'pre-line' }}>
                                            {o.terms.length > 180 ? o.terms.slice(0, 180) + '…' : o.terms}
                                        </p>
                                        <Link className="text-link review-link" href={'/offers/' + o.id + '#review'}><Icon name="book" size={16}/> อ่านรีวิวและเงื่อนไขทั้งหมด</Link>
                                    </div>
                                    <div className="offer-action">
                                        <small>เหลือรวม {total} ใบ</small><b>{money(o.price)}</b>
                                        <Link className="blue-button" href={'/offers/' + o.id}>ดูรายละเอียด</Link>
                                    </div>
                                </article>);})}
                        </section>;}) : <Empty title="ยังไม่มีข้อเสนอประเภทนี้" body="ลองดูวอยเชอร์ประเภทอื่นหรือกลับมาใหม่ภายหลัง"/>}
                </div>
            </section>
            <aside className="safety"><span className="icon-tile"><Icon name="shield" size={25}/></span>
                <h3>ซื้อผ่าน Let&apos;s Go Ja</h3>
                <p>{state.config?.appEnv === 'production' ? `ชำระด้วยการโอนเข้าบัญชี${state.settings.receivingBank?.bankName ? ` (${state.settings.receivingBank.bankName})` : ''}และแนบสลิปให้แอดมินตรวจสอบ` : 'ระบบพักเงินจนกว่าคุณจะยืนยันว่าได้รับวอยเชอร์แล้ว'}</p>
                <hr/>
                <p><Icon name="calendar" size={17}/> หลังได้รับวอยเชอร์ ติดต่อโรงแรมเพื่อจองวันเข้าพักตามเงื่อนไขของใบที่ซื้อ</p>
                {state.config?.appEnv === 'production' ? null : <small>ข้อมูลราคาและวอยเชอร์จำลองสำหรับทดลองใช้งาน</small>}
            </aside>
        </div>
    </div>;
}
export function OfferDetail({ offer: o, state }: {
    offer: Offer;
    state: AppState;
}) {
    const h = state.hotels.find(h => h.id === o.hotelId)!;
    const [selectedType, setSelectedType] = useState<'digital' | 'paper'>(o.type === 'paper' ? 'paper' : 'digital');
    useEffect(() => {
        setSelectedType(o.type === 'paper' ? 'paper' : 'digital');
    }, [o.id, o.type]);

    const groupKey = variantGroupKey(o);
    const siblings = state.offers.filter(c => c.id === o.id || (available(c) && variantGroupKey(c) === groupKey));
    const digitalLots = siblings.filter(c => c.type !== 'paper' && available(c)).sort((a, b) => a.expires.localeCompare(b.expires) || a.id.localeCompare(b.id));
    const paperLots = siblings.filter(c => c.type === 'paper' && available(c)).sort((a, b) => a.expires.localeCompare(b.expires) || a.id.localeCompare(b.id));
    const digitalAvail = digitalLots.reduce((sum, c) => sum + c.available, 0);
    const paperAvail = paperLots.reduce((sum, c) => sum + c.available, 0);
    const digitalOffer = digitalLots[0] || (o.type !== 'paper' ? o : undefined);
    const paperOffer = paperLots[0] || (o.type === 'paper' ? o : undefined);
    const activeOffer = (selectedType === 'paper' ? paperOffer : digitalOffer) || o;
    const activeAvail = activeOffer.type === 'paper' ? (paperAvail || activeOffer.available) : (digitalAvail || activeOffer.available);
    const paperShippingFee = paperOffer?.shippingFee ?? DEFAULT_PAPER_SHIPPING_FEE_SATANG;

    return <div className="shell inner"><div className="crumb"><Link href="/hotels">ค้นหาโรงแรม</Link><Icon name="right" size={13}/><Link href={'/hotels/' + h.id}>{h.name}</Link><Icon name="right" size={13}/>รายละเอียดวอยเชอร์</div><div className="offer-detail"><div><img className="detail-img" src={h.img} alt={h.name}/><div className="offer-copy"><span className="lead-kicker"><Icon name="pin" size={16}/>{h.city}</span><h1>{h.name}</h1><h2>{activeOffer.room}</h2><div className="tagrow"><span>{activeOffer.nights} คืน · {activeOffer.guests} คน</span><span>{typeText(activeOffer)}</span><span>{activeOffer.breakfast ? 'รวมอาหารเช้า' : 'ไม่รวมอาหารเช้า'}</span>{!activeOffer.stayDays?.length ? <span>{activeOffer.weekend ? 'ใช้คืนเสาร์ได้ตามเงื่อนไข' : 'งดใช้คืนเสาร์'}</span> : null}</div><h3>เงื่อนไขวอยเชอร์</h3><p className="voucher-terms">{activeOffer.terms}</p><div className="info-list"><VoucherDetailsRows offer={activeOffer}/><p className="notice">การซื้อวอยเชอร์ยังไม่ยืนยันห้องพัก กรุณาติดต่อโรงแรมเพื่อสำรองห้องพักตามเงื่อนไข</p>{activeOffer.blackouts?.length ? <p><b>วันที่งดใช้</b> {activeOffer.blackouts.map(date).join(', ')}</p> : null}<p><b>สิทธิ์เด็ก</b> {activeOffer.children || 'สอบถามโรงแรมก่อนจอง'}</p><p><b>จองล่วงหน้า</b> {activeOffer.bookingNotice || 'สอบถามโรงแรมก่อนจอง'}</p><p><b>ค่าบังคับเพิ่มเติม</b> {activeOffer.mandatoryFees === null ? 'ยังไม่ทราบ กรุณาตรวจสอบเงื่อนไข' : money(activeOffer.mandatoryFees)}</p><p><b>การโอนสิทธิ์</b> {activeOffer.transfer || 'ตามเงื่อนไขของโรงแรม'}</p><p><b>ค่าจัดส่ง</b> {activeOffer.type === 'paper' ? `${money(activeOffer.shippingFee)} (${activeOffer.shippingFeeType === 'per-item' ? 'ต่อใบ' : 'ต่อคำสั่งซื้อ'})` : 'ฟรี (ส่งออนไลน์)'}</p></div><section id="review"><h3>รูปห้องพักและรีวิว</h3>{activeOffer.review?.trim() && activeOffer.review.trim() !== 'ไม่มี' ? <p>{activeOffer.review}</p> : null}<StayGallery key={activeOffer.id} hotel={h.name} cover={h.img} room={activeOffer.room} reviewPhotos={activeOffer.reviewPhotos}/></section></div></div><aside className="purchase">
        <div className="delivery-choice-wrap">
            <small className="delivery-choice-title">รูปแบบการรับวอยเชอร์</small>
            <div className="delivery-choice-grid" role="group" aria-label="รูปแบบการรับวอยเชอร์">
                <button type="button" className={`delivery-choice-card ${activeOffer.type !== 'paper' ? 'is-active' : ''}`} disabled={!digitalOffer || digitalAvail === 0} onClick={() => setSelectedType('digital')}>
                    <b>E-Voucher</b>
                    <small>{digitalAvail > 0 ? `ฟรีค่าส่ง · เหลือ ${digitalAvail} ใบ` : 'หมดชั่วคราว'}</small>
                </button>
                <button type="button" className={`delivery-choice-card ${activeOffer.type === 'paper' ? 'is-active' : ''}`} disabled={!paperOffer || paperAvail === 0} onClick={() => setSelectedType('paper')}>
                    <b>ฉบับกระดาษ</b>
                    <small>{paperAvail > 0 ? `+${money(paperShippingFee)} / ออเดอร์ · เหลือ ${paperAvail} ใบ` : 'หมดชั่วคราว'}</small>
                </button>
            </div>
        </div>
        <hr /><small>ราคาวอยเชอร์ต่อใบ</small><strong>{money(activeOffer.price)}</strong><div className="avail">เหลือ {activeAvail} ใบ · {typeText(activeOffer)}{activeOffer.type === 'paper' ? ` · ค่าส่ง +${money(activeOffer.shippingFee)}` : ''}</div><PriceComparison comparison={activeOffer.comparison}/>{available(activeOffer) && !activeOffer.requiresRealPayment ? <Link className="blue-button" href={state.me ? '/checkout/' + activeOffer.id : '/login?returnTo=' + encodeURIComponent('/checkout/' + activeOffer.id)}>เลือกซื้อวอยเชอร์</Link> : <button className="blue-button" disabled>วอยเชอร์หมดหรือยังไม่พร้อมขาย</button>}<p><Icon name="shield" size={17}/> {state.config?.appEnv==='production'?`โอนเข้า${state.settings.receivingBank?.bankName || 'ธนาคารกสิกรไทย'}และแนบสลิปเพื่อให้แอดมินตรวจยอด`:"พักเงินจนกว่าคุณจะยืนยันรับ"}</p><hr /><p>ซื้อวอยเชอร์แล้วติดต่อโรงแรมเพื่อจองวันเข้าพัก การจองขึ้นอยู่กับห้องว่าง</p>{state.config?.appEnv==='production'?null:<p className="mock-note">ราคา วอยเชอร์ และการชำระเงินเป็นข้อมูลจำลอง</p>}</aside></div><div className="mobile-purchase"><div><small>{typeText(activeOffer)} · เหลือ {activeAvail} ใบ{activeOffer.type === 'paper' ? ` (+${money(activeOffer.shippingFee)})` : ''}</small><strong>{money(activeOffer.price)}</strong></div>{available(activeOffer)&&!activeOffer.requiresRealPayment?<Link className="blue-button" href={state.me ? "/checkout/"+activeOffer.id : "/login?returnTo="+encodeURIComponent("/checkout/"+activeOffer.id)}>ซื้อวอยเชอร์</Link>:<button className="blue-button" disabled>{activeOffer.requiresRealPayment?'รอเปิดระบบชำระเงินจริง':'หมดแล้ว'}</button>}</div></div>; }
function PriceComparison({ comparison: c }: {
    comparison?: Record<string, unknown>;
}) { if (!c)
    return null; const savings = typeof c.savings === 'number' ? c.savings : null; return <div className="price-comparison"><small>ราคาเทียบจองตรง · {date(String(c.stayDate || ''))}</small>{savings !== null ? <><div className="amount"><span>จองตรงรวมค่าใช้จ่าย</span><b>{money(Number(c.directTotal))}</b></div><div className="amount"><span>วอยเชอร์รวมค่าใช้จ่าย</span><b>{money(Number(c.voucherTotal))}</b></div><p className={savings > 0 ? 'saving' : ''}>{savings > 0 ? `ประหยัด ${money(savings)} (${c.savingsPercent}%)` : savings === 0 ? 'ราคาเท่ากับจองตรง' : `สูงกว่าจองตรง ${money(-savings)}`}</p></> : <p className="mock-note">{String(c.reason || 'ยังไม่มีเรตที่เงื่อนไขตรงกัน')}</p>}</div>; }
