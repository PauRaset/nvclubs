'use client';
// «Enlace de la puerta»: la URL /puerta/{doorSlug} que da el backend
// (GET /api/clubs/:id/door-link), con su QR, Copiar y Enviar por WhatsApp.
// El enlace no es secreto: sin usuario y PIN no deja escanear.
import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { toast } from '@/components/Toast';
import { Button, Card, ErrorState, Skeleton } from '@/components/ui';
import { getDoorLink } from '@/lib/doorStaffApi';
import { copyText } from '@/lib/promoterUtils';

export default function DoorLinkCard({ clubId, clubName }) {
  const [state, setState] = useState({ status: 'loading', url: '', error: '' });
  const [qr, setQr] = useState('');

  const load = useCallback(async () => {
    setState({ status: 'loading', url: '', error: '' });
    try {
      const d = await getDoorLink(clubId);
      setState({ status: d?.url ? 'ok' : 'error', url: d?.url || '', error: '' });
    } catch (err) {
      setState({ status: 'error', url: '', error: err?.message || '' });
    }
  }, [clubId]);

  useEffect(() => { load(); }, [load]);

  const url = state.url;
  useEffect(() => {
    let cancelled = false;
    if (!url) { setQr(''); return undefined; }
    QRCode.toDataURL(url, { width: 640, margin: 2, errorCorrectionLevel: 'M' })
      .then((d) => { if (!cancelled) setQr(d); })
      .catch(() => { if (!cancelled) setQr(''); });
    return () => { cancelled = true; };
  }, [url]);

  async function onCopy() {
    if (await copyText(url)) toast.success('Enlace de la puerta copiado.');
    else toast.error('No se ha podido copiar el enlace. Cópialo a mano.');
  }

  const waText = `Puerta${clubName ? ` de ${clubName}` : ''} en NightVibe: entra con tu usuario y tu PIN para validar entradas. ${url}`;

  return (
    <Card title="Enlace de la puerta" subtitle="Comparte este enlace con tu equipo. Cada persona entra con su usuario y su PIN.">
      {state.status === 'loading' ? (
        <Skeleton lines={3} />
      ) : state.status === 'error' ? (
        <ErrorState title="No se ha podido cargar el enlace" message={state.error} onRetry={load} />
      ) : (
        <div className="nv-plink">
          <div className="nv-plink-qr">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="QR con el enlace de la puerta" />
            ) : (
              <div className="nv-skeleton" style={{ width: '100%', height: '100%' }} aria-hidden="true" />
            )}
          </div>
          <div className="nv-plink-body">
            <a href={url} target="_blank" rel="noopener noreferrer" className="nv-plink-url">{url}</a>
            <div className="nv-row">
              <Button onClick={onCopy}>Copiar</Button>
              <Button variant="secondary" href={`https://wa.me/?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer">
                Enviar por WhatsApp
              </Button>
            </div>
            <p className="nv-small nv-muted" style={{ margin: 0 }}>
              El QR abre el mismo enlace: pueden escanearlo con la cámara del móvil.
            </p>
          </div>
        </div>
      )}
    </Card>
  );
}
