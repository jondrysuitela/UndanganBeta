import type { Metadata } from 'next';
import Engine from '@/components/Engine';

export const metadata: Metadata = { title: 'Tema undangan · Undangan Beta', description: 'Coba 36 tema undangan pernikahan digital langsung di browser.' };

export default function Tema() {
  return <Engine mode="studio" startHash="tema" />;
}
