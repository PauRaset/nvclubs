'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AuthCard from '@/components/AuthCard';
import { Button, Input } from '@/components/ui';
import { setSession } from '@/lib/apiClient';
import { API_BASE } from '@/lib/apiBase';
import { clubSessionState, clearClubSession, readToken, safeNextPath } from '@/lib/session';

export default function LoginPage() {
  const router = useRouter();
  const BACKEND = API_BASE;

  const [tab, setTab] = useState('login'); // 'login' | 'register'

  // --------- Login state ----------
  const [lemail, setLEmail] = useState('');
  const [lpass, setLPass] = useState('');
  const [lloading, setLLoading] = useState(false);
  const [lmsg, setLMsg] = useState(null);
  const [lerr, setLErr] = useState(null);

  // --------- Register state -------
  const [remail, setREmail] = useState('');
  const [rname, setRName] = useState('');
  const [rloading, setRLoading] = useState(false);
  const [rmsg, setRMsg] = useState(null);
  const [rerr, setRErr] = useState(null);

  // ?expired=1 (sesión caducada) y ?next=/ruta (volver allí tras entrar)
  const [expired, setExpired] = useState(false);
  const [nextPath, setNextPath] = useState('');

  // Con una sesión de club válida, fuera de /login. Con una caducada o de
  // otro tipo, se borra aquí (si no, /login y el área privada se mandarían
  // el uno al otro sin fin).
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const next = safeNextPath(qs.get('next') || '');
    setExpired(qs.get('expired') === '1');
    setNextPath(next);

    if (clubSessionState() === 'ok') {
      router.replace(next || '/dashboard');
    } else if (readToken()) {
      clearClubSession();
    }
  }, [router]);

  async function handleLogin(e) {
    e.preventDefault();
    setLMsg(null); setLErr(null); setLLoading(true);
    try {
      const res = await fetch(`${BACKEND}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: lemail.trim().toLowerCase(), password: lpass }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.token || !data?.user) {
        throw new Error(data?.message || 'Credenciales inválidas');
      }

      // guardar sesión (antes se borran todas las claves: algunas páginas leen
      // 'token' antes que 'nv_token' y un token viejo ganaría al nuevo)
      clearClubSession();
      setSession(data.token, data.user);

      // volver a la página de next (solo rutas internas) o al dashboard
      router.replace(nextPath || '/dashboard');
    } catch (err) {
      setLErr(err?.message || 'No se pudo iniciar sesión');
    } finally {
      setLLoading(false);
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    setRMsg(null); setRErr(null); setRLoading(true);
    try {
      const res = await fetch(`${BACKEND}/api/registration/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: remail.trim().toLowerCase(),
          name: rname.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        throw new Error(data?.message || 'No se pudo iniciar el registro');
      }
      setRMsg('¡Hemos enviado un correo de verificación! Revisa tu bandeja.');
    } catch (err) {
      setRErr(err?.message || 'No se pudo iniciar el registro');
    } finally {
      setRLoading(false);
    }
  }

  return (
    <AuthCard label="Acceso al portal de clubs">
      {expired && tab === 'login' && !lerr && (
        <p role="status" aria-live="polite" className="nv-notice nv-notice-info nv-auth-expired">
          <strong>Tu sesión ha caducado.</strong> Por seguridad, vuelve a entrar{nextPath ? ' y seguirás donde lo dejaste' : ''}.
        </p>
      )}

      <h1 className="nv-auth-title">{tab === 'login' ? 'Entra en tu club' : 'Crea la cuenta de tu club'}</h1>

      <div className="nv-auth-tabs" role="tablist" aria-label="Acceso">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'login'}
          onClick={() => setTab('login')}
          className={`nv-auth-tab${tab === 'login' ? ' is-active' : ''}`}
        >
          Iniciar sesión
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'register'}
          onClick={() => setTab('register')}
          className={`nv-auth-tab${tab === 'register' ? ' is-active' : ''}`}
        >
          Crear cuenta
        </button>
      </div>

      {tab === 'login' && (
        <form onSubmit={handleLogin} className="nv-auth-form">
          <Input label="Email" type="email" value={lemail} onChange={(e) => setLEmail(e.target.value)} placeholder="tu@email.com" autoComplete="email" required />
          <div className="nv-auth-password">
            <Input label="Contraseña" type="password" value={lpass} onChange={(e) => setLPass(e.target.value)} placeholder="••••••••" autoComplete="current-password" required />
            <a href="/login/reset" className="nv-link-accent nv-small">¿Olvidaste tu contraseña?</a>
          </div>
          {lerr && <p role="alert" aria-live="assertive" className="nv-notice nv-notice-error" style={{ margin: 0 }}>{lerr}</p>}
          {lmsg && <p role="status" aria-live="polite" className="nv-notice nv-notice-success" style={{ margin: 0 }}>{lmsg}</p>}
          <Button type="submit" block loading={lloading}>{lloading ? 'Entrando…' : 'Entrar'}</Button>
          <p className="nv-small nv-muted nv-auth-foot">
            ¿No tienes cuenta?{' '}
            <a href="#" onClick={(e) => { e.preventDefault(); setTab('register'); }} className="nv-link-accent">Crea una</a>
          </p>
        </form>
      )}

      {tab === 'register' && (
        <form onSubmit={handleRegister} className="nv-auth-form">
          <Input label="Nombre del club" type="text" value={rname} onChange={(e) => setRName(e.target.value)} placeholder="Tu nombre o el del club" required />
          <Input label="Email" type="email" value={remail} onChange={(e) => setREmail(e.target.value)} placeholder="tu@email.com" autoComplete="email" required />
          {rerr && <p role="alert" aria-live="assertive" className="nv-notice nv-notice-error" style={{ margin: 0 }}>{rerr}</p>}
          {rmsg && <p role="status" aria-live="polite" className="nv-notice nv-notice-success" style={{ margin: 0 }}>{rmsg}</p>}
          <Button type="submit" block loading={rloading}>{rloading ? 'Enviando…' : 'Crear cuenta'}</Button>
          <p className="nv-small nv-muted nv-auth-foot">
            Te enviaremos un correo para verificar la cuenta. Después podrás iniciar sesión.
          </p>
          <p className="nv-small nv-muted nv-auth-foot">
            ¿Ya tienes cuenta?{' '}
            <a href="#" onClick={(e) => { e.preventDefault(); setTab('login'); }} className="nv-link-accent">Inicia sesión</a>
          </p>
        </form>
      )}
    </AuthCard>
  );
}
