'use client';

// Recuperar la contraseña del portal (flujo que ya tiene el backend):
//   1) Sin token: POST /api/auth/forgot { email } -> envía un email con
//      el enlace /login/reset?token=… (caduca en 1 hora). Responde ok aunque
//      el email no exista, para no revelar qué cuentas hay.
//   2) Con token: POST /api/auth/reset { token, password }.
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { API_BASE } from '@/lib/apiBase';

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
    <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
      <p className="nv-muted" style={{ margin: 0, lineHeight: 1.6 }}>
        Escribe el email de tu cuenta y te enviaremos un enlace para crear una contraseña nueva.
      </p>
      <label className="nv-label" htmlFor="reset-email">Email</label>
      <input
        id="reset-email"
        type="email"
        autoComplete="email"
        className="nv-input"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      {error && <p role="alert" className="nv-notice nv-notice-error" style={{ margin: 0 }}>{error}</p>}
      <button type="submit" disabled={sending} className="nv-btn nv-btn-primary nv-btn-block">
        {sending ? 'Enviando…' : 'Enviar enlace'}
      </button>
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
      <div style={{ display: 'grid', gap: 14 }}>
        <p role="status" className="nv-notice nv-notice-success" style={{ margin: 0 }}>
          Contraseña cambiada. Ya puedes entrar con la nueva.
        </p>
        <a href="/login" className="nv-btn nv-btn-primary nv-btn-block">Ir a iniciar sesión</a>
      </div>
    );
  }

  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
      <label className="nv-label" htmlFor="reset-password">Contraseña nueva</label>
      <input
        id="reset-password"
        type="password"
        autoComplete="new-password"
        className="nv-input"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <label className="nv-label" htmlFor="reset-confirm">Repite la contraseña</label>
      <input
        id="reset-confirm"
        type="password"
        autoComplete="new-password"
        className="nv-input"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
      />
      <p className="nv-small nv-muted" style={{ margin: 0 }}>Mínimo {MIN_PASSWORD} caracteres.</p>
      {error && <p role="alert" className="nv-notice nv-notice-error" style={{ margin: 0 }}>{error}</p>}
      {error && error.includes('caducado') && (
        <a href="/login/reset" className="nv-link-accent">Pedir un enlace nuevo</a>
      )}
      <button type="submit" disabled={saving} className="nv-btn nv-btn-primary nv-btn-block">
        {saving ? 'Guardando…' : 'Guardar contraseña'}
      </button>
    </form>
  );
}

function ResetInner() {
  const sp = useSearchParams();
  const token = sp.get('token') || '';

  return (
    <main className="nv-page">
      <div className="nv-shell" style={{ maxWidth: 460 }}>
        <section className="nv-card" style={{ display: 'grid', gap: 16 }}>
          <a href="/login" className="nv-link-accent" style={{ fontSize: 14 }}>← Volver a iniciar sesión</a>
          <h1 className="nv-h1" style={{ margin: 0 }}>
            {token ? 'Crea una contraseña nueva' : 'Recuperar contraseña'}
          </h1>
          {token ? <NewPasswordForm token={token} /> : <RequestLinkForm />}
        </section>
      </div>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<main className="nv-page" />}>
      <ResetInner />
    </Suspense>
  );
}
