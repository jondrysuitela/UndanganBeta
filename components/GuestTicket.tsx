'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { qrText } from '@/lib/qr';

/** Tombol "QR masuk" untuk tamu yang membuka link pribadinya (?g=kode). */
export default function GuestTicket({ couple }: { couple: string }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [img, setImg] = useState('');
  const [open, setOpen] = useState(false);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const g = (p.get('g') || '').toLowerCase();
    if (!/^[a-z0-9]{4,20}$/.test(g)) return;
    setCode(g);
    setName((p.get('to') || '').slice(0, 60));
    QRCode.toDataURL(qrText(g), { width: 560, margin: 1 }).then(setImg);
    const t = setTimeout(() => setShow(true), 2500);
    return () => clearTimeout(t);
  }, []);
  if (!code || !show) return null;
  return (
    <>
      <button className="tkt-btn" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v7h-7"/></svg>
        QR masuk
      </button>
      {open && (
        <div className="tkt" role="dialog" aria-modal="true" aria-label="QR masuk" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div>
            <p>Tunjukkan ke penerima tamu</p>
            {name && <h3>{name}</h3>}
            <p>{couple}</p>
            {img && <img src={img} alt={`QR masuk untuk ${name || 'tamu'}`} />}
            <p style={{ fontSize: 12 }}>Simpan tangkapan layar ini supaya tetap bisa dipakai tanpa internet.</p>
            <button onClick={() => setOpen(false)}>Tutup</button>
          </div>
        </div>
      )}
    </>
  );
}
