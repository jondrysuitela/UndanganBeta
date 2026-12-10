import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://undanganbeta.vercel.app'),
  openGraph: { images: ['/brand/og.png'], siteName: 'Undangan Beta' },
  title: 'Undangan Beta',
  description: 'Undangan pernikahan digital dengan 34 tema, musik, RSVP, amplop digital, dan kamera tamu.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

const FONTS =
  'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Figtree:wght@400;500;600;700&family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500&family=Playfair+Display:ital,wght@0,500;0,700;1,500&family=Great+Vibes&family=Italiana&family=Marcellus&family=DM+Serif+Display:ital@0;1&family=Josefin+Sans:wght@400;600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONTS} />
        <link rel="stylesheet" href="/rangkai/rangkai.css?v=7" />
      </head>
      <body>
        {children}
      </body>
    </html>
  );
}
