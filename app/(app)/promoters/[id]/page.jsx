'use client';

// Ficha del promotor: su enlace (siempre publicUrl del backend) con Copiar,
// WhatsApp y QR, el interruptor Activo, los eventos con lista y sus datos.
// No descarga la lista de promotores si ya lo tenemos (lib/promoterCache.js).
// «Eventos con lista» sale de /api/events/mine (una sola petición). Los
// apuntados y escaneados de este promotor por evento no: /promoters/stats es
// por evento y pedirlos uno a uno sería N+1 (pendiente de backend).
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import QRCode from 'qrcode';
import RequireClub from '@/components/RequireClub';
import PromoterForm, { DEACTIVATE_CONFIRM, REACTIVATE_CONFIRM } from '@/components/PromoterForm';
import Switch from '@/components/Switch';
import { toast, confirmDialog } from '@/components/Toast';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui';
import { fetchEvents } from '@/lib/eventsApi';
import { setPromoterActive } from '@/lib/promotersApi';
import { loadPromoter, rememberPromoter } from '@/lib/promoterCache';
import { copyText, describePayout, whatsappUrl } from '@/lib/promoterUtils';

const dateFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const eventStart = (ev) => {
  const d = new Date(ev?.startAt || ev?.date || '');
  return Number.isNaN(d.getTime()) ? null : d;
};

