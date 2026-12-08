'use client';
import { useState } from 'react';
import { AppState, Field, Icon, Mutate } from './ui';

export function AdminSettings({ state, mutate }: { state: AppState; mutate: Mutate }) {
    const [feePct, setFeePct] = useState((state.settings.feeBps || 0) / 100);
    const [allowPrice, setAllowPrice] = useState(Boolean(state.settings.allowSellerPriceUpdates));
    const [busy, setBusy] = useState(false);

    const admins = (state.admin?.users || []).filter(u => u.role === 'admin');

    return (
        <div className="admin-stack">
            <div className="admin-page-head">
                <div>
                    <h1>ตั้งค่าระบบและนโยบาย</h1>
                    <p>กำหนดอัตราค่าธรรมเนียม นโยบายการแก้ราคา สิทธิ์ผู้ดูแลระบบ และกฎการทำงานของแพลตฟอร์ม</p>
                </div>
            </div>

            <div className="admin-two-col">
                <section className="admin-card admin-stack">
                    <h2><Icon name="creditCard" size={18} /> ค่าธรรมเนียมและเงื่อนไขรายการวอยเชอร์</h2>
                    <p className="admin-muted">คำนวณจากกำไร (ราคาขายหักต้นทุนต่อใบ) และล็อกอัตรา ณ เวลาที่ผู้ซื้อสร้างคำสั่งซื้อ (Profit-based Commission)</p>
                    <form className="admin-stack" onSubmit={async e => {
                        e.preventDefault();
                        if (busy) return;
                        setBusy(true);
                        try {
                            await mutate('settings.save', { feeBps: Math.round(feePct * 100), allowSellerPriceUpdates: allowPrice });
                        } finally { setBusy(false); }
                    }}>
                        <Field label="อัตราค่าฝากขายจากกำไร (%)">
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
                    <h2><Icon name="shield" size={18} /> นโยบายและระยะเวลามาตรฐานระบบ</h2>
                    <div className="admin-info-box">
                        <p><b>ระยะเวลาชำระเงินคำสั่งซื้อ:</b> 15 นาทีหลังสร้างคำสั่งซื้อ (ปล่อยสต็อกอัตโนมัติเมื่อหมดเวลา)</p>
                        <p><b>ระยะเวลาแจ้งเตือนผู้ขายจัดส่ง:</b> แสดงสถานะล่าช้าเมื่อเกิน 48 ชั่วโมงหลังยืนยันยอดเงินเข้า</p>
                        <p><b>เงื่อนไขการโอนเงินให้เอเจนซี่ (Payout):</b> โอนหลังผู้ซื้อยืนยันรับวอยเชอร์และไม่มีข้อพิพาทค้างอยู่</p>
                        <p><b>นโยบายคืนเงิน:</b> กักวอยเชอร์เดิมเข้าสถานะกักตรวจ (Quarantined) เพื่อป้องกันการใช้งานซ้ำ</p>
                        <p><b>การแจ้งเตือน:</b> แจ้งเตือนในระบบและ LINE (เมื่อเปิดใช้งาน `LINE_MODE`)</p>
                    </div>
                </section>
            </div>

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
                                    <td className="admin-muted">ตรวจยอดโอน อนุมัติเอเจนซี่/วอยเชอร์ จัดการข้อมูลโรงแรม ดูคลัง ปิดเคส (ไม่มีสิทธิ์ส่ง/เลือกเลขวอยเชอร์แทนผู้ขาย)</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    );
}
