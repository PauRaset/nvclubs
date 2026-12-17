'use client';

// Canjes de premios de promociones: GET /api/promotions/clubs/:clubId/redemptions
// -> { redemptions: [{ userId, levelNumber, levelTitle, redeemedAt, rewardGiven, rewardTitle }] }
// rewardGiven: 'standard' (premio normal) | 'minor' (premio para menores) | 'none' (menor sin premio).
// Sin datos personales: del usuario solo se muestra un identificador corto.
import { useEffect, useMemo, useState } from 'react';
import RequireClub from '@/components/RequireClub';
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Select, Skeleton, Table } from '@/components/ui';
import { getUser } from '@/lib/apiClient';
import { describePromotionsError } from '@/lib/promotionsCatalog';
import { readToken } from '@/lib/session';
import { API_BASE } from '@/lib/apiBase';

const LIMIT = 200;

const REWARD_GIVEN = {
  standard: { label: 'Premio normal', tone: 'success' },
  minor: { label: 'Premio para menores', tone: 'info' },
  none: { label: 'Sin premio (menor)', tone: 'warning' },
};

const FILTERS = [
  { value: 'all', label: 'Todos' },
  { value: 'standard', label: 'Premio normal' },
  { value: 'minor', label: 'Premio para menores' },
  { value: 'none', label: 'Sin premio (menor)' },
];

const dateFmt = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatDate(v) {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? dateFmt.format(d) : '—';
}

// Identificador corto y no reversible a simple vista: últimos 6 caracteres del id.
function shortUserId(id) {
  const s = String(id || '');
  return s ? `#${s.slice(-6).toUpperCase()}` : '—';
}

function rewardGivenOf(r) {
  return REWARD_GIVEN[r?.rewardGiven] ? r.rewardGiven : 'standard';
}

function extractClubId() {
  const user = getUser?.() || null;
  return user?._id || user?.id || user?.clubId || user?.club?._id || user?.club?.id || '';
}

