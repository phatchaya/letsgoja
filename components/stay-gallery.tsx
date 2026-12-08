'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './ui';
import styles from './stay-gallery.module.css';

const filters = [
    ['all', 'รูปทั้งหมด'],
    ['hotel', 'รูปโรงแรม'],
    ['review', 'รูปห้องพักและรีวิว'],
] as const;
type Filter = typeof filters[number][0];

export function StayGallery({ hotel, cover, room, reviewPhotos = [] }: {
    hotel: string;
    cover: string;
    room: string;
    reviewPhotos?: string[];
}) {
    const photos = [
        ...(cover ? [{ src: cover, label: hotel, kind: 'hotel' as const }] : []),
        ...[...new Set(reviewPhotos)].map((key, index) => ({
            src: '/api/review-photos/' + key,
            label: `${room} · รูปรีวิว ${index + 1}`,
            kind: 'review' as const,
        })),
    ];
    const [filter, setFilter] = useState<Filter>('all');
    const [selected, setSelected] = useState<string | null>(null);
    const dialog = useRef<HTMLDialogElement>(null);
    const panel = useRef<HTMLDivElement>(null);
    const back = useRef<HTMLButtonElement>(null);
    const activeThumb = useRef<HTMLButtonElement>(null);
    const opener = useRef<HTMLButtonElement>(null);
    const title = useId();
    const shown = photos.filter(photo => filter === 'all' || filter === photo.kind);
    const index = shown.findIndex(photo => photo.src === selected);
    const active = shown[index];
    const viewing = Boolean(active);
    const preview = photos.slice(0, 7);

    useEffect(() => {
        if (viewing) back.current?.focus({ preventScroll: true });
    }, [viewing]);

    useEffect(() => {
        if (!selected) return;
        const thumb = activeThumb.current;
        const strip = thumb?.parentElement;
        if (thumb && strip) strip.scrollLeft += thumb.getBoundingClientRect().left
            - strip.getBoundingClientRect().left - (strip.clientWidth - thumb.clientWidth) / 2;
    }, [selected]);

    function changeFilter(next: Filter) {
        setFilter(next);
        setSelected(null);
        if (panel.current) panel.current.scrollTop = 0;
    }

    function move(offset: number) {
        setSelected(shown[(index + offset + shown.length) % shown.length].src);
    }

    if (!photos.length) return null;

    return <>
        <button ref={opener} type="button" className={styles.preview} data-count={preview.length}
            onClick={() => { changeFilter('all'); dialog.current?.showModal(); }}>
            {preview.map(photo => <img key={photo.src} src={photo.src} alt="" loading="lazy" />)}
            <span className={styles.open}><Icon name="grid" size={17} /> ดูรูปทั้งหมด ({photos.length})</span>
        </button>
        <dialog ref={dialog} className={styles.dialog} data-stay-gallery aria-labelledby={title}
            onClose={() => opener.current?.focus()}
            onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}
            onKeyDown={event => {
                if (!active || shown.length < 2 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
                event.preventDefault();
                move(event.key === 'ArrowLeft' ? -1 : 1);
            }}>
            <div className={styles.frame}>
                <div className={styles.header}>
                    <h4 id={title}>แกลเลอรี · {hotel}</h4>
                    <button type="button" autoFocus className={styles.round} aria-label="ปิดแกลเลอรี" onClick={() => dialog.current?.close()}>
                        <Icon name="close" />
                    </button>
                    <div className={styles.filters} aria-label="หมวดรูป">
                        {filters.map(([value, label]) => {
                            const count = value === 'all' ? photos.length : photos.filter(photo => photo.kind === value).length;
                            return count > 0 && <button type="button" key={value} aria-pressed={filter === value}
                                onClick={() => changeFilter(value)}>{label} ({count})</button>;
                        })}
                    </div>
                </div>
                {active ? <div className={styles.viewer}>
                    <figure className={styles.figure}>
                        <img src={active.src} alt={active.label} />
                        {shown.length > 1 && <>
                            <button type="button" className={styles.round} data-direction="prev" aria-label="รูปก่อนหน้า" onClick={() => move(-1)}><Icon name="right" /></button>
                            <button type="button" className={styles.round} data-direction="next" aria-label="รูปถัดไป" onClick={() => move(1)}><Icon name="right" /></button>
                        </>}
                        <figcaption aria-live="polite">{active.label}<span>{index + 1} / {shown.length}</span></figcaption>
                    </figure>
                    <div className={styles.filmstrip}>
                        <button ref={back} type="button" className={styles.back} onClick={() => setSelected(null)}>
                            <Icon name="grid" /> แกลเลอรี
                        </button>
                        <div className={styles.thumbs}>
                            {shown.map((photo, i) => <button type="button" key={photo.src}
                                ref={i === index ? activeThumb : undefined} aria-current={i === index ? 'true' : undefined}
                                aria-label={`ดู ${photo.label}`} onClick={() => setSelected(photo.src)}>
                                <img src={photo.src} alt="" loading="lazy" />
                            </button>)}
                        </div>
                    </div>
                </div> : <div ref={panel} className={styles.scroll}><div className={styles.grid}>
                    {shown.map(photo => <button type="button" key={photo.src} aria-label={`เปิด ${photo.label}`} onClick={() => setSelected(photo.src)}>
                        <img src={photo.src} alt="" loading="lazy" />
                    </button>)}
                </div></div>}
            </div>
        </dialog>
    </>;
}
