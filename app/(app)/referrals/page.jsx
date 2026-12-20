'use client';
// Compartidos: tráfico y ventas que traen los enlaces que comparten los usuarios.
// Mismas llamadas que antes: /api/auth/me (club), …/summary y …/event/:eventId.

import { useEffect, useMemo, useState } from 'react';
import { API_BASE } from '@/lib/apiBase';
import { Card, EmptyState, ErrorState, Kpi, PageHeader, Select, Skeleton, Table } from '@/components/ui';


function getToken() {
  if (typeof window === 'undefined') return '';
  return (
    window.localStorage.getItem('nv_token') ||
    window.localStorage.getItem('token') ||
    window.localStorage.getItem('authToken') ||
    window.localStorage.getItem('clubToken') ||
    ''
  );
}


async function apiGet(path) {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'Content-Type': 'application/json',
    },
    credentials: 'include',
    cache: 'no-store',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || data?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function extractClubId(payload) {
  if (!payload || typeof payload !== 'object') return '';

  const candidates = [
    payload?.club?._id,
    payload?.club?.id,
    payload?.clubId,
    payload?._id,
    payload?.id,
    payload?.user?.club?._id,
    payload?.user?.club?.id,
    payload?.user?.clubId,
    payload?.user?._id,
    payload?.user?.id,
  ];

  for (const value of candidates) {
    const text = String(value || '').trim();
    if (text) return text;
  }

  if (typeof window !== 'undefined') {
    const fromStorage =
      window.localStorage.getItem('clubId') ||
      window.localStorage.getItem('currentClubId') ||
      window.localStorage.getItem('club_id') ||
      '';
    if (fromStorage.trim()) return fromStorage.trim();
  }

  return '';
}

async function resolveCurrentClubId() {
  // /api/clubs/me no existe en el backend (siempre 404): se usa /api/auth/me directamente.
  const attempts = ['/api/auth/me'];
  let lastError = null;

  for (const path of attempts) {
    try {
      const data = await apiGet(path);
      const clubId = extractClubId(data);
      if (clubId) return clubId;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('No se pudo identificar el club actual');
}

function formatInt(value) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n.toLocaleString('es-ES') : '0';
}

function formatEUR(value) {
  const n = Number(value || 0);
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0);
}

function resolveMediaUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) return `https:${raw}`;
  return `${API_BASE}${raw.startsWith('/') ? raw : `/${raw}`}`;
}

function initials(name) {
  return String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || '?';
}

// Error de las llamadas -> mensaje para el club (nunca «Forbidden» ni «HTTP 500» en bruto).
function describeError(err) {
  if (err instanceof TypeError) return 'No hay conexión con el servidor. Revisa tu conexión a internet e inténtalo de nuevo.';
  const status = err?.status || 0;
  if (status === 401 || err?.message === 'Unauthorized') return 'Tu sesión ha caducado. Vuelve a iniciar sesión.';
  if (status === 403 || err?.message === 'Forbidden') return 'Tu cuenta no tiene permiso para ver los compartidos de este club.';
  if (status === 404) return 'Todavía no hay datos de compartidos para tu club.';
  if (status >= 500) return 'Ha habido un problema en el servidor. Inténtalo de nuevo en unos minutos.';
  return 'No se han podido cargar los compartidos. Inténtalo de nuevo.';
}

const userName = (u) => u?.user?.username || u?.username || u?.name || 'Usuario NightVibe';

function UserCell({ row }) {
  const src = resolveMediaUrl(row?.user?.profilePicture || row?.profilePicture || row?.avatarUrl || '');
  const name = userName(row);
  return (
    <span className="nv-ref-user">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="nv-ref-avatar" />
      ) : (
        <span className="nv-ref-avatar" aria-hidden="true">{initials(name)}</span>
      )}
      <span className="nv-truncate">{name}</span>
    </span>
  );
}

const CHANNELS = { whatsapp: 'WhatsApp', instagram: 'Instagram', app: 'App NightVibe', copy: 'Enlace copiado', link: 'Enlace' };
const channelName = (c) => CHANNELS[String(c || '').toLowerCase()] || (c ? String(c).charAt(0).toUpperCase() + String(c).slice(1) : 'App NightVibe');
// Plazas de lista de promotores (campo `list` del backend): van aparte, no son
// ventas ni compartidos. Sin el campo (backend antiguo), no se enseña nada.
function ListLine({ list, scope }) {
  if (!list || typeof list !== 'object') return null;
  const n = Number(list.tickets) || 0;
  return (
    <p className="nv-ref-list">
      <span className="nv-ref-list-value">Lista: {formatInt(n)} {n === 1 ? 'entrada' : 'entradas'}</span>
      <span className="nv-ref-list-note">
        {scope === 'event' ? 'De este evento. ' : ''}Plazas apuntadas con el código de un promotor: van aparte y no cuentan en las ventas de arriba.
      </span>
    </p>
  );
}

