'use client';

import { useId, useState } from 'react';
import { FilePreviewModal } from './file-preview';

export function VoucherFileDownloads({ offerId, count }: { offerId: string; count: number }) {
    const inputId = useId();
    const [slot, setSlot] = useState('1');
    const [previewOpen, setPreviewOpen] = useState(false);
    const index = Number(slot);
    const valid = Number.isInteger(index) && index >= 1 && index <= count;
    const src = `/api/voucher-files/${encodeURIComponent(offerId)}/${index}`;
    return <details>
        <summary>ไฟล์วอยเชอร์ส่วนตัว {count} ใบ</summary>
        <div className="actions">
            <label htmlFor={inputId}>เลือกใบที่</label>
            <input id={inputId} type="number" min={1} max={count} step={1} value={slot} onChange={e => setSlot(e.target.value)}/>
            {valid ? <button type="button" className="secondary button" onClick={() => setPreviewOpen(true)}>ดูไฟล์ใบที่ {index}</button> : null}
        </div>
        {previewOpen && valid ? <FilePreviewModal src={src} title={`ไฟล์วอยเชอร์ใบที่ ${index}`} onClose={() => setPreviewOpen(false)} /> : null}
    </details>;
}

type UploadBatch = { token: string; offerId: string; uploaded: number };

export async function uploadVoucherFiles(
    files: File[],
    csrf: string,
    offerId: string | undefined,
    previousBatch: UploadBatch | null,
    update: (batch: UploadBatch) => void,
) {
    let batch = previousBatch;
    if (!batch) {
        const response = await fetch('/api/voucher-files', {
            method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
            body: JSON.stringify({ offerId, quantity: files.length }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'เริ่มอัปโหลดไฟล์วอยเชอร์ไม่สำเร็จ');
        batch = { token: data.token, offerId: data.offerId, uploaded: 0 };
        update(batch);
    }
    for (let i = batch.uploaded; i < files.length; i++) {
        const file = files[i];
        const response = await fetch(`/api/voucher-files?slot=${i + 1}`, {
            method: 'PUT', headers: { 'content-type': file.type, 'x-csrf-token': csrf, 'x-voucher-batch': batch.token },
            body: file,
        });
        if (!response.ok) {
            const data = await response.json().catch(() => null);
            throw new Error(data?.error || `อัปโหลดวอยเชอร์ใบที่ ${i + 1} ไม่สำเร็จ`);
        }
        batch = { ...batch, uploaded: i + 1 };
        update(batch);
    }
    return batch;
}
