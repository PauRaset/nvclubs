'use client';

// Estadísticas de la lista de promotores de un evento: resumen, tabla por
// promotor y exportación a CSV. Mientras carga, un esqueleto; sin datos, un
// estado vacío; sin permiso (403/404), no se muestra. Se recarga sola al guardar la lista (EventGuestListEditor) y con
// el botón "Actualizar" (durante la noche se mira en directo).
import { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorState, Skeleton, Table } from '@/components/ui';
import { toast } from '@/components/Toast';
import { GUEST_LIST_SAVED_EVENT } from '@/components/EventGuestListEditor';
import { getPromoterStats, downloadPromoterStatsCsv } from '@/lib/promotersApi';
import { describePayoutShort } from '@/lib/promoterUtils';
import { formatEUR } from '@/lib/price';

const timeFmt = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const pctFmt = (n) => `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(Number(n) || 0)} %`;
const intFmt = (n) => (Number(n) || 0).toLocaleString('es-ES');
const eurOrDash = (n) => (n === null || n === undefined ? '—' : formatEUR(Number(n) || 0));

function Kpi({ label, value, help }) {
  return (
    <article className="nv-kpi" style={{ boxShadow: 'none' }}>
      <div className="nv-kpi-label">{label}</div>
      <div className="nv-kpi-value" style={{ fontSize: 'clamp(22px, 2.6vw, 30px)' }}>{value}</div>
      {help && <div className="nv-kpi-help">{help}</div>}
    </article>
  );
}

const COLUMNS = [
  {
    key: 'name',
    label: 'Promotor',
    align: 'wrap',
    render: (r) => (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 800 }}>{r.name}</span>
        {r.active === false && <span className="nv-badge nv-badge-neutral" style={{ padding: '3px 8px', fontSize: 11 }}>Inactivo</span>}
      </span>
    ),
  },
  { key: 'code', label: 'Código', render: (r) => <span className="nv-mono">{r.code}</span> },
  { key: 'signedUp', label: 'Apuntados', align: 'num', render: (r) => intFmt(r.signedUp) },
  { key: 'scanned', label: 'Entrados', align: 'num', render: (r) => intFmt(r.scanned) },
  // Dejados pasar después de la hora de entrada con lista (check-in con allowLate).
  { key: 'lateAdmitted', label: 'Fuera de hora', align: 'num', render: (r) => intFmt(r.lateAdmitted) },
  { key: 'pct', label: '%', align: 'num', render: (r) => pctFmt(r.pct) },
  { key: 'payoutType', label: 'Modalidad', render: (r) => describePayoutShort(r.payoutType, r.payoutAmount) },
  {
    key: 'payoutEUR',
    label: 'A pagar',
    align: 'num',
    render: (r) => <span style={{ fontWeight: 800 }}>{r.payoutType === 'none' ? '—' : eurOrDash(r.payoutEUR)}</span>,
  },
];

