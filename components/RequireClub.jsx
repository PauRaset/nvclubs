'use client';
import { useEffect, useState } from 'react';
import { clubSessionState, clearClubSession, redirectToLogin } from '@/lib/session';

// Solo deja ver la página con una sesión de club válida. Sin sesión, con el
// token caducado (JWT con exp pasado) o con un usuario que no es club, borra la
// sesión y va al login (y vuelve a esta página después de entrar).
export default function RequireClub({ children }) {
  const [ok, setOk] = useState(false);

  useEffect(() => {
    const state = clubSessionState();
    if (state === 'ok') {
      setOk(true);
      return;
    }
    if (state === 'not_club') clearClubSession();
    redirectToLogin({ expired: state === 'expired' });
  }, []);

  if (!ok) return null;
  return children;
}
