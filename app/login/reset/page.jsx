'use client';

// Recuperar la contraseña del portal (flujo que ya tiene el backend):
//   1) Sin token: POST /api/auth/forgot { email } -> envía un email con
//      el enlace /login/reset?token=… (caduca en 1 hora). Responde ok aunque
//      el email no exista, para no revelar qué cuentas hay.
//   2) Con token: POST /api/auth/reset { token, password }.
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { API_BASE } from '@/lib/apiBase';
import AuthCard from '@/components/AuthCard';
import { Button, Input } from '@/components/ui';

const MIN_PASSWORD = 8;

async function postJson(path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function RequestLinkForm() {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setError('');
    const clean = email.trim().toLowerCase();
    if (!clean || !clean.includes('@')) return setError('Escribe el email con el que entras al portal.');
    setSending(true);
    try {
      const r = await postJson('/api/auth/forgot', { email: clean });
      if (!r.ok) throw new Error();
      setSent(true);
    } catch {
      setError('No se ha podido enviar el correo. Inténtalo de nuevo en unos minutos.');
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <p role="status" className="nv-notice nv-notice-success" style={{ margin: 0 }}>
        Si ese email tiene una cuenta, te hemos enviado un enlace para crear una contraseña nueva. Caduca en 1 hora.
        Revisa también la carpeta de spam.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="nv-auth-form">
      <p className="nv-muted" style={{ margin: 0, lineHeight: 1.6 }}>
        Escribe el email de tu cuenta y te enviaremos un enlace para crear una contraseña nueva.
      </p>
      <Input id="reset-email" label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@email.com" />
      {error && <p role="alert" className="nv-notice nv-notice-error" style={{ margin: 0 }}>{error}</p>}
      <Button type="submit" block loading={sending}>{sending ? 'Enviando…' : 'Enviar enlace'}</Button>
    </form>
  );
}

function NewPasswordForm({ token }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (password.length < MIN_PASSWORD) return setError(`La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`);
    if (password !== confirm) return setError('Las contraseñas no coinciden.');
    setSaving(true);
    try {
      const r = await postJson('/api/auth/reset', { token, password });
      if (!r.ok) {
        setError(
          r.status === 400
            ? 'El enlace no es válido o ha caducado. Pide uno nuevo.'
            : 'No se ha podido cambiar la contraseña. Inténtalo de nuevo.'
        );
        return;
      }
      setDone(true);
    } catch {
      setError('No se ha podido cambiar la contraseña. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  if (done) {
    return (
      <div className="nv-auth-form">
        <p role="status" className="nv-notice nv-notice-success" style={{ margin: 0 }}>
          Contraseña cambiada. Ya puedes entrar con la nueva.
        </p>
        <Button href="/login" block>Ir a iniciar sesión</Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="nv-auth-form">
      <Input id="reset-password" label="Contraseña nueva" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint={`Mínimo ${MIN_PASSWORD} caracteres.`} />
      <Input id="reset-confirm" label="Repite la contraseña" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      {error && <p role="alert" className="nv-notice nv-notice-error" style={{ margin: 0 }}>{error}</p>}
      {error && error.includes('caducado') && (
        <a href="/login/reset" className="nv-link-accent">Pedir un enlace nuevo</a>
      )}
      <Button type="submit" block loading={saving}>{saving ? 'Guardando…' : 'Guardar contraseña'}</Button>
    </form>
  );
}

function ResetInner() {
  const sp = useSearchParams();
  const token = sp.get('token') || '';

  return (
    <AuthCard label="Recuperar contraseña">
      <a href="/login" className="nv-page-back"><span aria-hidden="true">←</span> Volver a iniciar sesión</a>
      <h1 className="nv-auth-title">{token ? 'Crea una contraseña nueva' : 'Recuperar contraseña'}</h1>
      {token ? <NewPasswordForm token={token} /> : <RequestLinkForm />}
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<main className="nv-auth" />}>
      <ResetInner />
    </Suspense>
  );
}
