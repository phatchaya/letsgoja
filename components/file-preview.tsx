'use client';
import { type ReactNode, useEffect, useState } from 'react';
import { Icon } from './ui';

export function FilePreviewModal({
    src,
    title,
    subtitle,
    onClose,
    footerLeft,
}: {
    src: string;
    title: string;
    subtitle?: string;
    onClose: () => void;
    footerLeft?: ReactNode;
}) {
    const [state, setState] = useState<{ loading: boolean; url: string; contentType: string; error: string }>({
        loading: true,
        url: '',
        contentType: '',
        error: '',
    });

    useEffect(() => {
        let active = true;
        let objectUrl = '';
        setState({ loading: true, url: '', contentType: '', error: '' });
        const inlineSrc = `${src}${src.includes('?') ? '&' : '?'}inline=1`;
        fetch(inlineSrc, { cache: 'no-store' })
            .then(async res => {
                if (!res.ok) throw new Error('ไม่สามารถโหลดไฟล์ได้');
                const contentType = res.headers.get('content-type') || '';
                const blob = await res.blob();
                objectUrl = URL.createObjectURL(blob);
                if (active) {
                    setState({
                        loading: false,
                        url: objectUrl,
                        contentType: contentType || blob.type,
                        error: '',
                    });
                } else {
                    URL.revokeObjectURL(objectUrl);
                }
            })
            .catch(err => {
                if (active) {
                    setState({
                        loading: false,
                        url: '',
                        contentType: '',
                        error: err instanceof Error ? err.message : 'โหลดไฟล์ไม่สำเร็จ',
                    });
                }
            });
        return () => {
            active = false;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [src]);

    return (
        <div className="admin-drawer-backdrop" onClick={onClose}>
            <div className="admin-preview-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label={title}>
                <div className="admin-drawer-head">
                    <div>
                        <h3>{title}</h3>
                        {subtitle && <small className="admin-muted">{subtitle}</small>}
                    </div>
                    <div className="admin-row-between">
                        <a className="admin-btn-secondary" href={src} download>
                            <Icon name="download" size={14} /> ดาวน์โหลด
                        </a>
                        <button type="button" className="admin-icon-btn" onClick={onClose} aria-label="ปิดพรีวิว">
                            <Icon name="close" size={18} />
                        </button>
                    </div>
                </div>
                <div className="admin-preview-body">
                    {state.loading ? (
                        <div className="admin-empty">กำลังโหลดตัวอย่างไฟล์…</div>
                    ) : state.error ? (
                        <div className="admin-empty error">{state.error}</div>
                    ) : state.contentType.includes('pdf') ? (
                        <iframe src={state.url} title={title} className="admin-preview-pdf" />
                    ) : state.contentType.startsWith('image/') ? (
                        <img src={state.url} alt={title} className="admin-preview-img" />
                    ) : (
                        <div className="admin-empty">ไม่สามารถแสดงพรีวิวไฟล์ประเภทนี้ในเบราว์เซอร์ กรุณากดดาวน์โหลด</div>
                    )}
                </div>
                <div className="admin-preview-foot">
                    <div>{footerLeft}</div>
                    <button type="button" className="admin-btn-secondary" onClick={onClose}>ปิด</button>
                </div>
            </div>
        </div>
    );
}
