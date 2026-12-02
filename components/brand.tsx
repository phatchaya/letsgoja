import Link from 'next/link';
import styles from './brand.module.css';

type Surface = 'light' | 'dark';

export function BrandHome({ surface = 'light' }: { surface?: Surface }) {
  return (
    <Link href="/hotels" aria-label="Let's Go Ja – หน้าแรก" className={styles.home}>
      <picture className={styles.lockup}>
        <source media="(max-width: 299px)" srcSet={`/brand/mark-${surface}.svg`} width={472} height={405} />
        <img src={`/brand/letsgoja-${surface}.svg`} width={2016} height={405} alt="" />
      </picture>
    </Link>
  );
}

export function BrandMark() {
  return <img className={styles.mark} src="/brand/mark-light.svg" width={472} height={405} alt="" />;
}

export function BrandLoading() {
  return (
    <div className="loading" role="status">
      <BrandMark />
      <span>กำลังเตรียมทริปของคุณ…</span>
    </div>
  );
}
