'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import RequireClub from '@/components/RequireClub';
import PromoterLinkActions from '@/components/PromoterLinkActions';
import { DEACTIVATE_CONFIRM, REACTIVATE_CONFIRM } from '@/components/PromoterForm';
import { toast, confirmDialog } from '@/components/Toast';
import { listPromoters, setPromoterActive } from '@/lib/promotersApi';
import { describePayout } from '@/lib/promoterUtils';

const FILTERS = [
  { key: 'all', label: 'Todos' },
  { key: 'active', label: 'Activos' },
  { key: 'inactive', label: 'Inactivos' },
];

const idOf = (p) => String(p?._id || p?.id || '');

export default function PromotersPage() {
  const [promoters, setPromoters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setPromoters(await listPromoters());
    } catch (err) {
      setError(err?.message || 'No se han podido cargar los promotores.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const active = promoters.filter((p) => p.active !== false).length;
    return { all: promoters.length, active, inactive: promoters.length - active };
  }, [promoters]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return promoters.filter((p) => {
      const isActive = p.active !== false;
      if (filter === 'active' && !isActive) return false;
      if (filter === 'inactive' && isActive) return false;
      if (!term) return true;
      return String(p.name || '').toLowerCase().includes(term) || String(p.code || '').toLowerCase().includes(term);
    });
  }, [promoters, query, filter]);

  async function toggleActive(p) {
    const next = p.active === false;
    const ok = await confirmDialog(next ? REACTIVATE_CONFIRM(p.name) : DEACTIVATE_CONFIRM(p.name));
    if (!ok) return;
    setBusyId(idOf(p));
    try {
      const saved = await setPromoterActive(idOf(p), next);
      setPromoters((list) => list.map((x) => (idOf(x) === idOf(p) ? { ...x, ...saved } : x)));
      toast.success(next ? `${p.name} está activo de nuevo.` : `${p.name} desactivado. Su código ya no funciona.`);
    } catch (err) {
      toast.error(err?.message || 'No se ha podido cambiar el estado.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <RequireClub>
      <main className="nv-shell" style={{ padding: '8px 0 24px' }}>
        <section className="nv-hero nv-hero-split">
          <div>
            <div className="nv-badge">Listas de promotores</div>
            <h1 className="nv-h1" style={{ marginTop: 14 }}>Promotores</h1>
            <p className="nv-lead" style={{ marginTop: 12, maxWidth: 720 }}>
              Cada promotor tiene un código y un enlace para que su gente se apunte a las listas de tus eventos.
              Aquí los das de alta y decides cómo se les paga.
            </p>
          </div>
          <div>
            <Link href="/promoters/new" className="nv-btn nv-btn-primary">+ Nuevo promotor</Link>
          </div>
        </section>

        <section className="nv-card" style={{ display: 'grid', gap: 14, padding: 18 }}>
          <div className="nv-row" style={{ justifyContent: 'space-between' }}>
            <div className="nv-field" style={{ flex: '1 1 260px', maxWidth: 420 }}>
              <label className="nv-label" htmlFor="promoters-search">Buscar</label>
              <input
                id="promoters-search"
                className="nv-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Nombre o código"
                autoComplete="off"
              />
            </div>
            <div role="group" aria-label="Filtrar por estado" className="nv-row" style={{ gap: 8, alignSelf: 'flex-end' }}>
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={filter === f.key}
                  onClick={() => setFilter(f.key)}
                  className={`nv-btn ${filter === f.key ? 'nv-btn-secondary' : 'nv-btn-ghost'}`}
                  style={{ minHeight: 40, padding: '0 14px' }}
                >
                  {f.label} <span className="nv-muted" style={{ fontWeight: 700 }}>{counts[f.key]}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {loading ? (
          <section className="nv-card" style={{ display: 'grid', gap: 12 }}>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="nv-skeleton" style={{ height: 96, borderRadius: 14 }} />
            ))}
          </section>
        ) : error ? (
          <section className="nv-card nv-empty">
            <div className="nv-empty-icon is-error" aria-hidden="true">!</div>
            <div className="nv-empty-title">No se han podido cargar los promotores</div>
            <p className="nv-empty-text" role="alert">{error}</p>
            <button type="button" className="nv-btn nv-btn-ghost" onClick={load}>Reintentar</button>
          </section>
        ) : promoters.length === 0 ? (
          <section className="nv-card nv-empty">
            <div className="nv-empty-icon" aria-hidden="true">+</div>
            <div className="nv-empty-title">Aún no tienes promotores</div>
            <p className="nv-empty-text">
              Crea el primero: tendrá un código y un enlace para que su gente se apunte a las listas de tus eventos.
            </p>
            <Link href="/promoters/new" className="nv-btn nv-btn-primary">+ Nuevo promotor</Link>
          </section>
        ) : visible.length === 0 ? (
          <section className="nv-card nv-empty">
            <div className="nv-empty-title">Ningún promotor coincide</div>
            <p className="nv-empty-text">Cambia la búsqueda o el filtro.</p>
          </section>
        ) : (
          <ul className="nv-list">
            {visible.map((p) => {
              const active = p.active !== false;
              const busy = busyId === idOf(p);
              return (
                <li
                  key={idOf(p)}
                  className="nv-item"
                  style={{
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
                    gap: 14,
                    alignItems: 'center',
                    opacity: active ? 1 : 0.75,
                  }}
                >
                  <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
                    <div className="nv-row" style={{ gap: 8 }}>
                      <span className="nv-h4 nv-truncate" style={{ maxWidth: '100%' }}>{p.name}</span>
                      <span className={`nv-badge ${active ? 'nv-badge-success' : 'nv-badge-neutral'}`}>
                        {active ? 'Activo' : 'Inactivo'}
                      </span>
                    </div>
                    <div className="nv-row" style={{ gap: 10 }}>
                      <span className="nv-badge nv-badge-indigo nv-mono">{p.code}</span>
                      <span className="nv-small" style={{ color: 'var(--nv-text-soft)' }}>{describePayout(p.payoutType, p.payoutAmount)}</span>
                    </div>
                    {p.phone && <span className="nv-small nv-muted">{p.phone}</span>}
                  </div>

                  <div style={{ minWidth: 0 }}>
                    {active ? (
                      <PromoterLinkActions promoter={p} />
                    ) : (
                      <span className="nv-small nv-muted">Inactivo: su código y su enlace no funcionan.</span>
                    )}
                  </div>

                  <div className="nv-row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                    <Link href={`/promoters/${idOf(p)}`} className="nv-btn nv-btn-ghost" style={{ minHeight: 40, padding: '0 14px' }}>
                      Editar
                    </Link>
                    <button
                      type="button"
                      onClick={() => toggleActive(p)}
                      disabled={busy}
                      className={`nv-btn ${active ? 'nv-btn-danger' : 'nv-btn-secondary'}`}
                      style={{ minHeight: 40, padding: '0 14px' }}
                    >
                      {busy ? 'Guardando…' : active ? 'Desactivar' : 'Reactivar'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </RequireClub>
  );
}
