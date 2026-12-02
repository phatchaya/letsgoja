'use client';

import { useEffect, useRef, useState } from 'react';
import { readVoucherImage } from '../lib/voucher-ocr';
import { parseVoucherText, type VoucherSuggestions } from '../lib/voucher-import';
import { stayDayLabels } from '../lib/voucher-details';
import type { Hotel } from './ui';

export const voucherFieldLabels = {
  hotelId: 'โรงแรม', room: 'รูมไทป์', nights: 'จำนวนคืน', guests: 'จำนวนผู้ใหญ่',
  breakfast: 'อาหารเช้า', weekend: 'คืนเสาร์', validFrom: 'วันเริ่มใช้สิทธิ์', expires: 'วันหมดอายุ',
  stayDays: 'คืนที่เข้าพักได้', stayExclusions: 'ช่วงที่งดใช้', bookingEmail: 'อีเมลสำหรับจอง',
  bookingNotice: 'เงื่อนไขจองล่วงหน้า', terms: 'เงื่อนไขประกาศ', transfer: 'เงื่อนไขการโอนสิทธิ์',
} satisfies Record<keyof VoucherSuggestions, string>;

type Props = {
  hotels: Hotel[];
  canApplyAutomatically: () => boolean;
  onApply: (values: VoucherSuggestions) => void;
  onBlocked: (blocked: boolean) => void;
};

export function VoucherImageImport({ hotels, canApplyAutomatically, onApply, onBlocked }: Props) {
  const request = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState<VoucherSuggestions | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  function apply(values: VoucherSuggestions) {
    onApply(values);
    setPending(null);
    onBlocked(false);
    const found = (Object.keys(values) as (keyof VoucherSuggestions)[]).map(key => voucherFieldLabels[key]);
    setStatus('กรอกข้อมูลจากรูปแล้ว โปรดตรวจ ' + found.join(', ') + ' และกรอกช่องที่ยังว่าง');
  }

  async function read(file: File) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPending(null);
    setProgress(0);
    setStatus('');
    onBlocked(true);
    try {
      const text = await readVoucherImage(file, value => {
        if (!controller.signal.aborted) setProgress(value);
      }, controller.signal);
      if (controller.signal.aborted) return;
      const values = parseVoucherText(text, hotels);
      if (!Object.keys(values).length) {
        setStatus('ไม่พบข้อมูลที่กรอกได้ ลองเลือกรูปที่ชัดขึ้น หรือกรอกเองด้านล่าง');
        onBlocked(false);
      } else if (canApplyAutomatically()) {
        apply(values);
      } else {
        setPending(values);
        setStatus('มีข้อมูลเดิมในแบบฟอร์ม เลือกว่าจะใช้ค่าที่อ่านได้แทนช่องต่อไปนี้หรือเก็บค่าเดิม');
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setStatus(error instanceof Error ? error.message : 'อ่านรูปไม่สำเร็จ กรุณาลองอีกครั้งหรือกรอกข้อมูลเอง');
      onBlocked(false);
    } finally {
      if (request.current === controller) setProgress(null);
    }
  }

  function keepDraft() {
    request.current?.abort();
    request.current = null;
    setProgress(null);
    setPending(null);
    setStatus('เก็บข้อมูลเดิมในแบบฟอร์มแล้ว');
    onBlocked(false);
  }

  return <section className="panel stack">
    <h2>กรอกข้อมูลจากรูปวอยเชอร์</h2>
    <p id="voucher-image-help" className="muted">เลือกภาพภาษาไทยหรืออังกฤษ ระบบอ่านบนอุปกรณ์ของคุณโดยไม่ส่งรูปขึ้นเซิร์ฟเวอร์ ราคาขายและจำนวนใบให้ผู้ขายกรอกเอง</p>
    <label className="field"><span>เลือกรูปวอยเชอร์</span>
      <input type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="voucher-image-help voucher-image-types"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void read(file);
        }} />
    </label>
    <small id="voucher-image-types" className="muted">JPG, PNG หรือ WebP ขนาดไม่เกิน 12 MB</small>
    {progress !== null && <div className="stack">
      <span role="status">กำลังอ่านข้อความจากรูป…</span>
      <progress aria-label="ความคืบหน้าการอ่านวอยเชอร์" max={100} value={progress} />
      <button type="button" className="text-link" onClick={keepDraft}>ยกเลิกการอ่านรูป</button>
    </div>}
    {status && <p role="status" className="notice">{status}</p>}
    {pending && <>
      <dl>{(Object.keys(pending) as (keyof VoucherSuggestions)[]).map(key => {
        const value = pending[key];
        const display = key === 'hotelId' ? hotels.find(h => h.id === value)?.name
          : Array.isArray(value) ? value.map(day => stayDayLabels[day]).join(', ')
          : typeof value === 'boolean' ? (value ? 'ใช่' : 'ไม่ใช่') : value;
        return <div key={key}><dt><b>{voucherFieldLabels[key]}</b></dt><dd>{display}</dd></div>;
      })}</dl>
      <div className="actions">
        <button type="button" className="blue-button" onClick={() => apply(pending)}>ใช้ข้อมูลที่อ่านได้</button>
        <button type="button" className="secondary button" onClick={keepDraft}>เก็บข้อมูลเดิม</button>
      </div>
    </>}
  </section>;
}
