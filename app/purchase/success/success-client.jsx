'use client';

// Comprueba la compra con la misma llamada de siempre
// (/api/orders/by-session/:sid). Al comprador no se le enseña el sid ni
// errores técnicos: si aún no aparece, un mensaje tranquilo.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import PurchaseResult from '@/components/PurchaseResult';
import { API_BASE } from '@/lib/apiBase';

const API = API_BASE;

export default function SuccessClient() {
  const sp = useSearchParams();
  const sid = sp.get('sid') || '';
  const [state, setState] = useState('loading'); // loading | ok | pending

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!sid) { setState('pending'); return; }
      try {
        const res = await fetch(`${API}/api/orders/by-session/${encodeURIComponent(sid)}`, { credentials: 'include' });
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        setState(res.ok && data?.order ? 'ok' : 'pending');
      } catch {
        if (!cancelled) setState('pending');
      }
    })();
    return () => { cancelled = true; };
  }, [sid]);

  if (state === 'loading') {
    return <PurchaseResult tone="wait" title="Confirmando tu pago…" showOpenApp={false} />;
  }

  if (state === 'ok') {
    return (
      <PurchaseResult tone="ok" title="¡Pago completado!">
        <p>Tus entradas ya están en la app NightVibe.</p>
      </PurchaseResult>
    );
  }

  return (
    <PurchaseResult tone="wait" title="Estamos confirmando tu pago">
      <p>
        Puede tardar unos minutos. Si se ha completado, tus entradas aparecerán en la app NightVibe.
      </p>
    </PurchaseResult>
  );
}
