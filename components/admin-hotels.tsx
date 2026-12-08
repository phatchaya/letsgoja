'use client';
import { useMemo, useState } from 'react';
import { AppState, Field, Hotel, Icon, Mutate, date, money } from './ui';

export function AdminHotels({ state, mutate }: { state: AppState; mutate: Mutate }) {
    const [tab, setTab] = useState<'hotels' | 'rates'>('hotels');
    const [search, setSearch] = useState('');
    const [editing, setEditing] = useState<Hotel | 'new' | null>(null);
    const [busy, setBusy] = useState(false);
    const [rateHotelId, setRateHotelId] = useState(state.hotels[0]?.id || '');

    const filteredHotels = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return state.hotels;
        return state.hotels.filter(h =>
            [h.name, h.thai, h.city, h.area, h.aliases, ...(h.rooms || [])].join(' ').toLowerCase().includes(q)
        );
    }, [state.hotels, search]);

    const rates = state.admin?.rates || state.rates || [];

    return (
        <div className="admin-stack">
            <div className="admin-page-head">
                <div>
                    <h1>โรงแรมและห้องพักกลาง</h1>
                    <p>จัดการฐานข้อมูลกลางของโรงแรม ประเภทห้องพัก และราคาอ้างอิงจองตรง (ไม่แก้ไขราคาขายของเอเจนซี่)</p>
                </div>
                <button type="button" className="admin-btn-primary" onClick={() => setEditing('new')}>
                    <Icon name="plus" size={16} /> เพิ่มโรงแรมใหม่
                </button>
            </div>

            <div className="admin-filter-pills">
                <button type="button" className={`admin-pill ${tab === 'hotels' ? 'is-active' : ''}`} onClick={() => setTab('hotels')}>
                    ฐานข้อมูลโรงแรม ({state.hotels.length})
                </button>
                <button type="button" className={`admin-pill ${tab === 'rates' ? 'is-active' : ''}`} onClick={() => setTab('rates')}>
                    ราคาอ้างอิงจองตรง / OTA ({rates.length})
                </button>
            </div>

            {tab === 'hotels' ? (
                <>
                    <div className="admin-toolbar">
                        <div className="admin-search-box">
                            <Icon name="search" size={16} />
                            <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="ค้นหาชื่อโรงแรม จังหวัด ย่าน หรือประเภทห้องพัก..." />
                        </div>
                    </div>

                    <div className="admin-hotel-grid">
                        {filteredHotels.map(h => {
                            const hotelOffers = state.offers.filter(o => o.hotelId === h.id && o.status !== 'draft');
                            const sellerIds = Array.from(new Set(hotelOffers.map(o => o.storeId)));
                            const sellerNames = sellerIds.map(id => state.stores.find(s => s.id === id)?.name || id);
                            const rooms = Array.from(new Set([...(h.rooms || []), ...hotelOffers.map(o => o.room)])).filter(Boolean);
                            return (
                                <article key={h.id} className="admin-card admin-hotel-card">
                                    <img src={h.img || '/images/hotel-placeholder.webp'} alt="" className="admin-hotel-img" />
                                    <div className="admin-stack admin-grow">
                                        <div className="admin-row-between">
                                            <div>
                                                <h3>{h.name}</h3>
                                                {h.thai && <small className="admin-muted">{h.thai}</small>}
                                            </div>
                                            <button type="button" className="admin-btn-secondary" onClick={() => setEditing(h)}>แก้ไข</button>
                                        </div>
                                        <p className="admin-muted"><Icon name="pin" size={13} /> {h.area ? `${h.area}, ` : ''}{h.city}</p>
                                        <p className="admin-muted">ห้องพัก ({rooms.length}): {rooms.slice(0, 4).join(', ')}{rooms.length > 4 ? ` +${rooms.length - 4}` : ''}</p>
                                        <p className="admin-muted">เอเจนซี่ที่ขาย: {sellerNames.length ? sellerNames.join(', ') : 'ยังไม่มีรายการขาย'}</p>
                                    </div>
                                </article>
                            );
                        })}
                        {!filteredHotels.length && <div className="admin-empty">ไม่พบโรงแรมที่ค้นหา</div>}
                    </div>
                </>
            ) : (
                <div className="admin-two-col">
                    <section className="admin-card admin-stack">
                        <h2>เพิ่มราคาอ้างอิงจองตรง (Direct / OTA Rate)</h2>
                        <form className="admin-stack" onSubmit={async e => {
                            e.preventDefault();
                            if (busy) return;
                            setBusy(true);
                            const f = new FormData(e.currentTarget);
                            try {
                                await mutate('rate.save', {
                                    hotelId: rateHotelId,
                                    room: f.get('room'),
                                    price: Math.round(Number(f.get('price')) * 100),
                                    stayDate: f.get('stayDate'),
                                    validUntil: f.get('validUntil'),
                                    source: f.get('source'),
                                    nights: Number(f.get('nights')),
                                    guests: Number(f.get('guests')),
                                    breakfast: f.has('breakfast'),
                                    weekend: f.has('weekend'),
                                    blackouts: String(f.get('blackouts') || '').split(',').map(s => s.trim()).filter(Boolean),
                                    mandatoryComplete: f.has('mandatoryComplete'),
                                    recommendedLow: f.get('recommendedLow') ? Math.round(Number(f.get('recommendedLow')) * 100) : null,
                                    recommendedHigh: f.get('recommendedHigh') ? Math.round(Number(f.get('recommendedHigh')) * 100) : null,
                                    children: f.get('children'),
                                    bookingNotice: f.get('bookingNotice'),
                                    transfer: f.get('transfer'),
                                });
                                e.currentTarget.reset();
                            } finally { setBusy(false); }
                        }}>
                            <Field label="โรงแรม">
                                <select value={rateHotelId} onChange={e => setRateHotelId(e.target.value)}>
                                    {state.hotels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                                </select>
                            </Field>
                            <Field label="ประเภทห้องพัก (Room Type)">
                                <input name="room" required maxLength={100} list="admin-hotel-rooms" />
                                <datalist id="admin-hotel-rooms">
                                    {Array.from(new Set(state.offers.filter(o => o.hotelId === rateHotelId).map(o => o.room))).map(r => (
                                        <option key={r} value={r} />
                                    ))}
                                </datalist>
                            </Field>
                            <div className="admin-kpi-grid-2">
                                <Field label="ราคาอ้างอิงรวมภาษี (บาท)"><input name="price" type="number" min={1} step="0.01" required /></Field>
                                <Field label="จำนวนคืน"><input name="nights" type="number" min={1} max={30} defaultValue={1} required /></Field>
                                <Field label="จำนวนผู้ใหญ่"><input name="guests" type="number" min={1} max={12} defaultValue={2} required /></Field>
                                <Field label="วันพักอ้างอิง"><input name="stayDate" type="date" required /></Field>
                                <Field label="เรตใช้ได้ถึง"><input name="validUntil" type="date" required /></Field>
                                <Field label="วันงดใช้ (คั่นด้วยจุลภาค)"><input name="blackouts" placeholder="2027-01-01" /></Field>
                                <Field label="ราคาแนะนำต่ำสุด (บาท)"><input name="recommendedLow" type="number" min={1} step="0.01" /></Field>
                                <Field label="ราคาแนะนำสูงสุด (บาท)"><input name="recommendedHigh" type="number" min={1} step="0.01" /></Field>
                            </div>
                            <div className="admin-chips">
                                <label className="check-field"><input name="breakfast" type="checkbox" defaultChecked /> รวมอาหารเช้า</label>
                                <label className="check-field"><input name="weekend" type="checkbox" /> ใช้คืนเสาร์ได้</label>
                                <label className="check-field"><input name="mandatoryComplete" type="checkbox" defaultChecked /> รวมภาษีครบแล้ว</label>
                            </div>
                            <Field label="เงื่อนไขเด็ก"><input name="children" required maxLength={2000} /></Field>
                            <Field label="เงื่อนไขจองล่วงหน้า"><input name="bookingNotice" required maxLength={2000} /></Field>
                            <Field label="เงื่อนไขโอนสิทธิ์"><input name="transfer" required maxLength={2000} /></Field>
                            <Field label="แหล่งอ้างอิง / OTA"><textarea name="source" rows={2} maxLength={1000} required /></Field>
                            <button className="admin-btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกเรตอ้างอิง'}</button>
                        </form>
                    </section>

                    <section className="admin-card admin-stack">
                        <h2>ราคาอ้างอิงที่บันทึกไว้ ({rates.length})</h2>
                        <div className="admin-list-stack">
                            {rates.length ? rates.map((rate, i) => (
                                <div key={String(rate.id || i)} className="admin-subpanel">
                                    <strong>{state.hotels.find(h => h.id === rate.hotelId)?.name || String(rate.hotelId)}</strong>
                                    <p>{String(rate.room)} · <b>{money(Number(rate.price))}</b></p>
                                    <small className="admin-muted">วันพัก {date(String(rate.stayDate))} · ถึง {date(String(rate.validUntil))} · {String(rate.source)}</small>
                                </div>
                            )) : <p className="admin-muted">ยังไม่มีเรตอ้างอิง</p>}
                        </div>
                    </section>
                </div>
            )}

            {editing && (
                <div className="admin-drawer-backdrop" onClick={() => setEditing(null)}>
                    <aside className="admin-drawer" onClick={e => e.stopPropagation()} aria-label="ข้อมูลโรงแรม">
                        <div className="admin-drawer-head">
                            <h3>{editing === 'new' ? 'เพิ่มโรงแรมใหม่เข้าระบบ' : `แก้ไขโรงแรม: ${editing.name}`}</h3>
                            <button type="button" className="admin-icon-btn" onClick={() => setEditing(null)}><Icon name="close" size={18} /></button>
                        </div>
                        <form className="admin-drawer-body admin-stack" onSubmit={async e => {
                            e.preventDefault();
                            if (busy) return;
                            const f = new FormData(e.currentTarget);
                            setBusy(true);
                            try {
                                await mutate('hotel.save', {
                                    id: editing === 'new' ? undefined : editing.id,
                                    name: f.get('name'),
                                    thai: f.get('thai'),
                                    city: f.get('city'),
                                    area: f.get('area'),
                                    aliases: f.get('aliases'),
                                    feature: f.get('feature'),
                                    description: f.get('description'),
                                    official: f.get('official'),
                                    img: f.get('img'),
                                    rooms: String(f.get('rooms') || '').split('\n').map(s => s.trim()).filter(Boolean),
                                });
                                setEditing(null);
                            } finally { setBusy(false); }
                        }}>
                            <Field label="ชื่อโรงแรม (ภาษาอังกฤษ / ชื่อหลัก)"><input name="name" required maxLength={200} defaultValue={editing === 'new' ? '' : editing.name} /></Field>
                            <Field label="ชื่อโรงแรมภาษาไทย"><input name="thai" maxLength={200} defaultValue={editing === 'new' ? '' : editing.thai} /></Field>
                            <div className="admin-kpi-grid-2">
                                <Field label="จังหวัด / เมือง"><input name="city" required maxLength={100} defaultValue={editing === 'new' ? '' : editing.city} /></Field>
                                <Field label="ย่าน / ทำเล"><input name="area" maxLength={100} defaultValue={editing === 'new' ? '' : editing.area} /></Field>
                            </div>
                            <Field label="สิ่งอำนวยความสะดวกหลัก"><input name="feature" maxLength={1000} defaultValue={editing === 'new' ? '' : editing.feature} placeholder="เช่น สระว่ายน้ำ ฟิตเนส ริมทะเล" /></Field>
                            <Field label="รูปภาพโรงแรม (URL หรือ path ในระบบ)"><input name="img" maxLength={1000} defaultValue={editing === 'new' ? '/images/hotel-placeholder.webp' : editing.img} /></Field>
                            <Field label="เว็บไซต์ทางการของโรงแรม"><input name="official" maxLength={1000} defaultValue={editing === 'new' ? '' : editing.official} placeholder="https://..." /></Field>
                            <Field label="คำค้นเพิ่มเติม (Aliases)"><input name="aliases" maxLength={500} defaultValue={editing === 'new' ? '' : editing.aliases} /></Field>
                            <Field label="ประเภทห้องพัก (หนึ่งห้องต่อบรรทัด)"><textarea name="rooms" rows={4} defaultValue={editing === 'new' ? '' : (editing.rooms || []).join('\n')} placeholder={'Deluxe Garden View\nDeluxe Pool View'} /></Field>
                            <Field label="รายละเอียดโรงแรม"><textarea name="description" rows={3} maxLength={4000} defaultValue={editing === 'new' ? '' : editing.description} /></Field>
                            <button className="admin-btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกข้อมูลโรงแรม'}</button>
                        </form>
                    </aside>
                </div>
            )}
        </div>
    );
}