export default function PromoterStatsPanel({ eventId }) {
  const [stats, setStats] = useState(null);
  const [state, setState] = useState('loading'); // loading | ok | error | hidden
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);

  const load = useCallback(async ({ manual = false } = {}) => {
    if (!eventId) return;
    if (manual) setRefreshing(true);
    try {
      const data = await getPromoterStats(eventId);
      setStats(data);
      setUpdatedAt(new Date());
      setError('');
      setState('ok');
    } catch (err) {
      // Evento que no es de este club (404) o sin permiso (403): no hay nada que enseñar.
      if (err?.status === 404 || err?.status === 403) {
        setState('hidden');
      } else {
        setError(err?.message || 'No se han podido cargar las estadísticas.');
        setState('error');
      }
      if (manual) toast.error(err?.message || 'No se han podido actualizar las estadísticas.');
    } finally {
      if (manual) setRefreshing(false);
    }
  }, [eventId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onSaved = (e) => {
      if (!e?.detail?.eventId || String(e.detail.eventId) === String(eventId)) load();
    };
    window.addEventListener(GUEST_LIST_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(GUEST_LIST_SAVED_EVENT, onSaved);
  }, [eventId, load]);

  async function onDownload() {
    setDownloading(true);
    try {
      await downloadPromoterStatsCsv(eventId);
    } catch (err) {
      toast.error(err?.message || 'No se ha podido descargar el CSV.');
    } finally {
      setDownloading(false);
    }
  }

  const rows = Array.isArray(stats?.rows) ? stats.rows : [];
  const list = stats?.totals?.list || {};
  const general = stats?.totals?.general || {};
  const hasData = rows.length > 0 || Number(list.signedUp) > 0;

  if (state === 'hidden') return null;

  if (state === 'loading') {
    return (
      <section className="nv-card" aria-busy="true" aria-label="Cargando resultados por promotor" style={{ display: 'grid', gap: 16 }}>
        <Skeleton width={220} height={20} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: 12 }}>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} height={72} radius={14} />)}
        </div>
        <Skeleton lines={3} height={16} />
      </section>
    );
  }

  if (state === 'ok' && !hasData) {
    return (
      <section className="nv-card" aria-labelledby="promoter-stats-title">
        <h2 id="promoter-stats-title" className="nv-card-title">Resultados por promotor</h2>
        <EmptyState
          title="Aún no hay resultados"
          description="Cuando la gente se apunte con el código de un promotor, aquí verás cuántos se han apuntado y cuántos han entrado."
        />
      </section>
    );
  }

  return (
    <section className="nv-card" aria-labelledby="promoter-stats-title" style={{ display: 'grid', gap: 18 }}>
      <div className="nv-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0, flex: '1 1 320px' }}>
          <h2 id="promoter-stats-title" className="nv-card-title">Resultados por promotor</h2>
          <p className="nv-small nv-muted" style={{ margin: '6px 0 0' }}>
            {updatedAt ? `Actualizado a las ${timeFmt.format(updatedAt)}. ` : ''}
            Los importes son orientativos: los calcula NightVibe con la modalidad de pago de cada promotor.
            {rows.some((r) => r.payoutType === 'percent') &&
              ' El «% de lo recaudado» se calcula sobre el precio de la lista (sin gastos de gestión) de las personas que han entrado; en listas gratis sale 0 €.'}
          </p>
        </div>
        <div className="nv-row" style={{ gap: 8 }}>
          <button type="button" className="nv-btn nv-btn-ghost" onClick={() => load({ manual: true })} disabled={refreshing}>
            {refreshing ? 'Actualizando…' : '↻ Actualizar'}
          </button>
          <button type="button" className="nv-btn nv-btn-secondary" onClick={onDownload} disabled={downloading || state !== 'ok'}>
            {downloading ? 'Descargando…' : 'Exportar CSV'}
          </button>
        </div>
      </div>

      {state === 'error' && <ErrorState message={error} onRetry={() => load({ manual: true })} />}

      {state === 'ok' && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: 12 }}>
            <Kpi label="Apuntados en lista" value={intFmt(list.signedUp)} />
            <Kpi label="Han entrado" value={intFmt(list.scanned)} />
            <Kpi label="% asistencia" value={pctFmt(list.pct)} />
            <Kpi label="Fuera de hora" value={intFmt(list.lateAdmitted)} help="Entraron después de la hora de entrada con lista" />
            <Kpi label="Total a pagar a promotores" value={formatEUR(Number(list.payoutEUR) || 0)} />
            <Kpi
              label="Entradas generales"
              value={`${intFmt(general.scanned)} / ${intFmt(general.issued)}`}
              help="Escaneadas / emitidas (sin lista)"
            />
          </div>

          <Table
            columns={COLUMNS}
            rows={rows}
            rowKey={(r) => r.promoterId}
            caption="Resultados por promotor"
            empty="Aún no hay promotores en esta lista."
            footer={{
              name: 'Total lista',
              signedUp: intFmt(list.signedUp),
              scanned: intFmt(list.scanned),
              lateAdmitted: intFmt(list.lateAdmitted),
              pct: pctFmt(list.pct),
              payoutEUR: formatEUR(Number(list.payoutEUR) || 0),
            }}
          />
        </>
      )}
    </section>
  );
}
