'use client';
import { useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';

function LoginForm() {
  const next = useSearchParams().get('next') || '/dashboard';
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [err, setErr] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setState('sending');
    const sb = supabaseBrowser();
    const redirect = `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
    if (error) {
      setErr(error.message);
      setState('idle');
    } else setState('sent');
  }

  async function google() {
    const sb = supabaseBrowser();
    await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
  }

  return (
    <main className="app" style={{ maxWidth: 460 }}>
      <a className="logo" href="/" style={{ fontSize: 26 }}>Rangkai</a>
      <h1 style={{ marginTop: 28 }}>Masuk</h1>
      <p className="muted">Masuk untuk membuat dan mengelola undangan Anda. Tidak perlu kata sandi.</p>
      {state === 'sent' ? (
        <div className="card2">
          <b>Cek email Anda.</b>
          <p className="muted">Kami mengirim link masuk ke {email}. Buka link itu di perangkat ini.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="card2" style={{ display: 'grid', gap: 12 }}>
          <label style={{ display: 'grid', gap: 6, fontWeight: 600, fontSize: 14 }}>
            Email
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@email.com" />
          </label>
          <button className="btn fill" disabled={state === 'sending'} style={{ justifyContent: 'center' }}>
            {state === 'sending' ? 'Mengirim…' : 'Kirim link masuk'}
          </button>
          <button type="button" className="btn" onClick={google} style={{ justifyContent: 'center' }}>
            Masuk dengan Google
          </button>
          {err && <p className="err">{err}</p>}
        </form>
      )}
    </main>
  );
}

export default function Login() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