function ListEvents() {
  const [state, setState] = useState({ status: 'loading', events: [] });

  const load = useCallback(async () => {
    setState({ status: 'loading', events: [] });
    try {
      const r = await fetchEvents();
      if (!r.ok) throw new Error();
      const all = Array.isArray(r.data) ? r.data : Array.isArray(r.data?.events) ? r.data.events : [];
      const now = Date.now() - 12 * 3600e3; // la noche de hoy cuenta
      const events = all
        .filter((ev) => ev?.guestList?.enabled)
        .filter((ev) => { const d = eventStart(ev); return !d || d.getTime() >= now; })
        .sort((a, b) => (eventStart(a)?.getTime() || Infinity) - (eventStart(b)?.getTime() || Infinity));
      setState({ status: 'ok', events });
    } catch {
      setState({ status: 'error', events: [] });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <Card
      title="Eventos con lista"
      subtitle="Próximos eventos con la lista abierta. Un promotor activo puede apuntar gente en todos, salvo que lo quites en la pestaña Lista del evento."
      padding={state.status === 'ok' && state.events.length ? 'none' : 'md'}
    >
      {state.status === 'loading' ? (
        <Skeleton lines={3} />
      ) : state.status === 'error' ? (
        <ErrorState title="No se han podido cargar los eventos" onRetry={load} />
      ) : state.events.length === 0 ? (
        <p className="nv-muted" style={{ margin: 0 }}>No hay próximos eventos con la lista de promotores activa.</p>
      ) : (
        <ul className="nv-levels">
          {state.events.map((ev) => {
            const id = ev._id || ev.id;
            const d = eventStart(ev);
            return (
              <li key={id} className="nv-level nv-promoter-row">
                <div className="nv-level-main">
                  <a href={`/events/${id}/lista`} className="nv-level-link">{ev.title || 'Evento sin título'}</a>
                  <div className="nv-level-meta">
                    <span>{d ? dateFmt.format(d) : 'Sin fecha'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{ev.guestList.mode === 'reduced' ? `Lista de precio reducido${ev.guestList.priceEUR ? ` (${String(ev.guestList.priceEUR).replace('.', ',')} €)` : ''}` : 'Lista gratis'}</span>
                  </div>
                </div>
                <Button variant="ghost" size="sm" href={`/events/${id}/lista`}>Ver lista</Button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function PromoterLinkCard({ promoter, active }) {
  const url = promoter?.publicUrl || '';
  const [qr, setQr] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!url || !active) { setQr(''); return undefined; }
    QRCode.toDataURL(url, { width: 640, margin: 2, errorCorrectionLevel: 'M' })
      .then((data) => { if (!cancelled) setQr(data); })
      .catch(() => { if (!cancelled) setQr(''); });
    return () => { cancelled = true; };
  }, [url, active]);

  async function onCopy() {
    if (await copyText(url)) toast.success(`Enlace de ${promoter.name} copiado.`);
    else toast.error('No se ha podido copiar el enlace. Cópialo a mano.');
  }

  return (
    <Card title="Enlace del promotor" subtitle="Lo comparte con su gente para que se apunten a tus listas con su código.">
      {!active ? (
        <p className="nv-notice nv-notice-warn" style={{ margin: 0 }}>Inactivo: su código y su enlace no funcionan. Actívalo para compartirlo.</p>
      ) : !url ? (
        <p className="nv-muted" style={{ margin: 0 }}>Enlace no disponible todavía. Recarga la página en unos segundos.</p>
      ) : (
        <div className="nv-plink">
          <div className="nv-plink-qr">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt={`QR con el enlace de ${promoter.name}`} />
            ) : (
              <div className="nv-skeleton" style={{ width: '100%', height: '100%' }} aria-hidden="true" />
            )}
          </div>
          <div className="nv-plink-body">
            <a href={url} target="_blank" rel="noopener noreferrer" className="nv-plink-url">{url}</a>
            <div className="nv-row">
              <Button onClick={onCopy}>Copiar</Button>
              <Button
                variant="secondary"
                href={whatsappUrl(promoter)}
                target="_blank"
                rel="noopener noreferrer"
                title={promoter?.phone ? `Enviar a ${promoter.phone}` : 'Elegirás el contacto en WhatsApp'}
              >
                Enviar por WhatsApp
              </Button>
            </div>
            <p className="nv-small nv-muted" style={{ margin: 0 }}>
              El QR abre el mismo enlace: puedes enseñarlo en el móvil o imprimirlo.
            </p>
          </div>
        </div>
      )}
    </Card>
  );
}

export default function EditPromoterPage() {
  const { id } = useParams();
  const [promoter, setPromoter] = useState(null);
  const [state, setState] = useState('loading'); // loading | ok | missing | error
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Cambia al activar/desactivar desde arriba para que el formulario
  // se vuelva a montar con el estado nuevo.
  const [formKey, setFormKey] = useState(0);

  const load = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      const p = await loadPromoter(id);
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

  function onSaved(saved) {
    setPromoter(saved);
    rememberPromoter(saved);
  }

  async function toggleActive(next) {
    if (!promoter) return;
    const ok = await confirmDialog(next ? REACTIVATE_CONFIRM(promoter.name) : DEACTIVATE_CONFIRM(promoter.name));
    if (!ok) return;
    setBusy(true);
    try {
      const saved = await setPromoterActive(promoter._id || promoter.id, next);
      onSaved(saved);
      setFormKey((k) => k + 1);
      toast.success(next ? `${saved.name} está activo de nuevo.` : `${saved.name} desactivado. Su código ya no funciona.`);
    } catch (err) {
      toast.error(err?.message || 'No se ha podido cambiar el estado.');
    } finally {
      setBusy(false);
    }
  }

  const back = { href: '/promoters', label: 'Promotores' };
  const active = promoter?.active !== false;

  return (
    <RequireClub>
      <div className="nv-stack">
        {state === 'loading' && (
          <>
            <PageHeader back={back} title="Cargando promotor…" />
            <Card><Skeleton lines={4} /></Card>
          </>
        )}

        {state === 'missing' && (
          <>
            <PageHeader back={back} title="Promotor no encontrado" />
            <Card>
              <EmptyState
                title="No se encuentra este promotor"
                description="Puede que no sea de tu club o que el enlace esté mal."
                action={<Button variant="secondary" href="/promoters">Volver a promotores</Button>}
              />
            </Card>
          </>
        )}

        {state === 'error' && (
          <>
            <PageHeader back={back} title="Promotor" />
            <Card><ErrorState title="No se ha podido cargar el promotor" message={error} onRetry={load} /></Card>
          </>
        )}

        {state === 'ok' && promoter && (
          <>
            <PageHeader
              back={back}
              title={promoter.name}
              subtitle={<>Código <span className="nv-code-chip">{promoter.code}</span> · {describePayout(promoter.payoutType, promoter.payoutAmount)}</>}
              actions={
                <div className="nv-promoter-status">
                  <Switch checked={active} onChange={toggleActive} disabled={busy} label="Activo" />
                  <Badge tone={active ? 'success' : 'neutral'}>{active ? 'Activo' : 'Inactivo'}</Badge>
                </div>
              }
            />

            <PromoterLinkCard promoter={promoter} active={active} />
            <ListEvents />
            <PromoterForm key={formKey} mode="edit" initial={promoter} onSaved={onSaved} />
          </>
        )}
      </div>
    </RequireClub>
  );
}
