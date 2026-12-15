'use client';

// Canjes de premios de promociones: GET /api/promotions/clubs/:clubId/redemptions
// -> { redemptions: [{ userId, levelNumber, levelTitle, redeemedAt, rewardGiven, rewardTitle }] }
// rewardGiven: 'standard' (premio normal) | 'minor' (premio para menores) | 'none' (menor sin premio).
// Sin datos personales: del usuario solo se muestra un identificador corto.
import { useEffect, useMemo, useState } from 'react';
import RequireClub from '@/components/RequireClub';
import { getUser } from '@/lib/apiClient';
import { describePromotionsError } from '@/lib/promotionsCatalog';
import { readToken } from '@/lib/session';
import { API_BASE } from '@/lib/apiBase';

const LIMIT = 200;

const REWARD_GIVEN = {
  standard: { label: 'Premio normal', className: 'nv-badge nv-badge-success' },
  minor: { label: 'Premio para menores', className: 'nv-badge nv-badge-indigo' },
  none: { label: 'Sin premio (menor)', className: 'nv-badge nv-badge-warn' },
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

  const visible = filter === 'all' ? state.items : state.items.filter((r) => rewardGivenOf(r) === filter);

  return (
    <RequireClub>
      <main className="nv-page">
        <div className="nv-shell">
          <header style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
            <div>
              <a href="/promotions" className="nv-link-accent" style={{ fontSize: 14 }}>
                ← Promociones
              </a>
              <h1 className="nv-h1" style={{ marginTop: 8 }}>Canjes</h1>
              <p className="nv-muted" style={{ margin: '6px 0 0', maxWidth: 720, lineHeight: 1.6 }}>
                Premios canjeados por los clientes al completar un nivel y qué premio se dio. Los menores de 18 reciben
                el premio para menores, o el normal si es apto; si el nivel no tiene ninguno, lo completan sin premio.
              </p>
            </div>
            <button type="button" className="nv-btn nv-btn-ghost" onClick={load} disabled={state.status === 'loading'}>
              {state.status === 'loading' ? 'Cargando…' : 'Actualizar'}
            </button>
          </header>

          {state.status === 'error' && (
            <p role="alert" className="nv-notice nv-notice-error" style={{ margin: 0 }}>
              {state.error}
            </p>
          )}

          {state.status === 'loading' && state.items.length === 0 && (
            <section className="nv-card" style={{ display: 'grid', gap: 10 }}>
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="nv-skeleton" style={{ height: 40, borderRadius: 10 }} />
              ))}
            </section>
          )}

          {state.status === 'ok' && state.items.length === 0 && (
            <section className="nv-card">
              <div style={{ fontWeight: 800, fontSize: 18 }}>Todavía no hay canjes</div>
              <p className="nv-muted" style={{ margin: '8px 0 0' }}>
                Aparecerán aquí cuando un cliente complete un nivel y canjee su premio.
              </p>
            </section>
          )}

          {state.status === 'ok' && state.items.length > 0 && (
            <>
              <div role="group" aria-label="Filtrar por premio dado" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {FILTERS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    aria-pressed={filter === f.value}
                    onClick={() => setFilter(f.value)}
                    className={`nv-btn ${filter === f.value ? 'nv-btn-primary' : 'nv-btn-ghost'}`}
                  >
                    {f.label} · {counts[f.value]}
                  </button>
                ))}
              </div>

              <div className="nv-table-wrap">
                <table className="nv-table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Nivel</th>
                      <th>Premio dado</th>
                      <th>Tipo</th>
                      <th>Cliente</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((r, i) => {
                      const kind = rewardGivenOf(r);
                      return (
                        <tr key={`${r.userId || 'u'}-${r.levelNumber}-${r.redeemedAt || i}`}>
                          <td style={{ whiteSpace: 'nowrap' }}>{formatDate(r.redeemedAt)}</td>
                          <td>
                            Nivel {r.levelNumber}
                            {r.levelTitle ? <span className="nv-muted"> · {r.levelTitle}</span> : null}
                          </td>
                          <td>{kind === 'none' ? <span className="nv-muted">—</span> : r.rewardTitle || '—'}</td>
                          <td>
                            <span className={REWARD_GIVEN[kind].className}>{REWARD_GIVEN[kind].label}</span>
                          </td>
                          <td className="nv-mono" title="Identificador corto del cliente">
                            {shortUserId(r.userId)}
                          </td>
                        </tr>
                      );
                    })}
                    {visible.length === 0 && (
                      <tr>
                        <td colSpan={5} className="nv-muted">No hay canjes de este tipo.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {state.items.length >= LIMIT && (
                <p className="nv-small nv-muted" style={{ margin: 0 }}>Se muestran los {LIMIT} canjes más recientes.</p>
              )}
            </>
          )}
        </div>
      </main>
    </RequireClub>
  );
}
