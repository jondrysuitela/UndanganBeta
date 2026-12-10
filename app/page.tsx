import type { Metadata } from 'next';
import Landing from '@/components/landing/Landing';
import { PRICES } from '@/lib/types';
import './landing.css';

export const metadata: Metadata = {
  title: 'Undangan Beta · Undangan pernikahan digital',
  description: 'Buat undangan pernikahan digital sendiri: 36 tema, RSVP, amplop digital, daftar kado, QR masuk, dan kamera tamu. Mulai gratis.',
};

export default function Home() {
  return <Landing premium={PRICES.premium} eksklusif={PRICES.eksklusif} />;
}
