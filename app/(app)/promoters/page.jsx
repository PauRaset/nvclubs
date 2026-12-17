'use client';

// Promotores del club: nombre, código y estado. «+ Nuevo promotor» abre un
// diálogo (nombre → crear) y lleva a su ficha.
// Los apuntados por promotor no salen en esta lista: el backend solo los da
// por evento (/promoters/stats?eventId=…), y pedirlos evento a evento sería N+1.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import RequireClub from '@/components/RequireClub';
import NewPromoterDialog from '@/components/promoters/NewPromoterDialog';
import { DEACTIVATE_CONFIRM, REACTIVATE_CONFIRM } from '@/components/PromoterForm';
import { toast, confirmDialog } from '@/components/Toast';
import { Badge, Button, Card, EmptyState, ErrorState, Input, Menu, PageHeader, Segmented, Skeleton } from '@/components/ui';
import { listPromoters, setPromoterActive } from '@/lib/promotersApi';
import { rememberPromoter, rememberPromoters } from '@/lib/promoterCache';
import { copyText, describePayout } from '@/lib/promoterUtils';

const idOf = (p) => String(p?._id || p?.id || '');

export default function PromotersPage() {
  const router = useRouter();
  const [promoters, setPromoters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [busyId, setBusyId] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await listPromoters();
      setPromoters(list);
      rememberPromoters(list);
    } catch (err) {
      setError(err?.message || 'No se han podido cargar los promotores.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    // /promoters/new (enlaces antiguos) abre el diálogo de alta.
    if (new URLSearchParams(window.location.search).get('nuevo') === '1') setCreating(true);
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
      const merged = { ...p, ...saved };
      setPromoters((list) => list.map((x) => (idOf(x) === idOf(p) ? merged : x)));
      rememberPromoter(merged);
      toast.success(next ? `${p.name} está activo de nuevo.` : `${p.name} desactivado. Su código ya no funciona.`);
    } catch (err) {
      toast.error(err?.message || 'No se ha podido cambiar el estado.');
    } finally {
      setBusyId('');
    }
  }

  async function copyLink(p) {
    if (!p.publicUrl) return;
    if (await copyText(p.publicUrl)) toast.success(`Enlace de ${p.name} copiado.`);
    else toast.error('No se ha podido copiar el enlace. Cópialo a mano.');
  }

  function onCreated(saved) {
    setCreating(false);
    rememberPromoter(saved);
    toast.success(`Promotor creado con el código ${saved?.code || ''}.`);
    router.push(`/promoters/${idOf(saved)}`);
  }

  const newButton = <Button onClick={() => setCreating(true)}>+ Nuevo promotor</Button>;

  return (
    <RequireClub>
      <div className="nv-stack">
        <PageHeader
          title="Promotores"
          subtitle="Cada promotor tiene un código y un enlace para que su gente se apunte a las listas de tus eventos."
          actions={newButton}
        />

        {!loading && !error && promoters.length > 0 && (
          <div className="nv-filters">
            <div className="nv-filters-search">
              <Input label="Buscar" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nombre o código" autoComplete="off" />
            </div>
            <Segmented
              name="promoter-filter"
              label="Filtrar por estado"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: `Todos · ${counts.all}` },
                { value: 'active', label: `Activos · ${counts.active}` },
                { value: 'inactive', label: `Inactivos · ${counts.inactive}` },
              ]}
            />
          </div>
        )}

        {loading ? (
          <Card padding="none" aria-busy="true">
            <ul className="nv-levels">
              {Array.from({ length: 3 }).map((_, i) => (
                <li key={i} className="nv-level nv-promoter-row">
                  <div className="nv-level-main"><Skeleton width="35%" height={16} /><Skeleton width="55%" height={12} style={{ marginTop: 8 }} /></div>
                </li>
              ))}
            </ul>
          </Card>
        ) : error ? (
          <Card><ErrorState title="No se han podido cargar los promotores" message={error} onRetry={load} /></Card>
        ) : promoters.length === 0 ? (
          <Card>
            <EmptyState
              title="Aún no tienes promotores"
              description="Crea el primero: tendrá un código y un enlace para que su gente se apunte a las listas de tus eventos."
              action={newButton}
            />
          </Card>
        ) : visible.length === 0 ? (
          <Card><EmptyState title="Ningún promotor coincide" description="Cambia la búsqueda o el filtro." /></Card>
        ) : (
          <Card padding="none">
            <ul className="nv-levels">
              {visible.map((p) => {
                const active = p.active !== false;
                const busy = busyId === idOf(p);
                return (
                  <li key={idOf(p)} className="nv-level nv-promoter-row" aria-busy={busy || undefined}>
                    <div className="nv-level-main">
                      <div className="nv-level-title">
                        <Link href={`/promoters/${idOf(p)}`} className="nv-level-link" onClick={() => rememberPromoter(p)}>{p.name}</Link>
                        <Badge tone={active ? 'success' : 'neutral'}>{active ? 'Activo' : 'Inactivo'}</Badge>
                      </div>
                      <div className="nv-level-meta">
                        <span className="nv-code-chip">{p.code}</span>
                        <span>{describePayout(p.payoutType, p.payoutAmount)}</span>
                      </div>
                    </div>
                    <div className="nv-level-menu">
                      {busy && <span className="nv-btn-spinner" aria-label="Guardando" />}
                      <Menu
                        label={`Más acciones de ${p.name}`}
                        items={[
                          { label: 'Ver ficha', onSelect: () => { rememberPromoter(p); router.push(`/promoters/${idOf(p)}`); } },
                          { label: 'Copiar enlace', onSelect: () => copyLink(p), disabled: !active || !p.publicUrl, reason: !active ? 'Inactivo: su enlace no funciona' : undefined },
                          { label: active ? 'Desactivar' : 'Reactivar', danger: active, onSelect: () => toggleActive(p), disabled: busy },
                        ]}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </div>

      <NewPromoterDialog open={creating} onClose={() => setCreating(false)} onCreated={onCreated} />
    </RequireClub>
  );
}
