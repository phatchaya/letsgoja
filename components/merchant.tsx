'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Mutate, Offer, Field, Head, Badge, Demo, Product, Amount, Empty, AuthNeeded, money, Icon } from './ui';
import { BrandHome } from './brand';
import { VoucherDetailsRows } from './voucher-details';
import { VoucherFileDownloads, uploadVoucherFiles } from './voucher-files';
import { voucherFileLimitMB, voucherFileTypes, voucherImageLimitMB, voucherPdfLimitMB } from '../lib/voucher-file-format';
import { reviewPhotoLimitMB, reviewPhotoLimitBytes } from '../lib/review-photo';
import { stayDayLabels, voucherStayDays, type VoucherStayDay } from '../lib/voucher-details';
import { parseVoucherSerialFile } from '../lib/voucher-serial-import';
import { PartnerDashboard } from './partner-dashboard';
import { PartnerVouchers } from './partner-vouchers';
import { PartnerStock, StockDrawer, type StockDrawerMode } from './partner-stock';
import { PartnerOrders } from './partner-orders';
import { PartnerRevenue } from './partner-revenue';
import type { PartnerLedgerEntry, PartnerSection, PartnerUnit } from './partner-helpers';

const navItems: { key: PartnerSection; label: string; icon: string }[] = [
  { key: 'dashboard', label: 'แดชบอร์ด', icon: 'home' },
  { key: 'orders', label: 'คำสั่งซื้อ', icon: 'fileText' },
  { key: 'vouchers', label: 'วอยเชอร์ที่ลงขาย', icon: 'ticket' },
  { key: 'stock', label: 'สต็อกและคลัง', icon: 'layers' },
  { key: 'revenue', label: 'รายได้', icon: 'chart' },
  { key: 'profile', label: 'โปรไฟล์พาร์ตเนอร์', icon: 'user' },
];

