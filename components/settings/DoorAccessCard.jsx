'use client';
// «Acceso a la puerta» en Club y ajustes.
// - La clave del escáner va oculta por defecto («Mostrar» / «Copiar clave»).
// - «Compartir acceso con el portero»: enlace {origen}/scanner?k={clave} como QR
//   (generado en el navegador con la librería qrcode, como el QR del evento),
//   «Copiar enlace» y «Enviar por WhatsApp». /scanner lee ?k, la guarda y la
//   quita de la dirección.
// - «Generar clave nueva» con confirmación (misma llamada que antes:
//   regenerateScannerKey); la clave y el enlace anteriores dejan de valer.
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { regenerateScannerKey } from '@/lib/clubsApi';
import { toast, confirmDialog } from '@/components/Toast';
import { Button, Card } from '@/components/ui';

const mask = (key) => '•'.repeat(Math.min(Math.max(key.length, 12), 24));

async function copy(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(okMsg);
  } catch {
    toast.error('No se ha podido copiar. Cópialo a mano.');
  }
}

export default function DoorAccessCard({ clubId, clubName, initialKey = '', embedded = false }) {
  const [key, setKey] = useState(initialKey);
  const [revealed, setRevealed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [qr, setQr] = useState('');
  const [loading, setLoading] = useState(false);

  const link = key && typeof window !== 'undefined' ? `${window.location.origin}/scanner?k=${encodeURIComponent(key)}` : '';

  useEffect(() => {
    let cancelled = false;
    if (!sharing || !link) { setQr(''); return undefined; }
    QRCode.toDataURL(link, { width: 640, margin: 2, errorCorrectionLevel: 'M' })
      .then((url) => { if (!cancelled) setQr(url); })
      .catch(() => { if (!cancelled) setQr(''); });
    return () => { cancelled = true; };
  }, [sharing, link]);

  async function regen() {
    const ok = await confirmDialog({
      title: key ? '¿Generar una clave nueva?' : '¿Generar la clave de la puerta?',
      message: key
        ? 'La clave actual y el enlace anterior dejarán de funcionar al momento en todos los móviles. Tendrás que compartir el acceso de nuevo con los porteros.'
        : 'Con esta clave los porteros podrán validar entradas desde su móvil.',
      confirmText: 'Generar clave nueva',
      cancelText: 'Cancelar',
      danger: Boolean(key),
    });
    if (!ok) return;
    try {
      setLoading(true);
      const { scannerApiKey } = await regenerateScannerKey(clubId);
      setKey(scannerApiKey || '');
      toast.success('Clave nueva generada. El enlace anterior ya no funciona.');
    } catch (e) {
      toast.error(e?.message || 'No se pudo generar la clave.');
    } finally {
      setLoading(false);
    }
  }

  const waText = `Acceso a la puerta${clubName ? ` de ${clubName}` : ''} en NightVibe. Abre este enlace en tu móvil para validar entradas: ${link}`;

  const body = (
    <>
      {!key ? (
        <div className="nv-door-empty">
          <p className="nv-muted" style={{ margin: 0 }}>Todavía no hay clave de la puerta.</p>
          <Button onClick={regen} loading={loading}>Generar clave</Button>
        </div>
      ) : (
        <div className="nv-door">
          <div className="nv-door-key">
            <span className="nv-label" id="door-key-label">Clave de la puerta</span>
            <div className="nv-door-key-row">
              <code className="nv-door-key-value" aria-labelledby="door-key-label">{revealed ? key : mask(key)}</code>
              <Button variant="ghost" size="sm" onClick={() => setRevealed((v) => !v)} aria-pressed={revealed}>
                {revealed ? 'Ocultar' : 'Mostrar'}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => copy(key, 'Clave copiada.')}>Copiar clave</Button>
            </div>
          </div>

          {!sharing ? (
            <Button onClick={() => setSharing(true)}>Compartir acceso con el portero</Button>
          ) : (
            <section className="nv-door-share" aria-label="Compartir acceso con el portero">
              <div className="nv-door-qr">
                {qr ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qr} alt="QR con el enlace de acceso a la puerta" />
                ) : (
                  <div className="nv-skeleton" style={{ width: '100%', height: '100%' }} aria-hidden="true" />
                )}
              </div>
              <div className="nv-door-share-body">
                <p style={{ margin: 0 }}>
                  El portero escanea este QR con la cámara de su móvil, o le mandas el enlace. Se abre la puerta lista para escanear.
                </p>
                <div className="nv-notice nv-notice-warn" role="note">
                  <strong>Quien tenga este enlace puede validar entradas.</strong> Si lo pierdes, genera una clave nueva.
                </div>
                <div className="nv-door-share-actions">
                  <Button variant="secondary" onClick={() => copy(link, 'Enlace copiado.')}>Copiar enlace</Button>
                  <Button variant="secondary" href={`https://wa.me/?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer">
                    Enviar por WhatsApp
                  </Button>
                  <Button variant="ghost" onClick={() => setSharing(false)}>Ocultar</Button>
                </div>
              </div>
            </section>
          )}

          <div className="nv-door-regen">
            <div>
              <strong>Generar clave nueva</strong>
              <p className="nv-small nv-muted" style={{ margin: '2px 0 0' }}>Hazlo si has perdido el enlace o un portero ya no trabaja contigo.</p>
            </div>
            <Button variant="danger" size="sm" onClick={regen} loading={loading}>Generar clave nueva</Button>
          </div>
        </div>
      )}
    </>
  );

  // embedded: dentro del desplegable «Acceso antiguo con clave» (sin tarjeta propia).
  if (embedded) return body;
  return (
    <Card title="Acceso a la puerta" subtitle="Los porteros validan las entradas desde su móvil, sin entrar en tu cuenta.">
      {body}
    </Card>
  );
}
