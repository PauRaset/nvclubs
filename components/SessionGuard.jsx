'use client';

// Protección del área privada (montado en app/(app)/layout.jsx y
// app/profile/layout.jsx):
//   - RequireClub: sin sesión de club válida, al login.
//   - Interceptor de fetch: cualquier petición con sesión no válida, al login.
//   - Caducidad del JWT: al llegar su exp, o al volver a la pestaña con el
//     token ya caducado, al login sin esperar a que falle una petición.
// Las rutas públicas que comparten layout (/purchase/*, páginas de Stripe para
// el comprador) pasan sin nada de esto.
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import RequireClub from '@/components/RequireClub';
import { installSessionInterceptor } from '@/lib/sessionInterceptor';
import { isPublicPath, jwtExpiresAt, readToken, redirectToLogin, clubSessionState } from '@/lib/session';

// setTimeout no admite más de ~24,8 días.
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

export default function SessionGuard({ children }) {
  const pathname = usePathname();
  const isPublic = isPublicPath(pathname);

  useEffect(() => {
    if (isPublic) return undefined;
    return installSessionInterceptor();
  }, [isPublic]);

  useEffect(() => {
    if (isPublic) return undefined;

    const check = () => {
      if (clubSessionState() === 'expired') redirectToLogin({ expired: true });
    };

    // Aviso exacto cuando caduca el JWT con la pestaña abierta.
    let timer = null;
    const exp = jwtExpiresAt(readToken());
    if (exp !== null) {
      const ms = exp - Date.now();
      if (ms > 0 && ms < MAX_TIMEOUT_MS) timer = setTimeout(check, ms + 1000);
    }

    // Los temporizadores se congelan con la pestaña en segundo plano o el
    // equipo suspendido: se vuelve a mirar al volver.
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
    };
  }, [isPublic, pathname]);

  if (isPublic) return children;
  return <RequireClub>{children}</RequireClub>;
}