export function Merchant({ state, mutate, onLogout }: {
  state: AppState;
  mutate: Mutate;
  onLogout?: () => Promise<void>;
}) {
  const [section, setSection] = useState<PartnerSection>('dashboard');
  const [sectionFilter, setSectionFilter] = useState<string>('');
  const [editing, setEditing] = useState(false);
  const [edit, setEdit] = useState<Offer | null | undefined>(undefined);
  const [template, setTemplate] = useState<Offer | null>(null);
  const [copyTerms, setCopyTerms] = useState(false);

  const [mobileMenu, setMobileMenu] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<StockDrawerMode>('replenish');
  const [drawerLot, setDrawerLot] = useState<Offer | undefined>(undefined);

  const [units, setUnits] = useState<PartnerUnit[]>([]);
  const [ledger, setLedger] = useState<PartnerLedgerEntry[]>([]);
  const [stockLoading, setStockLoading] = useState(false);

  const store = state.stores.find(s => s.ownerId === state.me?.id);
  const isApprovedAgency = Boolean(store && store.type === 'agency' && store.status === 'approved');

  const loadPartnerStock = useCallback(async () => {
    if (!isApprovedAgency) return;
    setStockLoading(true);
    try {
      const response = await fetch('/api/partner/stock', { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      setUnits(data.units ?? []);
      setLedger(data.ledger ?? []);
    } finally {
      setStockLoading(false);
    }
  }, [isApprovedAgency]);

  useEffect(() => {
    void loadPartnerStock();
  }, [loadPartnerStock, state.offers.length, state.orders.length]);

  if (!state.me) {
    return <div className="shell inner"><AuthNeeded path="/merchant" /></div>;
  }
  if (!isApprovedAgency || !store) {
    return (
      <div className="shell inner">
        <Empty title="ศูนย์พาร์ตเนอร์" body="เข้าถึงได้เฉพาะเอเจนซี่ที่แอดมินอนุญาต" href="/hotels" label="กลับหน้าโรงแรม" />
      </div>
    );
  }

  const orders = state.orders.filter(o => o.storeId === store.id);
  const offers = state.offers.filter(o => o.storeId === store.id);
  const paidPendingCount = orders.filter(o => o.status === 'paid').length;

  function navigate(target: PartnerSection, filter = '') {
    setSection(target);
    setSectionFilter(filter);
    setEditing(false);
    setMobileMenu(false);
  }

  function openNewOffer() {
    setEdit(null);
    setTemplate(null);
    setCopyTerms(false);
    setEditing(true);
    setMobileMenu(false);
  }

  function openEditOffer(offer: Offer) {
    setEdit(offer);
    setTemplate(null);
    setCopyTerms(false);
    setEditing(true);
  }

  function openCopyOffer(offer: Offer) {
    setEdit(null);
    setTemplate(offer);
    setCopyTerms(true);
    setEditing(true);
  }

  function openNewLotOffer(offer: Offer) {
    setEdit(null);
    setTemplate(offer);
    setCopyTerms(false);
    setEditing(true);
  }

  function openStockDrawer(offer?: Offer, mode: StockDrawerMode = 'replenish') {
    setDrawerLot(offer || offers.find(o => !['archived', 'suspended', 'draft'].includes(o.status)));
    setDrawerMode(mode);
    setDrawerOpen(true);
  }

  return (
    <div className="partner-app">
      <header className="partner-topbar">
        <div className="partner-topbar-left">
          <button type="button" className="partner-icon-btn partner-mobile-only" aria-label="เปิดเมนูพาร์ตเนอร์" onClick={() => setMobileMenu(true)}>
            <Icon name="menu" size={20} />
          </button>
          <BrandHome />
          <span className="partner-topbar-divider" aria-hidden="true" />
          <span className="partner-topbar-title">ศูนย์พาร์ตเนอร์</span>
        </div>

        <div className="partner-topbar-right">
          <div className="partner-popover-wrap">
            <button
              type="button"
              className="partner-icon-btn"
              aria-label="การแจ้งเตือน"
              onClick={() => { setNotifOpen(o => !o); setProfileOpen(false); }}
            >
              <Icon name="bell" size={19} />
              {(state.notifications?.length || paidPendingCount) > 0 && (
                <span className="partner-badge-dot">{Math.min(99, state.notifications?.length || paidPendingCount)}</span>
              )}
            </button>
            {notifOpen && (
              <div className="partner-popover" role="dialog" aria-label="การแจ้งเตือนล่าสุด">
                <div className="row"><b>การแจ้งเตือน</b><button type="button" className="text-link" onClick={() => setNotifOpen(false)}>ปิด</button></div>
                {state.notifications?.length ? state.notifications.slice(0, 5).map(n => (
                  n.orderId ? (
                    <Link key={n.id} href={`/orders/${n.orderId}`} className="partner-popover-item" onClick={() => setNotifOpen(false)}>
                      {n.message || n.title || `อัปเดตออเดอร์ ${n.orderId}`}
                    </Link>
                  ) : (
                    <button key={n.id} type="button" className="partner-popover-item" onClick={() => { setNotifOpen(false); navigate('vouchers'); }}>
                      {n.message || n.title}
                    </button>
                  )
                )) : <p className="muted">ยังไม่มีการแจ้งเตือน</p>}
              </div>
            )}
          </div>

          <button type="button" className="partner-help-btn" onClick={() => { setHelpOpen(true); setNotifOpen(false); setProfileOpen(false); }}>
            <Icon name="help" size={18} />
            <span>ช่วยเหลือ</span>
          </button>

          <div className="partner-popover-wrap">
            <button
              type="button"
              className="partner-account-btn"
              onClick={() => { setProfileOpen(o => !o); setNotifOpen(false); }}
            >
              <span className="partner-avatar-sm"><Icon name="user" size={15} /></span>
              <span>{store.name}</span>
              <Icon name="chevron" size={14} />
            </button>
            {profileOpen && (
              <div className="partner-popover" role="menu">
                <button type="button" className="partner-popover-item" onClick={() => { setProfileOpen(false); navigate('profile'); }}>
                  โปรไฟล์พาร์ตเนอร์
                </button>
                <Link href="/hotels" className="partner-popover-item" onClick={() => setProfileOpen(false)}>
                  ดูหน้าร้านผู้ซื้อ
                </Link>
                {onLogout && (
                  <button type="button" className="partner-popover-item danger-text" onClick={() => { setProfileOpen(false); void onLogout(); }}>
                    ออกจากระบบ
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="partner-body">
        {mobileMenu && <div className="partner-sidebar-backdrop" onClick={() => setMobileMenu(false)} />}
        <aside className={`partner-sidebar ${mobileMenu ? 'open' : ''}`} aria-label="เมนูศูนย์พาร์ตเนอร์">
          <div className="partner-sidebar-head partner-mobile-only">
            <b>{store.name}</b>
            <button type="button" className="partner-icon-btn" aria-label="ปิดเมนู" onClick={() => setMobileMenu(false)}>
              <Icon name="close" size={18} />
            </button>
          </div>
          <nav className="partner-nav">
            {navItems.map(item => {
              const active = !editing && section === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`partner-nav-item ${active ? 'active' : ''}`}
                  onClick={() => navigate(item.key)}
                >
                  <Icon name={item.icon} size={19} />
                  <span>{item.label}</span>
                  {item.key === 'orders' && paidPendingCount > 0 && (
                    <span className="partner-nav-count">{paidPendingCount}</span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <main id="content" tabIndex={-1} className="partner-main">
          {editing ? (
            <div className="partner-stack">
              <div>
                <button type="button" className="secondary button" onClick={() => setEditing(false)}>
                  ← กลับไปรายการวอยเชอร์
                </button>
              </div>
              <OfferEditor
                key={edit?.id || (template ? `${template.id}:${copyTerms ? 'copy' : 'new'}` : 'new')}
                initial={edit || undefined}
                template={template || undefined}
                copyTerms={copyTerms}
                state={state}
                mutate={mutate}
                onDone={() => {
                  setEditing(false);
                  setEdit(undefined);
                  setTemplate(null);
                  setSection('vouchers');
                  void loadPartnerStock();
                }}
              />
            </div>
          ) : section === 'dashboard' ? (
            <PartnerDashboard
              state={state}
              offers={offers}
              orders={orders}
              onNavigate={navigate}
              onCreateOffer={openNewOffer}
              onOpenStockDrawer={offer => openStockDrawer(offer, 'replenish')}
            />
          ) : section === 'orders' ? (
            <PartnerOrders
              key={`orders-${sectionFilter}`}
              state={state}
              orders={orders}
              units={units}
              mutate={mutate}
              initialFilter={sectionFilter || 'all'}
            />
          ) : section === 'vouchers' ? (
            <PartnerVouchers
              key={`vouchers-${sectionFilter}`}
              offers={offers}
              hotels={state.hotels}
              mutate={mutate}
              canChangePrice={state.settings.allowSellerPriceUpdates}
              initialFilter={sectionFilter || 'all'}
              onCreateOffer={openNewOffer}
              onAddStock={offer => openStockDrawer(offer, 'replenish')}
              onEditOffer={openEditOffer}
              onCopyOffer={openCopyOffer}
            />
          ) : section === 'stock' ? (
            <PartnerStock
              state={state}
              offers={offers}
              units={units}
              loading={stockLoading}
              selectedOfferId={sectionFilter || undefined}
              onOpenDrawer={(offer, mode) => openStockDrawer(offer, mode)}
              onCopyLot={openCopyOffer}
              onNewLot={openNewLotOffer}
              onBackToVouchers={() => navigate('vouchers')}
            />
          ) : section === 'revenue' ? (
            <PartnerRevenue
              state={state}
              offers={offers}
              orders={orders}
              ledger={ledger}
              mutate={mutate}
            />
          ) : (
            <div className="partner-stack">
              <div className="partner-page-head">
                <div>
                  <h1>โปรไฟล์พาร์ตเนอร์</h1>
                  <p>ข้อมูลเอเจนซี่และรายละเอียดผู้ประสานงานภายใน</p>
                </div>
              </div>
              <StoreForm state={state} mutate={mutate} />
            </div>
          )}
        </main>
      </div>

      <StockDrawer
        open={drawerOpen}
        mode={drawerMode}
        lot={drawerLot}
        offers={offers}
        state={state}
        mutate={mutate}
        onClose={() => setDrawerOpen(false)}
        onSelectLot={setDrawerLot}
        onModeChange={setDrawerMode}
        onLaunchCopy={openCopyOffer}
        onLaunchNew={openNewLotOffer}
        onSuccess={() => { void loadPartnerStock(); }}
      />

      {helpOpen && (
        <div className="preview-overlay" role="dialog" aria-modal="true" aria-labelledby="partner-help-title" onClick={() => setHelpOpen(false)}>
          <div className="preview panel partner-stack" onClick={e => e.stopPropagation()}>
            <div className="row">
              <h2 id="partner-help-title">คู่มือการใช้งานศูนย์พาร์ตเนอร์</h2>
              <button type="button" className="secondary button" aria-label="ปิดความช่วยเหลือ" onClick={() => setHelpOpen(false)}>
                <Icon name="close" />
              </button>
            </div>
            <p>1. <b>ลงขายวอยเชอร์ใหม่:</b> กรอกเงื่อนไข ต้นทุน ราคา และแนบไฟล์วอยเชอร์พร้อมเลข No. จากนั้นส่งให้แอดมินอนุมัติ</p>
            <p>2. <b>เพิ่มสต็อก:</b> กด "เพิ่มสต็อก" เพื่อเติมล็อตเดิม, คัดลอกจากล็อตเดิม หรือสร้างล็อตใหม่ภายใต้โรงแรมและห้องพักเดิม</p>
            <p>3. <b>คำสั่งซื้อ:</b> เมื่อแอดมินตรวจยอดโอนแล้ว สถานะจะเปลี่ยนเป็น "ชำระแล้ว · รอร้านส่งมอบ" ให้กดเลือก Voucher No. หรือกรอกเลขพัสดุ</p>
            <p>4. <b>รายได้:</b> ค่าธรรมเนียมระบบคิดจากกำไรต่อใบ ({state.settings.feeBps / 100}%) และปล่อยยอดสุทธิเมื่อผู้ซื้อกดยืนยันรับ</p>
            <div className="actions"><button type="button" className="blue-button" onClick={() => setHelpOpen(false)}>เข้าใจแล้ว</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
function StoreForm({ state, mutate }: {
    state: AppState;
    mutate: Mutate;
}) { const store = state.stores.find(s => s.ownerId === state.me?.id), [busy, setBusy] = useState(false); return <form className="panel stack store-form" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const f = new FormData(e.currentTarget); try {
    await mutate('store.save', Object.fromEntries(f.entries()));
}
finally {
    setBusy(false);
} }}><h2>{store ? 'โปรไฟล์และข้อมูลร้าน' : 'ยื่นขอเปิดร้าน'}</h2>{store ? <Badge status={store.status}/> : null}<input type="hidden" name="reviewOwner" value={store?.reviewOwner || state.me?.name || ''}/><input type="hidden" name="source" value={store?.source || ''}/><div className="form-grid"><Field label="ชื่อร้านสาธารณะ"><input name="name" defaultValue={store?.name} maxLength={80} required/></Field><Field label="ประเภทพาร์ตเนอร์"><select name="type" defaultValue="agency"><option value="agency">เอเจนซี่</option></select></Field></div><Field label="แนะนำร้าน"><textarea name="bio" rows={3} defaultValue={store?.bio} maxLength={1500} required/></Field><div className="form-grid"><Field label="ลิงก์ช่องทางรีวิว"><input name="reviewUrl" type="url" defaultValue={store?.reviewUrl} placeholder="https://…" maxLength={500}/></Field><Field label="ผู้ประสานงานภายใน (เฉพาะร้านและแอดมิน)"><input name="coordinator" defaultValue={store?.coordinator} maxLength={200}/></Field></div><button className="blue-button" disabled={busy}>{busy ? 'กำลังบันทึก…' : store?.status === 'approved' ? 'บันทึกโปรไฟล์ร้าน' : 'ส่งข้อมูลร้านให้แอดมินตรวจสอบ'}</button></form>; }
type Draft = {
    hotelId: string;
    room: string;
    price: number;
    quantity: number;
    type: string;
    nights: number;
    guests: number;
    breakfast: boolean | '';
    weekend: boolean | '';
    validFrom: string;
    stayDays: VoucherStayDay[];
    stayExclusions: string;
    bookingEmail: string;
    expires: string;
    terms: string;
    review: string;
    reviewOwner: string;
    source: string;
    blackouts: string;
    mandatoryFees: string;
    shippingFee: number;
    children: string;
    bookingNotice: string;
    transfer: string;
    rooms: number; childCount: number; inclusions: string; bookBy: string; cancellationTerms: string;
    weekendSurcharge: number; extraBedCharge: number; childSurcharge: number;
    cost: string; dispatchDays: number; shippingFeeType: string; deliveryMode: string;
    resaleConfirmed: boolean; publishOnApproval: boolean;
};
export function OfferEditor({ initial, template, copyTerms = false, state, mutate, onDone }: {
    initial?: Offer;
    template?: Offer;
    copyTerms?: boolean;
    state: AppState;
    mutate: Mutate;
    onDone: () => void;
}) {
    const store = state.stores.find(s => s.ownerId === state.me?.id);
    const seed = initial ?? (copyTerms ? template : undefined);
    const [draft, setDraft] = useState<Draft>(() => ({
        hotelId: seed?.hotelId ?? template?.hotelId ?? '', room: seed?.room ?? template?.room ?? '',
        price: (seed?.price ?? 0) / 100, quantity: initial?.quantity ?? 0,
        type: seed?.type ?? 'digital', nights: seed?.nights ?? 0, guests: seed?.guests ?? 0,
        breakfast: seed?.breakfast ?? '', weekend: seed?.weekend ?? '',
        expires: seed?.expires ?? '', validFrom: seed?.validFrom ?? '',
        stayDays: seed?.stayDays ?? [], stayExclusions: seed?.stayExclusions ?? '',
        bookingEmail: seed?.bookingEmail ?? '', terms: seed?.terms ?? '',
        review: seed?.review ?? '', reviewOwner: seed?.reviewOwner ?? store?.reviewOwner ?? '',
        source: seed?.source ?? store?.source ?? '', blackouts: seed?.blackouts?.join(', ') ?? '',
        mandatoryFees: seed?.mandatoryFees == null ? '' : String(seed.mandatoryFees / 100),
        shippingFee: (seed?.shippingFee ?? 0) / 100, children: seed?.children ?? '',
        bookingNotice: seed?.bookingNotice ?? '', transfer: seed?.transfer ?? '',
        rooms: seed?.rooms ?? 1, childCount: seed?.childCount ?? 0,
        inclusions: seed?.inclusions ?? '', bookBy: seed?.bookBy ?? '', cancellationTerms: seed?.cancellationTerms ?? '',
        weekendSurcharge: (seed?.weekendSurcharge ?? 0)/100, extraBedCharge: (seed?.extraBedCharge ?? 0)/100,
        childSurcharge: (seed?.childSurcharge ?? 0)/100, cost: seed?.cost == null ? '' : String(seed.cost / 100),
        dispatchDays: seed?.dispatchDays ?? 0, shippingFeeType: seed?.shippingFeeType ?? 'per-order',
        deliveryMode: seed?.deliveryMode ?? 'manual',
        resaleConfirmed: initial?.resaleConfirmed ?? false, publishOnApproval: initial?.publishOnApproval ?? true,
        ...initial?.draftData,
    }));
    const [hotelQuery, setHotelQuery] = useState(() => state.hotels.find(h=>h.id===(initial?.draftData?.hotelId??seed?.hotelId??template?.hotelId))?.name??'');
    const [hotelSuggestionsOpen,setHotelSuggestionsOpen] = useState(false);
    const [hotelSuggestionIndex,setHotelSuggestionIndex] = useState(0);
    const [hotelError,setHotelError] = useState('');
    const [dirty, setDirty] = useState(false);
    const [preview, setPreview] = useState(false), [busy, setBusy] = useState(false);
    const [savedPhotos, setSavedPhotos] = useState<string[]>(initial?.reviewPhotos ?? template?.reviewPhotos ?? []);
    const [newPhotos, setNewPhotos] = useState<File[]>([]);
    const [photoError, setPhotoError] = useState('');
    const [voucherFiles, setVoucherFiles] = useState<File[]>([]);
    const [voucherSerials,setVoucherSerials]=useState<Map<File,string>>(new Map());
    const [voucherError, setVoucherError] = useState('');
    const [bulkSerials,setBulkSerials] = useState('');
    const [uploadCount, setUploadCount] = useState(0);
    const uploadBatch = useRef<Awaited<ReturnType<typeof uploadVoucherFiles>> | null>(null);
    const storedVoucherCount = initial?.voucherFileCount ?? 0;
    const isAddingStock = Boolean(initial?.managedDocumentCount) && draft.quantity>storedVoucherCount;
    const filesRequired = isAddingStock ? draft.quantity-storedVoucherCount : draft.quantity;
    const voucherCount = isAddingStock ? storedVoucherCount+voucherFiles.length : voucherFiles.length || storedVoucherCount;
    const validVoucherCount = Number.isInteger(draft.quantity) && draft.quantity > 0 && draft.quantity <= 1000;
    const vouchersReady = validVoucherCount && voucherCount === draft.quantity;
    function selectVoucherFiles(files: File[]) {
        setDirty(true);
        uploadBatch.current = null;
        setUploadCount(0);
        setVoucherFiles(files);
        setVoucherError('');
    }
    function assignSerials(serials:string[]) {
        if(serials.length!==voucherFiles.length){setVoucherError(`เลข No. ต้องมี ${voucherFiles.length} รายการให้ตรงกับไฟล์ที่แนบ`);return;}
        const normalized=serials.map(value=>value.trim());
        if(normalized.some(value=>!value||value.length>200)||new Set(normalized.map(value=>value.toUpperCase())).size!==normalized.length){setVoucherError('เลข No. วอยเชอร์ต้องครบและไม่ซ้ำกัน');return;}
        setVoucherSerials(new Map(voucherFiles.map((file,index)=>[file,normalized[index]])));
        setVoucherError('');setDirty(true);
    }
    function set<K extends keyof Draft>(name: K, value: Draft[K]) {
        setDirty(true);
        setDraft(d => ({ ...d, [name]: value }));
    }
    function setVoucherType(nextType: string) {
        setDirty(true);
        setDraft(d => ({
            ...d,
            type: nextType,
            ...(nextType === 'paper'
                ? {
                    shippingFee: d.shippingFee === 0 ? 50 : d.shippingFee,
                    shippingFeeType: 'per-order',
                    dispatchDays: d.dispatchDays === 0 ? 2 : d.dispatchDays,
                }
                : { shippingFee: 0 }),
        }));
    }
    function toggleDay(day: VoucherStayDay) {
        setDirty(true);
        setDraft(d => {
            const days = voucherStayDays.filter(value => value === day ? !d.stayDays.includes(day) : d.stayDays.includes(value));
            return { ...d, stayDays: days, weekend: days.length ? days.includes('sat') : '' };
        });
    }
    const hotel = state.hotels.find(h => h.id === draft.hotelId);
    const costSatang = draft.cost === '' ? null : Math.round(Number(draft.cost) * 100);
    const profitPerUnit = costSatang === null ? null : Math.max(0, draft.price * 100 - costSatang);
    const fee = profitPerUnit === null ? null : Math.round(profitPerUnit * state.settings.feeBps / 10000);
    const totalFee = profitPerUnit === null ? null : Math.round(profitPerUnit * draft.quantity * state.settings.feeBps / 10000);
    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => {event.preventDefault();event.returnValue='';};
        window.addEventListener('beforeunload',warn);
        return () => window.removeEventListener('beforeunload',warn);
    }, [dirty]);
    async function saveDraft() {
        if (busy) return;
        setBusy(true);
        try {
            const saved=await mutate('offer.draft',{...draft,offerId:initial?.id});
            if (saved) {setDirty(false);onDone();}
        } finally {setBusy(false);}
    }
    function input(name: keyof Draft, type = 'text', extra: Record<string, unknown> = {}) {
        const value = draft[name] === 0 && ['price', 'quantity', 'nights', 'guests'].includes(name) ? '' : String(draft[name]);
        return <input {...extra} type={type} value={value} onChange={e =>
            set(name, type === 'number' && !['mandatoryFees','cost'].includes(name) ? Number(e.target.value) : e.target.value)} />;
    }
    function yesNo(name: 'breakfast' | 'weekend') {
        return <select required value={String(draft[name])} disabled={name === 'weekend' && draft.stayDays.length > 0}
            onChange={e => set(name, e.target.value === '' ? '' : e.target.value === 'true')}>
            <option value="">เลือกตามเงื่อนไขวอยเชอร์</option><option value="true">ใช่</option><option value="false">ไม่ใช่</option>
        </select>;
    }
    const hotelPrefix=hotelQuery.trim().toLocaleLowerCase();
    const hotelOptions=hotelPrefix&&!draft.hotelId?state.hotels.filter(h=>
        [h.name,h.thai].some(name=>String(name??'').replace(/^\[DEMO\]\s*/i,'').toLocaleLowerCase().startsWith(hotelPrefix))
    ).slice(0,8):[];
    function chooseHotel(id:string,name:string){
        set('hotelId',id);setHotelQuery(name);setHotelSuggestionsOpen(false);setHotelError('');setHotelSuggestionIndex(0);
    }
    const offer = { ...draft, price: Math.round(draft.price * 100), storeName: store?.name || '', blackouts: draft.blackouts.split(',').map(s => s.trim()).filter(Boolean) } as unknown as Offer; return <><Head title={initial ? 'แก้ไขประกาศวอยเชอร์' : 'ตั้งราคาวอยเชอร์'} body="กำหนดราคาและต้นทุน แล้วตรวจตัวอย่างก่อนส่ง"><Demo /></Head><form className="offer-editor split-grid" onSubmit={e => {
        e.preventDefault();
        if (!draft.hotelId){setHotelError('กรุณาเลือกโรงแรมจากรายการที่แนะนำ');document.getElementById('seller-hotel-name')?.focus();return;}
        if (!vouchersReady) {
            setVoucherError(`กรุณาแนบไฟล์วอยเชอร์ให้ครบ ${draft.quantity} ไฟล์`);
            document.getElementById('voucher-file-input')?.focus();
            return;
        }
        setPreview(true);
    }}><div className="stack">
    <section className="panel stack"><h2>โรงแรมและห้องพัก</h2><div className="field"><label htmlFor="seller-hotel-name">โรงแรม</label><div className="seller-hotel-combobox"><input id="seller-hotel-name" type="text" role="combobox" aria-autocomplete="list" aria-expanded={hotelSuggestionsOpen&&hotelOptions.length>0} aria-controls="seller-hotel-suggestions" aria-invalid={!!hotelError} autoComplete="off" required value={hotelQuery} placeholder="พิมพ์ชื่อโรงแรม เช่น Amari" onFocus={()=>setHotelSuggestionsOpen(true)} onChange={e=>{setHotelQuery(e.target.value);set('hotelId','');setHotelSuggestionsOpen(true);setHotelSuggestionIndex(0);setHotelError('');}} onKeyDown={e=>{if(e.key==='Escape'){setHotelSuggestionsOpen(false);}else if(e.key==='ArrowDown'&&hotelOptions.length){e.preventDefault();setHotelSuggestionIndex(i=>(i+1)%hotelOptions.length);}else if(e.key==='ArrowUp'&&hotelOptions.length){e.preventDefault();setHotelSuggestionIndex(i=>(i-1+hotelOptions.length)%hotelOptions.length);}else if(e.key==='Enter'&&hotelSuggestionsOpen&&hotelOptions.length){e.preventDefault();const h=hotelOptions[hotelSuggestionIndex];chooseHotel(h.id,h.name);}}}/>{hotelSuggestionsOpen&&hotelOptions.length>0&&<div id="seller-hotel-suggestions" role="listbox" className="seller-hotel-suggestions">{hotelOptions.map((h,i)=><button type="button" role="option" aria-selected={i===hotelSuggestionIndex} className={i===hotelSuggestionIndex?'active':''} key={h.id} onClick={()=>chooseHotel(h.id,h.name)}>{h.name}{h.city?` · ${h.city}`:''}</button>)}</div>}</div>{hotelError&&<small className="error" role="alert">{hotelError}</small>}</div>
        {hotel && <div className="seller-hotel"><img src={hotel.img} alt=""/><div className="seller-hotel-info"><strong>{hotel.name}</strong><small>{[hotel.area, hotel.city].filter(Boolean).join(' · ') || hotel.thai}</small></div><span className="seller-hotel-badge">เลือกแล้ว</span></div>}
        <Field label="รูมไทป์">{input('room', 'text', { required: true, maxLength: 100, placeholder:'พิมพ์ประเภทห้องตามวอยเชอร์' })}</Field>
        <Field label="ประเภทวอยเชอร์"><select value={draft.type} onChange={e=>setVoucherType(e.target.value)}>
            <option value="digital">E-Voucher</option><option value="paper">ฉบับกระดาษ</option></select></Field>
        </section>
    <section className="panel stack"><h2>เงื่อนไขการใช้วอยเชอร์</h2><div className="form-grid"><Field label="จำนวนคืนต่อใบ">{input('nights', 'number', { min: 1, max: 30, required: true })}</Field><Field label="จำนวนผู้ใหญ่">{input('guests', 'number', { min: 1, max: 12, required: true })}</Field><Field label="วันหมดอายุ">{input('expires', 'date', { required: true, min: new Date().toISOString().slice(0, 10) })}</Field></div><div className="form-grid">
        <Field label="วันเริ่มใช้สิทธิ์">{input('validFrom', 'date', { max: draft.expires || undefined })}</Field>
        <Field label="อีเมลสำหรับจอง">{input('bookingEmail', 'email', { maxLength: 254 })}</Field>
        <Field label="รวมอาหารเช้า">{yesNo('breakfast')}</Field>
        <Field label="ใช้คืนเสาร์ได้">{yesNo('weekend')}</Field>
    </div>
    <fieldset><legend>คืนที่เข้าพักได้</legend><div className="actions">
        {voucherStayDays.map(day => <label className="check-field" key={day}><input type="checkbox"
            checked={draft.stayDays.includes(day)} onChange={() => toggleDay(day)} />{stayDayLabels[day]}</label>)}
    </div><small className="muted">เลือกคืนตามที่ระบุบนบัตร หรือเว้นว่างหากบัตรไม่ได้ระบุวัน</small></fieldset>
    <Field label="ช่วงที่งดใช้">{input('stayExclusions', 'text', { maxLength: 1000 })}</Field><Field label="วันงดใช้ (YYYY-MM-DD คั่นด้วยเครื่องหมายจุลภาค)">{input('blackouts', 'text', { placeholder: '2027-01-01, 2027-04-13' })}</Field><Field label="สิทธิ์เด็ก">{input('children', 'text', { maxLength: 500 })}</Field><Field label="เงื่อนไขจองล่วงหน้า">{input('bookingNotice', 'text', { maxLength: 500 })}</Field><Field label="เงื่อนไขการโอนสิทธิ์">{input('transfer', 'text', { maxLength: 500 })}</Field>
        <div className="form-grid">
            <Field label="จำนวนห้องต่อใบ">{input('rooms','number',{min:1,max:30,required:true})}</Field>
            <Field label="จำนวนเด็ก">{input('childCount','number',{min:0,max:20})}</Field>
            <Field label="วันสุดท้ายที่จองได้">{input('bookBy','date',{max:draft.expires || undefined})}</Field>
            <Field label="ค่าเสริมคืนวันหยุด (บาท)">{input('weekendSurcharge','number',{min:0,step:'0.01'})}</Field>
            <Field label="ค่าเตียงเสริม (บาท)">{input('extraBedCharge','number',{min:0,step:'0.01'})}</Field>
            <Field label="ค่าใช้จ่ายสำหรับเด็ก (บาท)">{input('childSurcharge','number',{min:0,step:'0.01'})}</Field>
        </div>
        <Field label="สิ่งที่รวมในวอยเชอร์">{input('inclusions','text',{maxLength:2000})}</Field>
        <Field label="เงื่อนไขการยกเลิก">{input('cancellationTerms','text',{maxLength:2000})}</Field><Field label="เงื่อนไขประกาศ"><textarea rows={4} value={draft.terms} onChange={e => set('terms', e.target.value)} maxLength={3000}/></Field><Field label="รีวิวหรือคำแนะนำ"><textarea rows={4} value={draft.review} onChange={e => set('review', e.target.value)} maxLength={3000}/></Field></section>
        <><section className="panel stack"><h2>รูปภาพรีวิว</h2><p className="muted">เพิ่มรูปรีวิวได้สูงสุด 10 ภาพ รองรับ JPG, PNG หรือ WebP ขนาดไม่เกิน {reviewPhotoLimitMB} MB ต่อภาพ</p><input aria-label="เลือกรูปภาพรีวิว" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e => { const files = Array.from(e.target.files || []); e.target.value = ''; if (savedPhotos.length + newPhotos.length + files.length > 10) { setPhotoError('เพิ่มรูปได้สูงสุด 10 ภาพ'); return; } if (files.some(f => !['image/jpeg','image/png','image/webp'].includes(f.type) || f.size > reviewPhotoLimitBytes)) { setPhotoError(`กรุณาเลือก JPG, PNG หรือ WebP ขนาดไม่เกิน ${reviewPhotoLimitMB} MB`); return; } setPhotoError(''); setDirty(true); setNewPhotos(prev => [...prev, ...files]); }} />{photoError && <p className="error" role="alert">{photoError}</p>}<div className="review-photo-grid">{savedPhotos.map((key, i) => <div key={key}><img src={'/api/review-photos/' + key} alt={`รูปรีวิว ${i + 1}`} /><button type="button" className="secondary button" onClick={() => {setDirty(true);setSavedPhotos(prev => prev.filter(x => x !== key));}}>ลบรูป</button></div>)}{newPhotos.map((file, i) => <PhotoPreview key={i} file={file} onRemove={() => setNewPhotos(prev => prev.filter((_, n) => n !== i))} />)}</div></section>    <section className="panel stack" aria-labelledby="voucher-files-title">
        <h2 id="voucher-files-title">{draft.type === 'paper' ? 'รูปบัตรกระดาษและเลข No. (สำหรับตรวจสต็อก)' : 'ไฟล์วอยเชอร์จริง'}</h2>
        <p id="voucher-files-hint" className="muted">{draft.type === 'paper' ? `สำหรับฉบับกระดาษ: แนบรูปถ่ายบัตรจริงใบละ 1 ไฟล์และระบุเลข No. เพื่อให้แอดมินตรวจสอบสต็อกเท่านั้น ระบบจะไม่ส่งไฟล์รูปนี้ให้ผู้ซื้อใช้แทนบัตรกระดาษ (ภาพไม่เกิน ${voucherImageLimitMB} MB, PDF ไม่เกิน ${voucherPdfLimitMB} MB)` : `แนบไฟล์แยกใบละ 1 ไฟล์ ภาพ JPG, PNG หรือ WebP ไม่เกิน ${voucherImageLimitMB} MB ต่อภาพ และ PDF ไม่เกิน ${voucherPdfLimitMB} MB ต่อไฟล์ ไฟล์สำหรับตรวจสอบและส่งมอบผ่านคำสั่งซื้อ`}</p>
        {initial && storedVoucherCount > 0 ? <VoucherFileDownloads offerId={initial.id} count={storedVoucherCount}/> : null}
        <label htmlFor="voucher-file-input">{isAddingStock ? `แนบไฟล์เพิ่ม ${filesRequired} ใบ` : storedVoucherCount ? 'เลือกไฟล์ชุดใหม่ทั้งหมด' : 'เลือกไฟล์วอยเชอร์'}</label>
        <input id="voucher-file-input" type="file" accept={voucherFileTypes.join(',')} multiple
            disabled={!validVoucherCount || busy} aria-describedby="voucher-files-hint voucher-files-count"
            onChange={e => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                if (!files.length) return;
                if (voucherFiles.length + files.length > filesRequired) {
                    setVoucherError(`เลือกได้สูงสุด ${filesRequired} ไฟล์ ตามจำนวนใบที่แจ้งไว้`);
                    return;
                }
                for (const file of files) {
                    const limitMB = voucherFileLimitMB(file.type);
                    if (limitMB === undefined || !file.size) {
                        setVoucherError('กรุณาเลือกไฟล์ PDF, JPG, PNG หรือ WebP ที่ถูกต้อง');
                        return;
                    }
                    if (file.size > limitMB * 1024 * 1024) {
                        setVoucherError(`ไฟล์ ${file.name} มีขนาดเกิน ${limitMB} MB`);
                        return;
                    }
                }
                selectVoucherFiles([...voucherFiles, ...files]);
            }}/>
        <p id="voucher-files-count" aria-live="polite">{validVoucherCount ? `แนบแล้ว ${voucherCount} / ${draft.quantity} ไฟล์` : 'ระบุจำนวนใบทั้งหมดก่อนเลือกไฟล์'}</p>
        {voucherError ? <p className="error" role="alert">{voucherError}</p> : null}
        {voucherFiles.length ? <ul className="voucher-upload-list">{voucherFiles.map((file, index) => (
            <VoucherFileRow
                key={`${file.name}-${index}`}
                file={file}
                index={index}
                value={voucherSerials.get(file) || ''}
                busy={busy}
                onChange={nextVal => {
                    const next = new Map(voucherSerials);
                    next.set(file, nextVal);
                    setVoucherSerials(next);
                    setDirty(true);
                }}
                onRemove={() => selectVoucherFiles(voucherFiles.filter((_, i) => i !== index))}
            />
        ))}</ul> : null}
        {voucherFiles.length ? <details className="voucher-bulk-details"><summary>วางหลายเลขพร้อมกัน / นำเข้า CSV, Excel (ทางเลือกสำหรับหลายใบ)</summary><div className="stack"><label htmlFor="bulk-voucher-numbers">วางเลข No. หลายรายการ (บรรทัดละ 1 เลข เรียงตามไฟล์ด้านบน)</label><textarea id="bulk-voucher-numbers" rows={4} value={bulkSerials} onChange={e=>setBulkSerials(e.target.value)} placeholder="No. ใบที่ 1&#10;No. ใบที่ 2"/><div className="actions"><button type="button" className="secondary button" onClick={()=>assignSerials(bulkSerials.split(/\r?\n/).map(value=>value.trim()).filter(Boolean))}>จับคู่เลขกับไฟล์</button><label>นำเข้า CSV/Excel<input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;try{assignSerials(await parseVoucherSerialFile(file));}catch(error){setVoucherError(error instanceof Error?error.message:'อ่านไฟล์เลข No. ไม่สำเร็จ');}}}/></label></div><small className="muted">ตรวจเลขที่แสดงคู่กับรูปวอยเชอร์แต่ละใบด้านบนก่อนส่งให้แอดมิน</small></div></details> : null}
    </section>

        <section className="panel stack">
            <label className="check-field"><input type="checkbox" required checked={draft.resaleConfirmed} onChange={e=>set('resaleConfirmed',e.target.checked)}/>ฉันยืนยันว่ามีสิทธิ์นำวอยเชอร์นี้มาขายต่อ</label>
            <label className="check-field"><input type="checkbox" checked={draft.publishOnApproval} onChange={e=>set('publishOnApproval',e.target.checked)}/>เปิดขายเมื่อผ่านการตรวจ</label>
        </section>
    </>
    </div><aside className="stack pricing-sidebar">    <section className="panel stack"><h2>ตั้งราคาของคุณ</h2>
        <div className="pricing-fields">
            <Field label="จำนวนใบทั้งหมด">{input('quantity','number',{min:1,max:1000,required:true})}</Field>
            <Field label="ต้นทุนต่อใบ (บาท) เฉพาะร้าน">{input('cost','number',{min:0,step:'0.01',required:true})}</Field>
            <Field label="ราคาขายต่อใบ (บาท)">{input('price', 'number', { min: 1, max: 1000000, step: '0.01', required: true })}</Field>
        </div>
        <p className="muted pricing-note">ค่าฝากขายคิด {state.settings.feeBps / 100}% จากกำไร (ราคาขายหักต้นทุนต่อใบ)</p><hr /><div className="pricing-summary"><Amount label="ราคาขายต่อใบ" value={draft.price ? money(Math.round(draft.price * 100)) : '—'}/><Amount label={`ค่าฝากขาย ${state.settings.feeBps / 100}% ของกำไร`} value={fee === null ? 'ระบุต้นทุนก่อน' : money(fee)}/><Amount label="ยอดรับหลังหักค่าฝากขายต่อใบ" value={fee === null ? 'ระบุต้นทุนก่อน' : money(Math.round(draft.price * 100) - fee)} total/></div>
        <Field label="วิธีส่งมอบวอยเชอร์"><select value={draft.type} onChange={e=>setVoucherType(e.target.value)}>
            <option value="digital">E-Voucher (ส่งออนไลน์ผ่านระบบ)</option><option value="paper">จัดส่งทางไปรษณีย์ / พัสดุ (ฉบับกระดาษ)</option></select></Field>
        {draft.type==='paper' ? <div className="form-grid">
            <Field label="ค่าจัดส่ง (บาท)">{input('shippingFee','number',{min:0,step:'0.01',required:true,placeholder:'ใส่ 0 หากส่งฟรี'})}</Field>
            <Field label="คิดค่าจัดส่ง"><select value={draft.shippingFeeType} onChange={e=>set('shippingFeeType',e.target.value)}>
                <option value="per-order">ต่อคำสั่งซื้อ</option><option value="per-item">ต่อใบ</option></select></Field>
            <Field label="จำนวนวันเตรียมจัดส่ง">{input('dispatchDays','number',{min:0,max:60})}</Field>
        </div> : state.config?.appEnv==='local' ? <Field label="การส่ง E-Voucher"><select value={draft.deliveryMode} onChange={e=>set('deliveryMode',e.target.value)}>
            <option value="manual">ผู้ขายส่งมอบ</option><option value="auto">อัตโนมัติในระบบทดสอบ</option></select></Field> : <p className="notice">รูปแบบการส่ง E-Voucher: ผู้ขายเลือกเลข No. และส่งมอบเข้าบัญชี LetsGoJa ของผู้ซื้อหลังแอดมินยืนยันยอด</p>}
        <Amount label="ประมาณการยอดรับรวมหลังค่าฝากขาย" value={totalFee === null ? 'ระบุต้นทุนก่อน' : money(draft.price * 100 * draft.quantity + (draft.type === 'paper' ? Math.round(draft.shippingFee * 100) * (draft.shippingFeeType === 'per-item' ? draft.quantity : 1) : 0) - totalFee)} />
        </section><div className="actions">
        {(!initial||initial.status==='draft') && <button type="button" className="secondary button" disabled={busy} onClick={()=>{if(!(voucherFiles.length||newPhotos.length)||window.confirm('ฉบับร่างจะเก็บข้อมูลที่กรอก กรุณาเลือกไฟล์อีกครั้งเมื่อกลับมาแก้ไข'))void saveDraft();}}>บันทึกฉบับร่าง</button>}
        <button className="blue-button" disabled={busy}>ตรวจตัวอย่างประกาศ</button>
    </div></aside></form>{preview ? <div className="preview-overlay" role="dialog" aria-modal="true" aria-labelledby="preview-title"><div className="preview panel"><div className="row"><h2 id="preview-title">ตรวจตัวอย่างก่อนส่ง</h2><button aria-label="ปิดตัวอย่าง" className="secondary button" disabled={busy} onClick={() => setPreview(false)}><Icon name="close"/></button></div><Product hotel={hotel} offer={offer}/><div className="tagrow"><span>{draft.quantity} ใบ</span><span>{draft.breakfast ? 'รวมอาหารเช้า' : 'ไม่รวมอาหารเช้า'}</span></div><h3>{money(offer.price)} / ใบ</h3>{draft.type==='paper'&&<p>ค่าจัดส่ง {money(Math.round(draft.shippingFee*100))} {draft.shippingFeeType==='per-item'?'ต่อใบ':'ต่อคำสั่งซื้อ'}</p>}<p>ผู้ขาย {store?.name} · หมดอายุ {draft.expires}</p><VoucherDetailsRows offer={{...draft,weekendSurcharge:draft.weekendSurcharge*100,extraBedCharge:draft.extraBedCharge*100,childSurcharge:draft.childSurcharge*100}} />
    <p><b>การจองล่วงหน้า</b> {draft.bookingNotice}</p><p><b>การโอนสิทธิ์</b> {draft.transfer}</p>
    <p>{draft.terms}</p><p>{draft.review}</p><div className="actions"><button className="secondary button" disabled={busy} onClick={() => setPreview(false)}>กลับไปแก้ไข</button><button className="blue-button" disabled={busy} onClick={async () => { setBusy(true); try {
    if (voucherFiles.length && (voucherFiles.some(file=>!voucherSerials.get(file)?.trim()) || new Set(voucherFiles.map(file=>voucherSerials.get(file)?.trim().toUpperCase())).size!==voucherFiles.length)) {
        setVoucherError('กรุณาระบุเลข No. วอยเชอร์จริงให้ครบและไม่ซ้ำกันทุกใบ');
        setPreview(false);
        setBusy(false);
        return;
    }
    let batch = uploadBatch.current;
    try {
        if (voucherFiles.length) {
            batch = await uploadVoucherFiles(voucherFiles, state.csrf || '', initial?.id, batch, next => {
                uploadBatch.current = next;
                setUploadCount(next.uploaded);
            });
        }
    } catch (error) {
        setVoucherError(error instanceof Error ? error.message : 'อัปโหลดไฟล์วอยเชอร์ไม่สำเร็จ กรุณาลองใหม่');
        setPreview(false);
        return;
    }
    const uploaded: string[] = [];
    for (const file of newPhotos) { const response = await fetch('/api/review-photos', { method: 'POST', headers: { 'Content-Type': file.type, 'x-csrf-token': state.csrf || '' }, body: file }); const data = await response.json(); if (!response.ok) { setPhotoError(data.error || 'อัปโหลดรูปไม่สำเร็จ'); setPreview(false); return; } uploaded.push(data.key); }
    const result = await mutate('offer.save', { ...draft, reviewPhotos: [...savedPhotos, ...uploaded], photoSourceOfferId:!initial?template?.id:undefined, offerId: batch?.offerId ?? initial?.id, voucherUploadToken: batch?.token, voucherSerials:voucherFiles.map(file=>voucherSerials.get(file)||''), price: Math.round(draft.price * 100), shippingFee: Math.round(draft.shippingFee * 100),
        cost: draft.cost==='' ? null : Math.round(Number(draft.cost)*100),
        weekendSurcharge: Math.round(draft.weekendSurcharge*100), extraBedCharge: Math.round(draft.extraBedCharge*100),
        childSurcharge: Math.round(draft.childSurcharge*100), mandatoryFees: draft.mandatoryFees === '' ? null : Math.round(Number(draft.mandatoryFees) * 100), blackouts: offer.blackouts });
    if (result !== undefined) {
        setPreview(false);
        setDirty(false);
        onDone();
    }
} catch {
    setPhotoError('บันทึกหรืออัปโหลดรูปไม่สำเร็จ กรุณาลองอีกครั้ง');
    setPreview(false);
}
finally {
    setBusy(false);
} }}>{busy ? (voucherFiles.length ? `อัปโหลดแล้ว ${uploadCount} / ${voucherFiles.length} · กำลังบันทึก` : 'กำลังบันทึก…') : 'ส่งประกาศให้แอดมินตรวจสอบ'}</button></div></div></div> : null}</>; }

function PhotoPreview({ file, onRemove }: { file: File; onRemove: () => void }) {
    const [url, setUrl] = useState('');
    useEffect(() => { const next = URL.createObjectURL(file); setUrl(next); return () => URL.revokeObjectURL(next); }, [file]);
    return <div>{url && <img src={url} alt={file.name} />}<button type="button" className="secondary button" onClick={onRemove}>ลบรูป</button></div>;
}

function VoucherFileRow({
    file,
    index,
    value,
    busy,
    onChange,
    onRemove,
}: {
    file: File;
    index: number;
    value: string;
    busy: boolean;
    onChange: (value: string) => void;
    onRemove: () => void;
}) {
    const [url, setUrl] = useState('');
    const [zoom, setZoom] = useState(false);
    const isImage = file.type.startsWith('image/');
    const isPdf = file.type === 'application/pdf';

    useEffect(() => {
        if (!isImage && !isPdf) return;
        const next = URL.createObjectURL(file);
        setUrl(next);
        return () => URL.revokeObjectURL(next);
    }, [file, isImage, isPdf]);

    return (
        <li className="voucher-upload-card">
            <button
                type="button"
                className="voucher-upload-thumb"
                onClick={() => url && setZoom(true)}
                aria-label={`ดูรูปวอยเชอร์ใบที่ ${index + 1}`}
            >
                {isImage && url ? (
                    <img src={url} alt={file.name} />
                ) : (
                    <span className="voucher-upload-pdf">PDF</span>
                )}
            </button>
            <div className="voucher-upload-body">
                <div className="voucher-upload-head">
                    <span className="voucher-upload-name" title={file.name}>{file.name}</span>
                    <button type="button" className="text-link" disabled={busy} aria-label={`ลบไฟล์ ${file.name}`} onClick={onRemove}>ลบ</button>
                </div>
                <label className="stack">
                    เลข No. วอยเชอร์จริงของใบที่ {index + 1}
                    <input
                        type="text"
                        maxLength={200}
                        autoComplete="off"
                        required
                        value={value}
                        placeholder="กรอกเลข No. ที่ปรากฏบนวอยเชอร์ใบนี้"
                        onChange={e => onChange(e.target.value)}
                    />
                </label>
            </div>
            {zoom && url && (
                <div className="admin-drawer-backdrop" onClick={() => setZoom(false)}>
                    <div className="admin-preview-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label={`พรีวิว ${file.name}`}>
                        <div className="admin-drawer-head">
                            <div>
                                <h3>วอยเชอร์ใบที่ {index + 1}</h3>
                                <small className="admin-muted">{file.name}</small>
                            </div>
                            <button type="button" className="admin-icon-btn" onClick={() => setZoom(false)} aria-label="ปิดพรีวิว">
                                <Icon name="close" size={18} />
                            </button>
                        </div>
                        <div className="admin-preview-body">
                            {isPdf ? (
                                <iframe src={url} title={file.name} className="admin-preview-pdf" />
                            ) : (
                                <img src={url} alt={file.name} className="admin-preview-img" />
                            )}
                        </div>
                    </div>
                </div>
            )}
        </li>
    );
}
