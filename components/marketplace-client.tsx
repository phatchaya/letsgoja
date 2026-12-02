'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { canonicalPageUrl } from '../lib/app-origins.mjs';
import { BrandLoading } from './brand';

const Marketplace = dynamic(() => import('./marketplace'), { ssr: false, loading: BrandLoading });

export default function MarketplaceClient() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const destination = canonicalPageUrl(window.location.href);
    if (destination) window.location.replace(destination);
    else setReady(true);
  }, []);
  return ready ? <Marketplace /> : <BrandLoading />;
}
