import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: "Let's Go Ja (เลทส์โกจ้า) | วอยเชอร์โรงแรม",
  description: 'เลือกโรงแรม เปรียบเทียบวอยเชอร์จากบล็อกเกอร์และเอเจนซี่ แล้วเก็บไว้สำหรับทริปถัดไป',
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL!),
  icons: {
    icon: [
      { url: '/favicon.ico', type: 'image/x-icon' },
      { url: '/brand/favicon.svg', type: 'image/svg+xml', sizes: 'any' },
    ],
    apple: { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
  },
  manifest: '/manifest.webmanifest',
  openGraph: {
    siteName: "Let's Go Ja",
    locale: 'th_TH',
    type: 'website',
    images: [{ url: '/brand/letsgoja-1200x630.png', width: 1200, height: 630, alt: "Let's Go Ja ตลาดวอยเชอร์โรงแรม" }],
  },
};

export const viewport: Viewport = { themeColor: '#07175A' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="th"><body>{children}</body></html>;
}