const eventTitle = (e, i) => e?.eventTitle || e?.title || `Evento ${i + 1}`;

export default function ReferralsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [clubId, setClubId] = useState('');
  const [summary, setSummary] = useState(null);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [eventDetail, setEventDetail] = useState(null);
  const [eventLoading, setEventLoading] = useState(false);
  const [eventError, setEventError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadSummary() {
      setLoading(true);
      setError('');
      try {
        const resolvedClubId = await resolveCurrentClubId();
        if (cancelled) return;
        setClubId(String(resolvedClubId));

        const data = await apiGet(`/api/referrals/club/${encodeURIComponent(String(resolvedClubId))}/summary`);
        if (cancelled) return;
        setSummary(data || null);

        const firstEventId = data?.topEvents?.[0]?.eventId || data?.events?.[0]?.eventId || data?.eventStats?.[0]?.eventId || '';
        if (firstEventId) setSelectedEventId(String(firstEventId));
      } catch (err) {
        if (!cancelled) setError(describeError(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadSummary();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    let cancelled = false;

    async function loadEventDetail() {
      if (!clubId || !selectedEventId) {
        setEventDetail(null);
        return;
      }
      setEventLoading(true);
      setEventError('');
      try {
        const data = await apiGet(`/api/referrals/club/${encodeURIComponent(clubId)}/event/${encodeURIComponent(selectedEventId)}`);
        if (!cancelled) setEventDetail(data || null);
      } catch (err) {
        if (!cancelled) {
          setEventDetail(null);
          setEventError(describeError(err));
        }
      } finally {
        if (!cancelled) setEventLoading(false);
      }
    }

    loadEventDetail();
    return () => {
      cancelled = true;
    };
  }, [clubId, selectedEventId]);

  const totals = useMemo(() => {
    const source = summary || {};
    return {
      clicks: source.totalClicks ?? source.clicks ?? 0,
      uniqueClicks: source.totalUniqueClicks ?? source.uniqueClicks ?? 0,
      links: source.totalLinks ?? source.links ?? 0,
      orders: source.totalOrders ?? source.orders ?? 0,
      tickets: source.totalTickets ?? source.tickets ?? 0,
      revenueEUR: source.totalRevenueEUR ?? source.revenueEUR ?? 0,
    };
  }, [summary]);

  const topUsers = useMemo(() => summary?.topUsers || summary?.users || [], [summary]);
  const topEvents = useMemo(() => summary?.topEvents || summary?.events || [], [summary]);
  const channels = useMemo(() => summary?.byChannel || summary?.channels || [], [summary]);
  const eventRows = useMemo(() => eventDetail?.rows || eventDetail?.users || eventDetail?.items || [], [eventDetail]);

  const num = (key) => ({ key, align: 'num', render: (r) => formatInt(r?.[key]) });
  const money = { key: 'revenueEUR', label: 'Ingresos', align: 'num', render: (r) => <strong>{formatEUR(r?.revenueEUR)}</strong> };

  const userColumns = [
    { key: 'user', label: 'Usuario', render: (r) => <UserCell row={r} /> },
    { ...num('clicks'), label: 'Clics' },
    { ...num('uniqueClicks'), label: 'Únicos' },
    { ...num('orders'), label: 'Pedidos' },
    money,
  ];
  const eventColumns = [
    { key: 'title', label: 'Evento', align: 'wrap', render: (r, i) => eventTitle(r, i) },
    { key: 'links', label: 'Enlaces', align: 'num', render: (r) => formatInt(r?.links || r?.shareLinks || 0) },
    { ...num('clicks'), label: 'Clics' },
    { ...num('uniqueClicks'), label: 'Únicos' },
    money,
  ];
  const detailColumns = [
    { key: 'user', label: 'Usuario', render: (r) => <UserCell row={r} /> },
    { key: 'channel', label: 'Canal', render: (r) => channelName(r?.channel) },
    { ...num('links'), label: 'Enlaces' },
    { ...num('clicks'), label: 'Clics' },
    { ...num('uniqueClicks'), label: 'Únicos' },
    { ...num('orders'), label: 'Pedidos' },
    money,
  ];
  const channelColumns = [
    { key: 'channel', label: 'Canal', render: (r) => channelName(r?.channel) },
    { ...num('links'), label: 'Enlaces' },
    { ...num('clicks'), label: 'Clics' },
    { ...num('uniqueClicks'), label: 'Únicos' },
    { ...num('orders'), label: 'Pedidos' },
    money,
  ];
  const keyOf = (prefix) => (r, i) => `${prefix}-${r?.userId || r?.eventId || r?.channel || r?.id || i}`;

  return (
    <div className="nv-stack">
      <PageHeader
        title="Compartidos"
        subtitle="Qué usuarios traen gente a tus eventos con sus enlaces, qué eventos se comparten más y por qué canal."
      />

      {loading ? (
        <>
          <div className="nv-kpi-grid nv-kpi-grid-6">
            {Array.from({ length: 6 }).map((_, i) => <Kpi key={i} label=" " loading />)}
          </div>
          <Card><Skeleton lines={5} height={28} /></Card>
        </>
      ) : error ? (
        <Card><ErrorState title="No se han podido cargar los compartidos" message={error} onRetry={() => setReloadKey((k) => k + 1)} /></Card>
      ) : (
        <>
          <div className="nv-kpi-grid nv-kpi-grid-6">
            <Kpi label="Clics" value={formatInt(totals.clicks)} detail="Visitas desde enlaces compartidos" />
            <Kpi label="Clics únicos" value={formatInt(totals.uniqueClicks)} detail="Personas distintas (aprox.)" />
            <Kpi label="Enlaces" value={formatInt(totals.links)} detail="Enlaces creados" />
            <Kpi label="Pedidos" value={formatInt(totals.orders)} detail="Compras desde un enlace" />
            <Kpi label="Entradas" value={formatInt(totals.tickets)} detail="Entradas de esos pedidos" />
            <Kpi label="Ingresos" value={formatEUR(totals.revenueEUR)} detail="Ventas atribuidas" />
          </div>
          <ListLine list={summary?.list} />

          <div className="nv-ref-grid">
            <Card title="Top usuarios que comparten" subtitle="Los que más visitas y ventas traen al club." padding="none">
              <Table columns={userColumns} rows={topUsers} rowKey={keyOf('u')} empty="Todavía no hay usuarios que hayan compartido tus eventos." caption="Top usuarios que comparten" />
            </Card>
            <Card title="Eventos con más difusión" subtitle="Los eventos que más movimiento generan desde enlaces compartidos." padding="none">
              <Table columns={eventColumns} rows={topEvents} rowKey={keyOf('e')} empty="Todavía no hay eventos compartidos." caption="Eventos con más difusión" />
            </Card>
          </div>

          {topEvents.length > 0 && (
            <Card
              className="nv-ref-detail"
              title="Detalle por evento"
              subtitle="Quién ha compartido el evento y qué ha traído."
              padding="none"
              actions={
                <div className="nv-ref-picker">
                  <Select label="Evento" value={selectedEventId} onChange={(e) => setSelectedEventId(e.target.value)}>
                    {topEvents.map((ev, i) => <option key={ev?.eventId || i} value={String(ev?.eventId || '')}>{eventTitle(ev, i)}</option>)}
                  </Select>
                </div>
              }
            >
              {eventLoading ? (
                <div style={{ padding: 16 }}><Skeleton lines={3} height={24} /></div>
              ) : eventError ? (
                <ErrorState title="No se ha podido cargar el detalle" message={eventError} onRetry={() => { const id = selectedEventId; setSelectedEventId(''); setTimeout(() => setSelectedEventId(id), 0); }} />
              ) : (
                <>
                  {eventDetail?.list && <div style={{ padding: '0 16px 12px' }}><ListLine list={eventDetail.list} scope="event" /></div>}
                  <Table columns={detailColumns} rows={eventRows} rowKey={keyOf('d')} empty="Todavía no hay compartidos de este evento." caption="Detalle por evento" />
                </>
              )}
            </Card>
          )}

          <Card title="Canales" subtitle="Por dónde se comparten tus eventos." padding="none">
            {channels.length ? (
              <Table columns={channelColumns} rows={channels} rowKey={keyOf('c')} caption="Canales" />
            ) : (
              <EmptyState title="Todavía no hay datos por canal" />
            )}
          </Card>
        </>
      )}
    </div>
  );
}
