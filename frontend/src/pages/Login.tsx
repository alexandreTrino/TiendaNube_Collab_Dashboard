import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { IS_DEMO } from '../api/client';
import { Logo } from '../components/Layout';
import { Button, Field, inputCls } from '../components/ui';
import { useSession } from '../lib/session';

function Illustration() {
  // Hojas tropicales y un frasco de aceite: el mundo botánico de Paradise.
  return (
    <svg viewBox="0 0 400 360" className="h-auto w-full max-w-[440px]" aria-hidden>
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2f8f66" /><stop offset="1" stopColor="#14563d" /></linearGradient>
        <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f5c38b" /><stop offset="1" stopColor="#e8613c" /></linearGradient>
      </defs>
      <circle cx="250" cy="150" r="120" fill="#1b5a42" />
      <path d="M60 330c10-120 90-200 210-220-20 120-100 200-210 220z" fill="url(#g1)" />
      <path d="M70 322c50-70 110-130 190-200" stroke="#b9f0c8" strokeWidth="3" fill="none" strokeLinecap="round" opacity=".7" />
      <path d="M380 300c-60-40-90-110-80-190 70 30 110 100 80 190z" fill="#2a7a57" />
      <path d="M372 290c-25-50-45-100-62-170" stroke="#b9f0c8" strokeWidth="2.5" fill="none" opacity=".6" />
      <ellipse cx="220" cy="336" rx="110" ry="12" fill="#0a2b20" opacity=".5" />
      <rect x="185" y="150" width="70" height="180" rx="22" fill="url(#g2)" />
      <rect x="185" y="150" width="20" height="180" rx="10" fill="#fff" opacity=".18" />
      <rect x="203" y="112" width="34" height="44" rx="6" fill="#0f3d2e" />
      <rect x="196" y="98" width="48" height="20" rx="8" fill="#eaf7ee" />
      <rect x="195" y="215" width="50" height="56" rx="8" fill="#eaf7ee" opacity=".92" />
      <path d="M208 252c0-14 10-24 24-24-2 15-11 23-24 24z" fill="#1d7a57" />
      <circle cx="120" cy="90" r="6" fill="#b9f0c8" opacity=".7" /><circle cx="330" cy="60" r="4" fill="#b9f0c8" opacity=".6" />
    </svg>
  );
}

export default function Login() {
  const { login } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e?: FormEvent, creds?: { email: string; password: string }) => {
    e?.preventDefault();
    setBusy(true); setError('');
    try { await login(creds?.email ?? email, creds?.password ?? password); }
    catch (err: any) { setError(err.message ?? 'No se pudo iniciar sesión'); }
    finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-full lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <section className="relative flex flex-col justify-between gap-8 overflow-hidden bg-brand px-6 py-8 text-brand-ink sm:px-12 sm:py-12">
        <Logo className="text-[20px] text-white" />
        <div className="grid items-center gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <h1 className="font-display text-[34px] font-semibold leading-[1.05] tracking-tight sm:text-[48px]">Tus ventas en Paradise, claras y al día.</h1>
            <p className="mt-4 max-w-[46ch] text-[16px] text-white/80">Venta neta, productos estrella, estados que más compran y stock de tu marca. Solo tus datos, sin información de los clientes.</p>
          </div>
          <Illustration />
        </div>
        <p className="text-[13px] text-white/60">Paradise MX · Skincare natural y vegano</p>
      </section>
      <section className="flex items-center justify-center px-6 py-10">
        <form onSubmit={submit} className="w-full max-w-[380px] space-y-4">
          <div>
            <h2 className="font-display text-[26px] font-semibold">Iniciar sesión</h2>
            <p className="text-[14px] text-muted">Usa el acceso que te envió el equipo de Paradise.</p>
          </div>
          <Field label="Email"><input id="login-email" type="email" autoComplete="username" required className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@marca.com" /></Field>
          <Field label="Contraseña">
            <div className="relative">
              <input id="login-password" type={show ? 'text' : 'password'} autoComplete="current-password" required className={`${inputCls} pr-11`} value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" onClick={() => setShow(!show)} className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center text-muted" aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </Field>
          {error && <p className="text-[14px] text-down" role="alert">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}><Lock size={16} aria-hidden /> {busy ? 'Entrando…' : 'Entrar'}</Button>
          <p className="text-[13px] text-muted">¿Olvidaste tu contraseña? Pídele a Paradise que la restablezca.</p>
          {IS_DEMO && (
            <div className="space-y-2 rounded-xl border border-dashed border-line p-3">
              <p className="text-[13px] text-muted">Prototipo con datos de demostración. Entra como:</p>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="soft" onClick={() => submit(undefined, { email: 'ceo@weflow.demo', password: 'demo12345a' })}>Marca (We Flow)</Button>
                <Button type="button" variant="ghost" onClick={() => submit(undefined, { email: 'admin@paradise.demo', password: 'demo12345a' })}>Admin Paradise</Button>
              </div>
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
