'use client';

import dynamic from 'next/dynamic';

const Marketplace = dynamic(() => import('./marketplace'), { ssr: false });

export default function MarketplaceClient() {
  return <Marketplace />;
}
