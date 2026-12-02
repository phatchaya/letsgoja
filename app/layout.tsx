import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: "Let's Go Ja (เลทส์โกจ้า) | วอยเชอร์โรงแรม", description: 'เลือกโรงแรม เปรียบเทียบวอยเชอร์จากบล็อกเกอร์และเอเจนซี่ แล้วเก็บไว้สำหรับทริปถัดไป', icons: { icon: '/mark.svg' } };
export default function RootLayout({ children }: {
    children: React.ReactNode;
}) { return <html lang="th"><body>{children}</body></html>; }
