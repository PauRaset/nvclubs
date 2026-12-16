'use client';
// Pestaña QR de la ficha del evento: el mismo bloque que había en /events/[id]
// (GET /api/events/:id/qr, dibujo local, copiar, descargar y rotar).
// «Copiar código del QR» copia qrPayload (NV_EVENT:id:token): no es un enlace web.
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { toast, confirmDialog } from '@/components/Toast';
import { API_BASE } from '@/lib/apiBase';
import { apiJson } from '@/components/event/apiJson';
import { Button, Card, ErrorState, Skeleton } from '@/components/ui';

export default function EventQrPanel({ id }) {
  const [copied, setCopied] = useState(false);

  // QR del evento: llega de GET /api/events/:id/qr (solo dueño/manager) y se dibuja en local.
  // status: loading | ok | forbidden | error
  const [qr, setQr] = useState({ status: 'loading', qrToken: '', qrPayload: '', imageUrl: '', error: '' });
  const [rotating, setRotating] = useState(false);

  const qrPayload = qr.status === 'ok' ? qr.qrPayload : '';
  const qrImageUrl = qr.status === 'ok' ? qr.imageUrl : '';

  async function copyQrPayload() {
    if (!qrPayload) return;
    try {
      await navigator.clipboard.writeText(qrPayload);
      setCopied(true);
      toast.success('Código del QR copiado.');
      setTimeout(() => setCopied(false), 1800);
    } catch (_) {
      toast.error('No se ha podido copiar el código.');
    }
  }

  // Sin payload no hay QR: nunca se dibuja uno de relleno.
  async function qrStateFrom(data) {
    const qrPayload = data?.qrPayload || '';
    if (!qrPayload) throw new Error('El servidor no ha devuelto el QR del evento.');
    // PNG generado en el navegador: el token no se envía a ningún servicio externo.
    const imageUrl = await QRCode.toDataURL(qrPayload, { width: 840, margin: 2, errorCorrectionLevel: 'M' });
    return { status: 'ok', qrToken: data?.qrToken || '', qrPayload, imageUrl, error: '' };
  }

  function qrErrorState(e) {
    if (e?.status === 403) {
      return { status: 'forbidden', qrToken: '', qrPayload: '', imageUrl: '', error: 'No tienes permiso para ver el QR de este evento.' };
    }
    return { status: 'error', qrToken: '', qrPayload: '', imageUrl: '', error: e?.message || 'No se pudo cargar el QR.' };
  }

  async function loadQr(isCancelled = () => false) {
    if (!id) return;
    setQr({ status: 'loading', qrToken: '', qrPayload: '', imageUrl: '', error: '' });
    let next;
    try {
      const data = await apiJson(`${API_BASE}/api/events/${id}/qr`, { cache: 'no-store' });
      next = await qrStateFrom(data);
    } catch (e) {
      next = qrErrorState(e);
    }
    if (!isCancelled()) setQr(next);
  }

  async function rotateQr() {
    if (!id || rotating) return;
    const ok = await confirmDialog({
      title: 'Generar un QR nuevo',
      message:
        'El QR actual dejará de funcionar al instante. Si ya lo has impreso o compartido, tendrás que sustituirlo. ¿Seguro?',
      confirmText: 'Generar QR nuevo',
      danger: true,
    });
    if (!ok) return;
    setRotating(true);
    try {
      const data = await apiJson(`${API_BASE}/api/events/${id}/qr/rotate`, { method: 'POST', cache: 'no-store' });
      setQr(await qrStateFrom(data));
      setCopied(false);
      toast.success('QR nuevo generado. El anterior ya no funciona.');
    } catch (e) {
      if (e?.status === 403) toast.error('No tienes permiso para cambiar el QR de este evento.');
      else toast.error(e?.message || 'No se pudo generar el QR nuevo.');
      // Si la rotación llegó a aplicarse, el QR en pantalla podría ser el viejo: recargar.
      loadQr();
    } finally {
      setRotating(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    loadQr(() => cancelled);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const ready = qr.status === 'ok';

  return (
    <Card
      title="QR del evento"
      subtitle="Para imprimir en la entrada o en la barra: la gente lo escanea con la app de NightVibe."
    >
      <div className="nv-qr-layout">
        <div className="nv-qr-box" aria-busy={qr.status === 'loading'}>
          {qrImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qrImageUrl} alt="QR del evento" />
          ) : qr.status === 'loading' ? (
            <Skeleton width="100%" height="100%" radius={0} />
          ) : null}
        </div>

        <div className="nv-form-grid">
          {qr.status === 'error' && <ErrorState message={qr.error} onRetry={() => loadQr()} />}
          {qr.status === 'forbidden' && <div role="alert" className="nv-notice nv-notice-warn">{qr.error}</div>}

          <div className="nv-qr-actions">
            {/* Descargar: enlace con download al PNG dibujado en el navegador. */}
            <a
              href={qrImageUrl || undefined}
              download={`nightvibe-qr-${id}.png`}
              aria-disabled={!qrImageUrl}
              className={`nv-btn nv-btn-primary nv-btn-block${qrImageUrl ? '' : ' is-disabled'}`}
            >
              Descargar QR
            </a>
            <Button variant="secondary" block onClick={copyQrPayload} disabled={!qrPayload}>
              {copied ? 'Copiado' : 'Copiar código del QR'}
            </Button>
          </div>

          <p className="nv-hint" style={{ margin: 0 }}>
            El QR se dibuja en tu navegador: su código no se envía a ningún servicio externo.
          </p>

          <details className="nv-details">
            <summary>Detalles técnicos</summary>
            <div className="nv-details-body">
              <div>
                <div className="nv-label">Token QR</div>
                <div className="nv-code">{ready ? qr.qrToken || '—' : qr.status === 'loading' ? 'Cargando…' : 'No disponible'}</div>
              </div>
              <div>
                <div className="nv-label">Payload</div>
                <div className="nv-code">{qrPayload || (qr.status === 'loading' ? 'Cargando…' : 'No disponible')}</div>
              </div>
            </div>
          </details>

          {qr.status !== 'forbidden' && (
            <div className="nv-qr-danger">
              <p className="nv-small nv-muted" style={{ margin: 0 }}>
                ¿Se ha compartido donde no debía? Genera uno nuevo: el anterior dejará de funcionar al instante.
              </p>
              <Button variant="danger" onClick={rotateQr} disabled={rotating || qr.status === 'loading'} loading={rotating}>
                {rotating ? 'Generando…' : 'Generar un QR nuevo'}
              </Button>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