async function fetchRedemptions(clubId) {
  const token = readToken();
  const res = await fetch(`${API_BASE}/api/promotions/clubs/${clubId}/redemptions?limit=${LIMIT}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: 'include',
    cache: 'no-store',
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error((data && (data.error || data.message)) || `Error (HTTP ${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return Array.isArray(data?.redemptions) ? data.redemptions : [];
}

export default function PromotionRedemptionsPage() {
  const [state, setState] = useState({ status: 'loading', items: [], error: '' });
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');

  async function load() {
    const clubId = extractClubId();
    if (!clubId) {
      setState({ status: 'error', items: [], error: 'No se ha podido identificar tu local. Vuelve a iniciar sesión.' });
      return;
    }
    setState((prev) => ({ ...prev, status: 'loading', error: '' }));
    try {
      const items = await fetchRedemptions(clubId);
      setState({ status: 'ok', items, error: '' });
    } catch (e) {
      setState({
        status: 'error',
        items: [],
        error: describePromotionsError(e, 'No se han podido cargar los canjes. Inténtalo de nuevo.'),
      });
    }
  }

  useEffect(() => {
    load();
  }, []);

  const counts = useMemo(() => {
    const c = { all: state.items.length, standard: 0, minor: 0, none: 0 };
    for (const r of state.items) c[rewardGivenOf(r)] += 1;
    return c;
  }, [state.items]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return state.items.filter((r) => {
      if (filter !== 'all' && rewardGivenOf(r) !== filter) return false;
      if (!term) return true;
      return [`nivel ${r.levelNumber}`, r.levelTitle, r.rewardTitle, shortUserId(r.userId)]
        .some((v) => String(v || '').toLowerCase().includes(term));
    });
  }, [state.items, filter, query]);

  const columns = [
    { key: 'date', label: 'Fecha', render: (r) => <span style={{ whiteSpace: 'nowrap' }}>{formatDate(r.redeemedAt)}</span> },
    { key: 'level', label: 'Nivel', align: 'wrap', render: (r) => <>Nivel {r.levelNumber}{r.levelTitle ? <span className="nv-muted"> · {r.levelTitle}</span> : null}</> },
    { key: 'reward', label: 'Premio dado', align: 'wrap', render: (r) => (rewardGivenOf(r) === 'none' ? <span className="nv-muted">—</span> : r.rewardTitle || '—') },
    { key: 'kind', label: 'Tipo', render: (r) => <Badge tone={REWARD_GIVEN[rewardGivenOf(r)].tone}>{REWARD_GIVEN[rewardGivenOf(r)].label}</Badge> },
    { key: 'user', label: 'Cliente', render: (r) => <span className="nv-mono" title="Identificador corto del cliente">{shortUserId(r.userId)}</span> },
  ];
  const keyOf = (r, i) => `${r.userId || 'u'}-${r.levelNumber}-${r.redeemedAt || i}`;

  return (
    <RequireClub>
      <div className="nv-stack">
        <PageHeader
          back={{ href: '/promotions', label: 'Promociones' }}
          title="Canjes"
          subtitle="Premios que han conseguido los clientes al completar un nivel. Los menores reciben el premio para menores, o el normal si es apto."
          actions={<Button variant="secondary" onClick={load} loading={state.status === 'loading' && state.items.length > 0}>Actualizar</Button>}
        />

        {state.status === 'error' ? (
          <Card><ErrorState title="No se han podido cargar los canjes" message={state.error} onRetry={load} /></Card>
        ) : state.status === 'loading' && state.items.length === 0 ? (
          <Card aria-busy="true"><Skeleton lines={6} height={36} /></Card>
        ) : state.items.length === 0 ? (
          <Card>
            <EmptyState title="Todavía no hay canjes" description="Aparecerán aquí cuando un cliente complete un nivel y canjee su premio." />
          </Card>
        ) : (
          <>
            <div className="nv-filters">
              <div className="nv-filters-search">
                <Input
                  label="Buscar"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Nivel, premio o cliente (#…)"
                  autoComplete="off"
                />
              </div>
              <div className="nv-filters-select">
                <Select label="Premio dado" value={filter} onChange={(e) => setFilter(e.target.value)}>
                  {FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label} ({counts[f.value]})</option>)}
                </Select>
              </div>
            </div>

            <Card padding="none" className="nv-only-desktop">
              <Table columns={columns} rows={visible} rowKey={keyOf} empty="Ningún canje coincide con la búsqueda o el filtro." caption="Canjes" />
            </Card>

            <div className="nv-only-mobile">
              {visible.length === 0 ? (
                <Card><p className="nv-muted" style={{ margin: 0 }}>Ningún canje coincide con la búsqueda o el filtro.</p></Card>
              ) : (
                <ul className="nv-cards">
                  {visible.map((r, i) => {
                    const kind = rewardGivenOf(r);
                    return (
                      <li key={keyOf(r, i)} className="nv-card nv-card-sm nv-mini-card">
                        <div className="nv-mini-card-top">
                          <strong>Nivel {r.levelNumber}{r.levelTitle ? ` · ${r.levelTitle}` : ''}</strong>
                          <Badge tone={REWARD_GIVEN[kind].tone}>{REWARD_GIVEN[kind].label}</Badge>
                        </div>
                        <div>{kind === 'none' ? <span className="nv-muted">Sin premio</span> : r.rewardTitle || '—'}</div>
                        <div className="nv-mini-card-meta">
                          <span>{formatDate(r.redeemedAt)}</span>
                          <span className="nv-mono">{shortUserId(r.userId)}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {state.items.length >= LIMIT && (
              <p className="nv-small nv-muted" style={{ margin: 0 }}>Se muestran los {LIMIT} canjes más recientes.</p>
            )}
          </>
        )}
      </div>
    </RequireClub>
  );
}
