'use client';
import { useState } from 'react';
export default function CopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button className="btn fill" type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); } catch { prompt('Salin manual:', text); }
    }}>{ok ? 'Tersalin' : label}</button>
  );
}
