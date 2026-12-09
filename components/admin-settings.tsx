'use client';
import { useEffect, useState } from 'react';
import { THAI_BANK_OPTIONS } from '../lib/payout-provider';
import { AppState, Field, Icon, Mutate } from './ui';

export function AdminSettings({ state, mutate }: { state: AppState; mutate: Mutate }) {
    const [feePct, setFeePct] = useState((state.settings.feeBps || 0) / 100);
    const [allowPrice, setAllowPrice] = useState(Boolean(state.settings.allowSellerPriceUpdates));
    const [busy, setBusy] = useState(false);

    // Payout settings
    const [minWdBaht, setMinWdBaht] = useState(500);
    const [wdFeeBaht, setWdFeeBaht] = useState(0);
    const [processingText, setProcessingText] = useState('1 วันทำการ');
    const [autoReleaseDays, setAutoReleaseDays] = useState(7);
    const [bankLockHours, setBankLockHours] = useState(24);
    const [payoutMode, setPayoutMode] = useState<'manual' | 'automatic'>('manual');
    const [wdEnabled, setWdEnabled] = useState(true);
    const [liveEnabled, setLiveEnabled] = useState(false);
    const [payoutMsg, setPayoutMsg] = useState('');

    // Platform receiving bank account (customer bank transfer)
    const curBank = state.settings.receivingBank;
    const isPresetBank = THAI_BANK_OPTIONS.some(b => b.code === curBank?.bankCode);
    const [recBankChoice, setRecBankChoice] = useState(curBank?.bankCode ? (isPresetBank ? curBank.bankCode : 'CUSTOM') : 'KBANK');
    const [recCustomCode, setRecCustomCode] = useState(!isPresetBank ? (curBank?.bankCode || '') : '');
    const [recBankName, setRecBankName] = useState(curBank?.bankName || 'ธนาคารกสิกรไทย');
    const [recAccName, setRecAccName] = useState(curBank?.accountName || 'LetsGoJa');
    const [recAccNum, setRecAccNum] = useState(curBank?.accountNumber || '025-3-33742-7');
    const [recNote, setRecNote] = useState(curBank?.note || '');
    const [recMsg, setRecMsg] = useState('');

    useEffect(() => {
        if (!curBank) return;
        const known = THAI_BANK_OPTIONS.some(b => b.code === curBank.bankCode);
        setRecBankChoice(known ? curBank.bankCode : 'CUSTOM');
        setRecCustomCode(known ? '' : curBank.bankCode);
        setRecBankName(curBank.bankName);
        setRecAccName(curBank.accountName);
        setRecAccNum(curBank.accountNumber);
        setRecNote(curBank.note || '');
    }, [curBank]);

    const admins = (state.admin?.users || []).filter(u => u.role === 'admin');

    useEffect(() => {
        fetch('/api/admin/payouts', { cache: 'no-store' })
            .then(r => (r.ok ? r.json() : null))
            .then(data => {
                const s = data?.settings;
                if (!s) return;
                setMinWdBaht((s.minWithdrawal ?? 50000) / 100);
                setWdFeeBaht((s.withdrawalFee ?? 0) / 100);
                setProcessingText(s.processingTimeText || '1 วันทำการ');
                setAutoReleaseDays(s.autoReleaseDays ?? 7);
                setBankLockHours(s.bankChangeLockHours ?? 24);
                setPayoutMode(s.payoutMode === 'automatic' ? 'automatic' : 'manual');
                setWdEnabled(Boolean(s.withdrawalsEnabled));
                setLiveEnabled(Boolean(s.livePayoutEnabled));
            })
            .catch(() => {});
    }, []);

    return (
        <div className="admin-stack">
            <div className="admin-page-head">
                <div>
                    <h1>ตั้งค่าระบบและนโยบาย</h1>
                    <p>กำหนดอัตราค่าธรรมเนียม กติกาการถอนเงินและ Payout สิทธิ์ผู้ดูแลระบบ และกฎการทำงานของแพลตฟอร์ม</p>
                </div>
            </div>

            <div className="admin-two-col">
                <section className="admin-card admin-stack">
                    <h2><Icon name="creditCard" size={18} /> ค่าธรรมเนียมและเงื่อนไขรายการวอยเชอร์</h2>
                    <p className="admin-muted">ค่าเริ่มต้นคำนวณจากกำไร (ราคาขายหักต้นทุนต่อใบ) สามารถตั้งค่าแยกราย Agency ได้ที่หน้าการเงิน</p>
                    <form className="admin-stack" onSubmit={async e => {
                        e.preventDefault();
                        if (busy) return;
                        setBusy(true);
                        try {
                            await mutate('settings.save', { feeBps: Math.round(feePct * 100), allowSellerPriceUpdates: allowPrice });
                        } finally { setBusy(false); }
                    }}>
                        <Field label="อัตราค่าฝากขายเริ่มต้นจากกำไร (%)">
                            <input type="number" min={0} max={50} step={0.01} value={feePct} onChange={e => setFeePct(Number(e.target.value))} required />
                        </Field>
                        <label className="check-field">
                            <input type="checkbox" checked={allowPrice} onChange={e => setAllowPrice(e.target.checked)} />
                            อนุญาตให้เอเจนซี่ปรับราคาขายล็อตเดิมโดยไม่ต้องส่งตรวจใหม่
                        </label>
                        <button className="admin-btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกการตั้งค่าค่าธรรมเนียม'}</button>
                    </form>
                </section>

                <section className="admin-card admin-stack">
                    <h2><Icon name="wallet" size={18} /> ตั้งค่าระบบ Payout และการถอนเงิน (Manual Payout)</h2>
                    {payoutMsg && <div className="notice">{payoutMsg}</div>}
                    <form className="admin-stack" onSubmit={async e => {
                        e.preventDefault();
                        if (busy) return;
                        setBusy(true);
                        setPayoutMsg('');
                        try {
                            await mutate('admin.payoutSettings.save', {
                                minWithdrawal: Math.round(minWdBaht * 100),
                                withdrawalFee: Math.round(wdFeeBaht * 100),
                                processingTimeText: processingText,
                                autoReleaseDays,
                                bankChangeLockHours: bankLockHours,
                                payoutMode,
                                withdrawalsEnabled: wdEnabled,
                                livePayoutEnabled: liveEnabled,
                            });
                            setPayoutMsg('บันทึกการตั้งค่า Payout เรียบร้อยแล้ว');
                        } finally { setBusy(false); }
                    }}>
                        <Field label="ยอดถอนขั้นต่ำ (บาท)">
                            <input type="number" min={0} max={1000000} step="1" value={minWdBaht} onChange={e => setMinWdBaht(Number(e.target.value))} required />
                        </Field>
                        <Field label="ค่าธรรมเนียมถอนเงินต่อครั้ง (บาท)">
                            <input type="number" min={0} max={10000} step="1" value={wdFeeBaht} onChange={e => setWdFeeBaht(Number(e.target.value))} required />
                        </Field>
                        <Field label="ระยะเวลาดำเนินการโอน">
                            <input value={processingText} onChange={e => setProcessingText(e.target.value)} maxLength={120} required />
                        </Field>
                        <Field label="ปล่อยยอดเงินอัตโนมัติหลังส่งมอบครบ (วัน)">
                            <input type="number" min={1} max={90} value={autoReleaseDays} onChange={e => setAutoReleaseDays(Number(e.target.value))} required />
                        </Field>
                        <Field label="ระงับการถอนหลังเปลี่ยนบัญชีธนาคาร (ชั่วโมง)">
                            <input type="number" min={0} max={720} value={bankLockHours} onChange={e => setBankLockHours(Number(e.target.value))} required />
                        </Field>
                        <Field label="โหมดการจ่ายเงิน (Payout Mode)">
                            <select value={payoutMode} onChange={e => setPayoutMode(e.target.value as 'manual' | 'automatic')}>
                                <option value="manual">manual (โอนด้วยตนเองและแนบหลักฐาน)</option>
                                <option value="automatic">automatic (เตรียมรองรับ Provider อนาคต)</option>
                            </select>
                        </Field>
                        <label className="check-field">
                            <input type="checkbox" checked={wdEnabled} onChange={e => setWdEnabled(e.target.checked)} />
                            เปิดให้ Agency ส่งคำขอถอนเงินทั้งระบบ
                        </label>
                        <label className="check-field">
                            <input type="checkbox" checked={liveEnabled} onChange={e => setLiveEnabled(e.target.checked)} />
                            เปิดใช้ Live Payout (ค่าเริ่มต้นปิดไว้จนกว่าแอดมินพร้อมจ่ายจริง)
                        </label>
                        <button className="admin-btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกการตั้งค่า Payout'}</button>
                    </form>
                </section>
            </div>

            <section className="admin-card admin-stack">
                <h2><Icon name="building" size={18} /> บัญชีธนาคารรับโอนจากลูกค้า (Platform Receiving Account)</h2>
                <p className="admin-muted">บัญชีนี้จะแสดงให้ผู้ซื้อเห็นในหน้าชำระเงินและแนบสลิป (สามารถเปลี่ยนเป็นธนาคารคลิกซ์ / CLICX Bank หรือธนาคารอื่นได้ทันที คำสั่งซื้อเดิมจะจำ Snapshot บัญชี ณ เวลาที่สั่งซื้อไว้)</p>
                {recMsg && <div className="notice">{recMsg}</div>}
                <form className="admin-stack" onSubmit={async e => {
                    e.preventDefault();
                    if (busy) return;
                    const finalCode = recBankChoice === 'CUSTOM' ? recCustomCode.trim().toUpperCase() : recBankChoice;
                    if (!finalCode) return;
                    if (!window.confirm(`ยืนยันเปลี่ยนบัญชีรับโอนจากลูกค้าเป็น ${recBankName} (${recAccNum})?`)) return;
                    setBusy(true);
                    setRecMsg('');
                    try {
                        await mutate('admin.receivingBank.save', {
                            bankCode: finalCode,
                            bankName: recBankName,
                            accountName: recAccName,
                            accountNumber: recAccNum,
                            note: recNote,
                        });
                        setRecMsg(`บันทึกบัญชีรับโอน (${recBankName} · ${recAccNum}) เรียบร้อยแล้ว`);
                    } finally { setBusy(false); }
                }}>
                    <div className="admin-two-col">
                        <Field label="เลือกธนาคาร">
                            <select
                                value={recBankChoice}
                                onChange={e => {
                                    const code = e.target.value;
                                    setRecBankChoice(code);
                                    const preset = THAI_BANK_OPTIONS.find(b => b.code === code);
                                    if (preset) setRecBankName(preset.name);
                                }}
                            >
                                {THAI_BANK_OPTIONS.map(opt => (
                                    <option key={opt.code} value={opt.code}>{opt.name}</option>
                                ))}
                                <option value="CUSTOM">ธนาคารอื่น ๆ (ระบุเอง)</option>
                            </select>
                        </Field>
                        {recBankChoice === 'CUSTOM' && (
                            <Field label="รหัสย่อธนาคาร *">
                                <input value={recCustomCode} onChange={e => setRecCustomCode(e.target.value)} maxLength={30} required placeholder="เช่น CLICX" />
                            </Field>
                        )}
                        <Field label="ชื่อธนาคารที่แสดงให้ลูกค้าเห็น *">
                            <input value={recBankName} onChange={e => setRecBankName(e.target.value)} maxLength={150} required />
                        </Field>
                        <Field label="ชื่อบัญชีผู้รับเงิน *">
                            <input value={recAccName} onChange={e => setRecAccName(e.target.value)} maxLength={200} required />
                        </Field>
                        <Field label="เลขที่บัญชีรับโอน *">
                            <input value={recAccNum} onChange={e => setRecAccNum(e.target.value)} maxLength={40} required placeholder="เช่น 025-3-33742-7" />
                        </Field>
                        <Field label="หมายเหตุเพิ่มเติมสำหรับผู้โอน (ถ้ามี)">
                            <input value={recNote} onChange={e => setRecNote(e.target.value)} maxLength={500} placeholder="เช่น กรุณาโอนตามยอดรวมที่แสดง" />
                        </Field>
                    </div>
                    <button className="admin-btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกบัญชีรับโอนจากลูกค้า'}</button>
                </form>
            </section>

            <section className="admin-card admin-stack">
                <h2><Icon name="users" size={18} /> ผู้ดูแลระบบและสิทธิ์ (Admin Users &amp; Permissions)</h2>
                <div className="admin-table-wrap">
                    <table className="admin-table">
                        <thead><tr><th>ชื่อผู้ดูแล</th><th>อีเมล</th><th>บทบาท</th><th>ขอบเขตสิทธิ์</th></tr></thead>
                        <tbody>
                            {admins.map(u => (
                                <tr key={u.id}>
                                    <td><strong>{u.name}</strong></td>
                                    <td>{u.email}</td>
                                    <td><code>{u.role}</code></td>
                                    <td className="admin-muted">ตรวจยอดโอน อนุมัติเอเจนซี่/วอยเชอร์ อนุมัติ Payout จัดการโรงแรม ปิดเคส (ไม่มีสิทธิ์ส่ง/เลือกเลขวอยเชอร์แทนผู้ขาย)</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    );
}
