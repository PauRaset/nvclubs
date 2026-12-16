'use client';
import { useState, useEffect } from 'react';
import { getStripeStatus, getStripeLoginLink, startOnboarding, stripeAccountState } from '@/lib/clubsApi';
import { Badge, Button, Card, Skeleton } from '@/components/ui';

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
    ready: { tone: 'success', label: 'Cuenta conectada' },
    incomplete: { tone: 'warning', label: 'Alta incompleta' },
    none: { tone: 'warning', label: 'Cuenta no conectada' },
  }[accountState];

  return (
    <Card title="Cobros" subtitle="Stripe cobra las entradas y te paga lo vendido en tu cuenta bancaria." actions={status ? <Badge tone={BADGE.tone}>{BADGE.label}</Badge> : null}>
      {!status && loading && <Skeleton lines={2} />}
      {error && (
        <div className="nv-notice nv-notice-error nv-small" role="alert" style={{ marginBottom: 12 }}>
          {error} {!status && <button type="button" className="nv-link-btn" onClick={load}>Reintentar</button>}
        </div>
      )}

      {status && (
        <div className="nv-stripe">
          {accountState === 'incomplete' && (
            <p className="nv-muted" style={{ margin: 0 }}>
              Stripe todavía no te deja {!status.charges_enabled && !status.payouts_enabled
                ? 'cobrar ni recibir pagos'
                : !status.charges_enabled ? 'cobrar' : 'recibir pagos'}. Termina el alta para poder vender entradas.
            </p>
          )}

          {accountState === 'none' && (
            <>
              <p className="nv-muted" style={{ margin: 0 }}>Conecta una cuenta de Stripe para poder vender entradas.</p>
              {status.requirements?.currently_due?.length ? (
                <ul className="nv-small nv-muted" style={{ margin: 0, paddingLeft: 18 }}>
                  {status.requirements.currently_due.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              ) : null}
            </>
          )}

          {accountState === 'ready' && (
            <p className="nv-muted" style={{ margin: 0 }}>Puedes cobrar entradas y recibir los pagos.</p>
          )}

          <div className="nv-form-actions" style={{ justifyContent: 'flex-start' }}>
            {accountState === 'incomplete' && <Button onClick={handleOnboard} disabled={loading}>Completar en Stripe</Button>}
            {accountState === 'none' && <Button onClick={handleOnboard} disabled={loading}>Conectar con Stripe</Button>}
            {accountState !== 'none' && (
              <Button variant={accountState === 'ready' ? 'primary' : 'secondary'} onClick={handleOpenDashboard} disabled={loading}>
                Abrir panel de Stripe
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
