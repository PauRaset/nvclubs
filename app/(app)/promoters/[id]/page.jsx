'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import RequireClub from '@/components/RequireClub';
import PromoterForm, { DEACTIVATE_CONFIRM, REACTIVATE_CONFIRM } from '@/components/PromoterForm';
import PromoterLinkActions from '@/components/PromoterLinkActions';
import { toast, confirmDialog } from '@/components/Toast';
import { getPromoter, setPromoterActive } from '@/lib/promotersApi';
import { describePayout } from '@/lib/promoterUtils';

export default function EditPromoterPage() {
  const { id } = useParams();
  const [promoter, setPromoter] = useState(null);
  const [state, setState] = useState('loading'); // loading | ok | missing | error
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Cambia al activar/desactivar desde la cabecera para que el formulario
  // se vuelva a montar con el estado nuevo.
  const [formKey, setFormKey] = useState(0);

  const load = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      const p = await getPromoter(id);
      setPromoter(p);
      setState(p ? 'ok' : 'missing');
    } catch (err) {
      setError(err?.message || 'No se ha podido cargar el promotor.');
      setState('error');
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleActive() {
    if (!promoter) return;
    const next = promoter.active === false;
    const ok = await confirmDialog(next ? REACTIVATE_CONFIRM(promoter.name) : DEACTIVATE_CONFIRM(promoter.name));
    if (!ok) return;
    setBusy(true);
    try {
      const saved = await setPromoterActive(promoter._id || promoter.id, next);
      setPromoter(saved);
      setFormKey((k) => k + 1);
      toast.success(next ? `${saved.name} está activo de nuevo.` : `${saved.name} desactivado. Su código ya no funciona.`);
    } catch (err) {
      toast.error(err?.message || 'No se ha podido cambiar el estado.');
    } finally {
      setBusy(false);
    }
  }

  const active = promoter?.active !== false;

  return (
    <RequireClub>
      <main className="nv-shell" style={{ padding: '8px 0 24px', maxWidth: 1040 }}>
        {state === 'loading' && (
          <section className="nv-card" style={{ display: 'grid', gap: 12 }}>
            <div className="nv-skeleton nv-skeleton-line lg" style={{ width: '40%' }} />
            <div className="nv-skeleton" style={{ height: 120, borderRadius: 14 }} />
            <div className="nv-skeleton" style={{ height: 220, borderRadius: 14 }} />
          </section>
        )}

        {(state === 'missing' || state === 'error') && (
          <section className="nv-card nv-empty">
            <div className="nv-empty-icon is-error" aria-hidden="true">!</div>
            <div className="nv-empty-title">
              {state === 'missing' ? 'No se encuentra este promotor' : 'No se ha podido cargar el promotor'}
            </div>
            <p className="nv-empty-text" role="alert">
              {state === 'missing' ? 'Puede que no sea de tu club o que el enlace esté mal.' : error}
            </p>
            <div className="nv-row" style={{ justifyContent: 'center' }}>
              {state === 'error' && <button type="button" className="nv-btn nv-btn-ghost" onClick={load}>Reintentar</button>}
              <Link href="/promoters" className="nv-btn nv-btn-ghost">Volver a promotores</Link>
            </div>
          </section>
        )}

        {state === 'ok' && promoter && (
          <>
            <section className="nv-hero" style={{ display: 'grid', gap: 18 }}>
              <div className="nv-hero-split">
                <div style={{ minWidth: 0 }}>
                  <div className="nv-row" style={{ gap: 8 }}>
                    <span className="nv-badge">Editar promotor</span>
                    <span className={`nv-badge ${active ? 'nv-badge-success' : 'nv-badge-neutral'}`}>{active ? 'Activo' : 'Inactivo'}</span>
                  </div>
                  <h1 className="nv-h1" style={{ marginTop: 14, overflowWrap: 'anywhere' }}>{promoter.name}</h1>
                  <p className="nv-lead" style={{ marginTop: 10 }}>
                    Código <span className="nv-mono" style={{ fontWeight: 800, color: 'var(--nv-text)' }}>{promoter.code}</span>
                    {' · '}
                    {describePayout(promoter.payoutType, promoter.payoutAmount)}
                  </p>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={toggleActive}
                    disabled={busy}
                    className={`nv-btn ${active ? 'nv-btn-danger' : 'nv-btn-secondary'}`}
                  >
                    {busy ? 'Guardando…' : active ? 'Desactivar' : 'Reactivar'}
                  </button>
                </div>
              </div>

              <div className="nv-card-soft" style={{ display: 'grid', gap: 8 }}>
                <div className="nv-label" style={{ margin: 0 }}>Enlace para su gente</div>
                {active ? (
                  <PromoterLinkActions promoter={promoter} />
                ) : (
                  <span className="nv-small nv-muted">Inactivo: su código y su enlace no funcionan. Reactívalo para compartirlo.</span>
                )}
              </div>
            </section>

            <PromoterForm
              key={formKey}
              mode="edit"
              initial={promoter}
              onSaved={(saved) => setPromoter(saved)}
            />
          </>
        )}
      </main>
    </RequireClub>
  );
}
