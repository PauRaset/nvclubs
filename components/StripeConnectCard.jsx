'use client';
import { useState, useEffect } from 'react';
import { getStripeStatus, getStripeLoginLink, startOnboarding, stripeAccountState } from '@/lib/clubsApi';

export default function StripeConnectCard({ clubId }) {
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');

  async function load() {
    try {
      setLoading(true);
      setError('');
      const s = await getStripeStatus(clubId);
      setStatus(s);
    } catch (e) {
      setError(e.message || 'Error cargando estado');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { if (clubId) load(); }, [clubId]);

  async function handleOnboard() {
    try {
      setLoading(true);
      const { url } = await startOnboarding(clubId);
      window.location.href = url;
    } catch (e) {
      setError(e.message || 'No se pudo iniciar onboarding');
      setLoading(false);
    }
  }

  // Panel de Stripe (antes estaba en Inicio). Igual que allí: si no hay enlace al
  // panel, se abre el alta.
  async function handleOpenDashboard() {
    try {
      setLoading(true);
      setError('');
      let url = '';
      try {
        url = (await getStripeLoginLink(clubId))?.url || '';
      } catch {}
      if (!url) url = (await startOnboarding(clubId))?.url || '';
      if (!url) throw new Error('No se pudo abrir el panel de Stripe.');
      window.location.href = url;
    } catch (e) {
      setError(e.message || 'No se pudo abrir el panel de Stripe.');
      setLoading(false);
    }
  }

  // 'none' | 'incomplete' | 'ready': «Cuenta conectada» solo si Stripe ya deja cobrar y pagar.
  const accountState = stripeAccountState(status);
  const BADGE = {
    ready: { className: 'nv-badge-success', label: 'Cuenta conectada' },
    incomplete: { className: 'nv-badge-warn', label: 'Alta incompleta' },
    none: { className: 'nv-badge-warn', label: 'Cuenta no conectada' },
  }[accountState];

  return (
    <div className="nv-card-soft" style={{ display: 'grid', gap: 10 }}>
      {loading && <p className="nv-small nv-muted">Cargando…</p>}
      {error && <p className="nv-notice nv-notice-error nv-small">{error}</p>}

      {status && (
        <>
          <span className={`nv-badge ${BADGE.className}`}>{BADGE.label}</span>

          {accountState === 'incomplete' && (
            <>
              <p className="nv-small nv-muted" style={{ margin: 0 }}>
                Stripe todavía no te deja {!status.charges_enabled && !status.payouts_enabled
                  ? 'cobrar ni recibir pagos'
                  : !status.charges_enabled ? 'cobrar' : 'recibir pagos'}. Termina el alta para poder vender entradas.
              </p>
              <button onClick={handleOnboard} className="nv-btn nv-btn-primary" disabled={loading}>
                Completar en Stripe
              </button>
            </>
          )}

          {accountState === 'none' && (
            <>
              {status.requirements?.currently_due?.length ? (
                <ul className="nv-small nv-muted" style={{ margin: '4px 0', paddingLeft: 18 }}>
                  {status.requirements.currently_due.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              ) : null}
              <button onClick={handleOnboard} className="nv-btn nv-btn-primary" disabled={loading}>
                Conectar con Stripe
              </button>
            </>
          )}

          {accountState === 'ready' && (
            <>
              <p className="nv-small nv-muted">
                Payouts: habilitados ✅
              </p>
              <button onClick={handleOpenDashboard} className="nv-btn nv-btn-secondary" disabled={loading}>
                Abrir panel de Stripe
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
